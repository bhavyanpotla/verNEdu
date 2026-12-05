/**
 * Classes and the live classroom hub.
 *
 *  - A teacher creates a class and gets a random join code (e.g. "K7QM2X").
 *  - A student types the code on any device and lands in that class.
 *  - Every class is its own room. The teacher's sentences are pushed only to
 *    the browsers connected to that room, over Server-Sent Events, so any
 *    number of classes can run at the same moment without interfering.
 *
 * Replaces the old browser-only BroadcastChannel, which could not cross devices.
 */
const crypto = require("crypto");
const store = require("./store");
const { rateLimit } = require("./util");

/* No 0/O/1/I — codes get read aloud and typed on phones. 32^6 ≈ 1 billion. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN = 6;
const MAX_CLASSES_PER_TEACHER = 25;
const MAX_VIEWERS_PER_CLASS = 500;

const normCode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function newCode() {
  for (let tries = 0; tries < 50; tries++) {
    let c = "";
    for (let i = 0; i < CODE_LEN; i++) c += ALPHABET[crypto.randomInt(ALPHABET.length)];
    if (!store.db.classes[c]) return c;
  }
  throw new Error("Could not generate a unique class code");
}

const fail = (status, error) => ({ status, error });
const needLogin = (user) => (user ? null : fail(401, "Please log in first."));

/* ----------------------------------------------------------------- rooms */
const rooms = new Map(); // code -> Set<{ res, userId }>

function roomOf(code) {
  let r = rooms.get(code);
  if (!r) rooms.set(code, (r = new Set()));
  return r;
}

function write(client, payload) {
  try {
    client.res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    /* socket already gone — its 'close' handler will clean up */
  }
}

function broadcast(code, payload) {
  const r = rooms.get(code);
  if (!r) return 0;
  r.forEach((c) => write(c, payload));
  return r.size;
}

/** Students (not the teacher) currently connected, counted per person not per tab. */
function onlineStudents(code) {
  const cls = store.db.classes[code];
  const r = rooms.get(code);
  if (!cls || !r) return 0;
  const ids = new Set();
  r.forEach((c) => c.userId !== cls.teacherId && ids.add(c.userId));
  return ids.size;
}

const pushPresence = (code) => broadcast(code, { type: "presence", students: onlineStudents(code) });

// keep proxies / mobile networks from closing idle streams
setInterval(() => {
  rooms.forEach((r) =>
    r.forEach((c) => {
      try {
        c.res.write(": ping\n\n");
      } catch {}
    })
  );
}, 20000).unref();

/* ------------------------------------------------------------- shaping */
function shape(cls, user) {
  const teacher = store.db.users[cls.teacherId];
  return {
    code: cls.code,
    name: cls.name,
    teacherName: teacher ? teacher.name : "Teacher",
    createdAt: cls.createdAt,
    role: user && user.id === cls.teacherId ? "owner" : "student",
    students: Object.keys(store.db.members[cls.code] || {}).length,
    online: onlineStudents(cls.code),
  };
}

function addMember(code, userId) {
  const m = (store.db.members[code] = store.db.members[code] || {});
  if (!m[userId]) {
    m[userId] = Date.now();
    store.save();
  }
}

/* ---------------------------------------------------------------- routes */
const routes = {};

routes["GET /api/classes"] = async ({ user }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  const owned = [];
  const joined = [];
  for (const cls of Object.values(store.db.classes)) {
    if (cls.teacherId === user.id) owned.push(shape(cls, user));
    else if ((store.db.members[cls.code] || {})[user.id]) joined.push(shape(cls, user));
  }
  owned.sort((a, b) => b.createdAt - a.createdAt);
  joined.sort((a, b) => b.createdAt - a.createdAt);
  return { owned, joined };
};

