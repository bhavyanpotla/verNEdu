/**
 * Accounts: email + password, with an emailed 6-digit OTP to verify the address
 * (signup) and to reset a forgotten password.
 *
 *  - passwords: scrypt with a per-user random salt (never stored in clear)
 *  - OTPs:      6 digits, HMAC-hashed at rest, 10 min expiry, 5 tries, 60 s resend gap
 *  - sessions:  random 256-bit token in an HttpOnly cookie; only its SHA-256 is stored
 */
const crypto = require("crypto");
const { promisify } = require("util");
const store = require("./store");
const mailer = require("./mailer");
const { parseCookies, cookieHeader, clientIp, rateLimit } = require("./util");

const scrypt = promisify(crypto.scrypt);

const COOKIE = "vedu_sid";
const SESSION_TTL = 30 * 24 * 3600; // seconds
const OTP_TTL = 10 * 60 * 1000;
const OTP_MAX_TRIES = 5;
const OTP_RESEND_GAP = 60 * 1000;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/* ------------------------------------------------------------- passwords */
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function verifyPassword(pw, stored) {
  try {
    const [alg, saltB64, keyB64] = String(stored).split("$");
    if (alg !== "scrypt") return false;
    const key = Buffer.from(keyB64, "base64");
    const test = await scrypt(pw, Buffer.from(saltB64, "base64"), key.length, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(key, test);
  } catch {
    return false;
  }
}

let dummyHash = null; // burn the same CPU for unknown emails so timing doesn't reveal them
async function burnPasswordCheck(pw) {
  if (!dummyHash) dummyHash = await hashPassword("not-a-real-password");
  await verifyPassword(pw, dummyHash);
}

/* ------------------------------------------------------------------ OTPs */
const otpKey = (purpose, email) => `${purpose}:${email}`;
const otpHash = (purpose, email, code) =>
  crypto.createHmac("sha256", store.db.secret).update(`${purpose}|${email}|${code}`).digest("hex");

/** Create + email a code. Returns { sent:true } or { sent:false, wait:seconds }. */
async function issueOtp(purpose, user) {
  const key = otpKey(purpose, user.email);
  const existing = store.db.otps[key];
  const now = Date.now();
  if (existing && now - existing.sentAt < OTP_RESEND_GAP) {
    return { sent: false, wait: Math.ceil((OTP_RESEND_GAP - (now - existing.sentAt)) / 1000) };
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  store.db.otps[key] = { hash: otpHash(purpose, user.email, code), exp: now + OTP_TTL, attempts: 0, sentAt: now };
  store.save();
  try {
    await mailer.sendOtp(user.email, user.name, code, purpose);
  } catch (e) {
    delete store.db.otps[key];
    store.save();
    console.error("[mail] failed:", e.message);
    const err = new Error("We couldn't send the email right now. Please try again in a minute.");
    err.status = 502;
    throw err;
  }
  return { sent: true, wait: OTP_RESEND_GAP / 1000 };
}

/** @returns "ok" | "wrong" | "expired" | "locked" */
function checkOtp(purpose, email, code) {
  const key = otpKey(purpose, email);
  const rec = store.db.otps[key];
  if (!rec || rec.exp < Date.now()) {
    if (rec) delete store.db.otps[key];
    return "expired";
  }
  if (rec.attempts >= OTP_MAX_TRIES) return "locked";
  const given = Buffer.from(otpHash(purpose, email, String(code).trim()), "hex");
  const want = Buffer.from(rec.hash, "hex");
  if (crypto.timingSafeEqual(given, want)) {
    delete store.db.otps[key];
    store.save();
    return "ok";
  }
  rec.attempts += 1;
  store.save();
  return rec.attempts >= OTP_MAX_TRIES ? "locked" : "wrong";
}

const OTP_ERRORS = {
  wrong: [400, "That code isn't right. Check the email and try again."],
  expired: [400, "That code has expired. Request a new one."],
  locked: [429, "Too many wrong attempts. Request a new code."],
};

/* -------------------------------------------------------------- sessions */
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

function createSession(req, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  store.db.sessions[sha(token)] = { uid: userId, exp: Date.now() + SESSION_TTL * 1000 };
  store.save();
  return cookieHeader(req, COOKIE, token, SESSION_TTL);
}

function getUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const s = store.db.sessions[sha(token)];
  if (!s) return null;
  if (s.exp < Date.now()) {
    delete store.db.sessions[sha(token)];
    return null;
  }
  const u = store.db.users[s.uid];
  return u && u.verified ? u : null;
}

function destroyUserSessions(userId) {
  for (const [k, s] of Object.entries(store.db.sessions)) if (s.uid === userId) delete store.db.sessions[k];
}

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

/* ------------------------------------------------------------ validation */
const normEmail = (v) => String(v || "").trim().toLowerCase();
const fail = (status, error, extra) => ({ status, error, ...extra });

function checkEmail(email) {
  return email.length <= 254 && EMAIL_RE.test(email);
}
function checkPassword(pw) {
  if (typeof pw !== "string" || pw.length < 8) return "Password must be at least 8 characters.";
  if (pw.length > 128) return "Password is too long (128 characters max).";
  return null;
}

/* ---------------------------------------------------------------- routes */
const routes = {};

routes["POST /api/auth/signup"] = async ({ req, body }) => {
  const ip = clientIp(req);
  if (!rateLimit(`signup:${ip}`, 10, 60 * 60 * 1000)) return fail(429, "Too many sign-up attempts. Try again later.");

  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  const email = normEmail(body.email);
  const role = body.role === "teacher" ? "teacher" : body.role === "student" ? "student" : null;
  if (name.length < 2 || name.length > 60) return fail(400, "Please enter your name (2–60 characters).");
  if (!checkEmail(email)) return fail(400, "Please enter a valid email address.");
  const pwErr = checkPassword(body.password);
  if (pwErr) return fail(400, pwErr);
  if (!role) return fail(400, "Please choose whether you are a teacher or a student.");

  let user = store.db.users[store.emailIndex.get(email)];
  if (user && user.verified) {
    return fail(409, "An account with this email already exists. Try logging in.", { code: "exists" });
  }

  const passHash = await hashPassword(body.password);
  if (user) {
    // never finished verifying — let them start over with fresh details
    Object.assign(user, { name, role, passHash });
  } else {
    user = { id: crypto.randomUUID(), name, email, role, passHash, verified: false, createdAt: Date.now() };
    store.db.users[user.id] = user;
    store.emailIndex.set(email, user.id);
  }
  store.save();

  const r = await issueOtp("signup", user);
  return { ok: true, email, wait: r.wait };
};

routes["POST /api/auth/verify"] = async ({ req, body }) => {
  const email = normEmail(body.email);
  if (!rateLimit(`verify:${clientIp(req)}`, 30, 15 * 60 * 1000)) return fail(429, "Too many attempts. Try again later.");
  const user = store.db.users[store.emailIndex.get(email)];
  if (!user) return fail(400, OTP_ERRORS.expired[1]);

  const res = checkOtp("signup", email, body.otp);
  if (res !== "ok") return fail(...OTP_ERRORS[res]);

  user.verified = true;
  store.save();
  return { ok: true, user: publicUser(user), cookies: [createSession(req, user.id)] };
};

routes["POST /api/auth/resend"] = async ({ req, body }) => {
  const email = normEmail(body.email);
  const purpose = body.purpose === "reset" ? "reset" : "signup";
  if (!rateLimit(`resend:${clientIp(req)}`, 12, 60 * 60 * 1000)) return fail(429, "Too many requests. Try again later.");

  const user = store.db.users[store.emailIndex.get(email)];
  const eligible = user && (purpose === "signup" ? !user.verified : user.verified);
  if (!eligible) return { ok: true, wait: 60 }; // same answer either way — don't reveal which emails exist
  const r = await issueOtp(purpose, user);
  return { ok: true, wait: r.wait };
};

routes["POST /api/auth/login"] = async ({ req, body }) => {
  const email = normEmail(body.email);
  const ip = clientIp(req);
  if (!rateLimit(`login-ip:${ip}`, 30, 15 * 60 * 1000) || !rateLimit(`login-em:${email}`, 10, 15 * 60 * 1000)) {
    return fail(429, "Too many login attempts. Please wait a few minutes.");
  }
  const user = store.db.users[store.emailIndex.get(email)];
  const pw = typeof body.password === "string" ? body.password.slice(0, 128) : "";

  if (!user) {
    await burnPasswordCheck(pw);
    return fail(401, "Incorrect email or password.");
  }
  if (!(await verifyPassword(pw, user.passHash))) return fail(401, "Incorrect email or password.");

  if (!user.verified) {
    const r = await issueOtp("signup", user);
    return fail(403, "Please verify your email first — we've sent you a code.", { needsVerify: true, email, wait: r.wait });
  }
  return { ok: true, user: publicUser(user), cookies: [createSession(req, user.id)] };
};

routes["POST /api/auth/forgot"] = async ({ req, body }) => {
  const email = normEmail(body.email);
  if (!checkEmail(email)) return fail(400, "Please enter a valid email address.");
  if (!rateLimit(`forgot:${clientIp(req)}`, 10, 60 * 60 * 1000)) return fail(429, "Too many requests. Try again later.");
  const user = store.db.users[store.emailIndex.get(email)];
  let wait = 60;
  if (user && user.verified) wait = (await issueOtp("reset", user)).wait;
  return { ok: true, email, wait }; // identical response whether or not the account exists
};

routes["POST /api/auth/reset"] = async ({ req, body }) => {
  const email = normEmail(body.email);
  if (!rateLimit(`reset:${clientIp(req)}`, 30, 15 * 60 * 1000)) return fail(429, "Too many attempts. Try again later.");
  const pwErr = checkPassword(body.password);
  if (pwErr) return fail(400, pwErr);
  const user = store.db.users[store.emailIndex.get(email)];
  if (!user || !user.verified) return fail(400, OTP_ERRORS.expired[1]);

  const res = checkOtp("reset", email, body.otp);
  if (res !== "ok") return fail(...OTP_ERRORS[res]);

  user.passHash = await hashPassword(body.password);
  destroyUserSessions(user.id); // sign out everywhere
  store.save();
  return { ok: true, user: publicUser(user), cookies: [createSession(req, user.id)] };
};

routes["POST /api/auth/logout"] = async ({ req }) => {
  const token = parseCookies(req)[COOKIE];
  if (token) {
    delete store.db.sessions[sha(token)];
    store.save();
  }
  return { ok: true, cookies: [cookieHeader(req, COOKIE, "", 0)] };
};

routes["GET /api/auth/me"] = async ({ user }) => ({ user: user ? publicUser(user) : null });

module.exports = { routes, getUser, publicUser };
