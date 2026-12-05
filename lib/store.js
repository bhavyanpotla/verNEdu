/**
 * Tiny persistent store — one JSON file, kept in memory, written atomically.
 *
 * Fine for a school-sized deployment on a single Node process (the classroom
 * live-sync needs a single long-running process anyway). If you ever outgrow
 * it, swap this module for Postgres/SQLite and keep the same function names.
 *
 * Location: $DATA_DIR/db.json  (default ./data/db.json). Mount $DATA_DIR on a
 * persistent disk in production, otherwise accounts vanish on every redeploy.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const FILE = path.join(DATA_DIR, "db.json");

const empty = () => ({
  secret: crypto.randomBytes(32).toString("hex"), // keys the OTP hashes
  users: {}, //    id   -> { id, name, email, role, passHash, verified, createdAt }
  sessions: {}, // sha256(token) -> { uid, exp }
  otps: {}, //     "purpose:email" -> { hash, exp, attempts, sentAt }
  classes: {}, //  code -> { code, name, teacherId, createdAt }
  members: {}, //  code -> { userId: joinedAt }
});

let db = empty();
const emailIndex = new Map(); // email -> user id

function load() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8"));
    db = Object.assign(empty(), parsed);
  } catch (e) {
    if (e.code !== "ENOENT") console.error("[store] could not read db.json:", e.message);
    db = empty();
  }
  emailIndex.clear();
  for (const u of Object.values(db.users)) emailIndex.set(u.email, u.id);

  // drop expired sessions / OTPs left over from the last run
  const now = Date.now();
  for (const [k, s] of Object.entries(db.sessions)) if (s.exp < now) delete db.sessions[k];
  for (const [k, o] of Object.entries(db.otps)) if (o.exp < now) delete db.otps[k];
  save();
}

let timer = null;
function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
      fs.renameSync(tmp, FILE); // atomic: never leaves a half-written file
    } catch (e) {
      console.error("[store] write failed:", e.message);
    }
  }, 40);
}

function flushSync() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE + ".tmp", JSON.stringify(db), { mode: 0o600 });
    fs.renameSync(FILE + ".tmp", FILE);
  } catch (e) {
    console.error("[store] flush failed:", e.message);
  }
}

load();

module.exports = {
  get db() {
    return db;
  },
  save,
  flushSync,
  emailIndex,
  DATA_DIR,
};