routes["POST /api/classes"] = async ({ user, body }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  if (user.role !== "teacher") return fail(403, "Only teacher accounts can create classes.");
  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) return fail(400, "Give the class a name (2–60 characters).");
  const count = Object.values(store.db.classes).filter((c) => c.teacherId === user.id).length;
  if (count >= MAX_CLASSES_PER_TEACHER) return fail(400, `You can have up to ${MAX_CLASSES_PER_TEACHER} classes. Delete one first.`);

  const cls = { code: newCode(), name, teacherId: user.id, createdAt: Date.now() };
  store.db.classes[cls.code] = cls;
  store.db.members[cls.code] = {};
  store.save();
  return { class: shape(cls, user) };
};

routes["POST /api/classes/join"] = async ({ user, body }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  // guessing codes is the only way in, so throttle it
  if (!rateLimit(`join:${user.id}`, 15, 60 * 1000)) return fail(429, "Too many tries. Wait a minute and try again.");

  const code = normCode(body.code);
  const cls = code.length === CODE_LEN ? store.db.classes[code] : null;
  if (!cls) return fail(404, "No class found with that code. Check it and try again.");
  if (cls.teacherId !== user.id) addMember(code, user.id);
  return { class: shape(cls, user) };
};

routes["GET /api/classes/info"] = async ({ user, url }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  const cls = store.db.classes[normCode(url.searchParams.get("code"))];
  if (!cls) return fail(404, "This class doesn't exist (or was deleted).");
  return { class: shape(cls, user) };
};

routes["POST /api/classes/leave"] = async ({ user, body }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  const code = normCode(body.code);
  const m = store.db.members[code];
  if (m && m[user.id]) {
    delete m[user.id];
    store.save();
  }
  return { ok: true };
};

routes["POST /api/classes/delete"] = async ({ user, body }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  const code = normCode(body.code);
  const cls = store.db.classes[code];
  if (!cls || cls.teacherId !== user.id) return fail(404, "Class not found.");

  broadcast(code, { type: "closed" });
  const r = rooms.get(code);
  if (r) {
    r.forEach((c) => {
      try {
        c.res.end();
      } catch {}
    });
    rooms.delete(code);
  }
  delete store.db.classes[code];
  delete store.db.members[code];
  store.save();
  return { ok: true };
};

/** The teacher console pushes a sentence (or "clear") to everyone in the room. */
routes["POST /api/classes/send"] = async ({ user, body }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  const code = normCode(body.code);
  const cls = store.db.classes[code];
  if (!cls || cls.teacherId !== user.id) return fail(403, "Only this class's teacher can broadcast to it.");
  if (!rateLimit(`send:${user.id}`, 60, 10 * 1000)) return fail(429, "Sending too fast — slow down a little.");

  if (body.type === "clear") {
    return { ok: true, delivered: broadcast(code, { type: "clear", ts: Date.now() }) };
  }
  if (body.type === "sentence") {
    const text = String(body.text || "").trim().slice(0, 1000);
    if (!text) return fail(400, "Empty sentence.");
    return { ok: true, delivered: broadcast(code, { type: "sentence", text, ts: Date.now() }) };
  }
  return fail(400, "Unknown message type.");
};

/** Long-lived Server-Sent Events stream. Handles its own response. */
routes["GET /api/classes/stream"] = async ({ req, res, user, url }) => {
  const bad = needLogin(user);
  if (bad) return bad;
  const code = normCode(url.searchParams.get("code"));
  const cls = store.db.classes[code];
  if (!cls) return fail(404, "This class doesn't exist (or was deleted).");
  const room = roomOf(code);
  if (room.size >= MAX_VIEWERS_PER_CLASS) return fail(503, "This class is full.");

  if (cls.teacherId !== user.id) addMember(code, user.id);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // tell nginx-style proxies not to buffer
  });
  res.write("retry: 3000\n\n");

  const client = { res, userId: user.id };
  room.add(client);
  write(client, { type: "hello", class: shape(cls, user) });
  pushPresence(code);

  req.on("close", () => {
    room.delete(client);
    if (room.size === 0) rooms.delete(code);
    else pushPresence(code);
  });
  return { handled: true };
};

module.exports = { routes };
