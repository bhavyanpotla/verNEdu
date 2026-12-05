/**
 * Sends the OTP emails.
 *
 * A small SMTP client built on Node's own `net`/`tls` — no npm packages, in
 * keeping with the rest of the project. It speaks to any normal SMTP server
 * (Gmail, Brevo, Mailgun, Zoho, your school's mail server …):
 *
 *   port 465  -> TLS from the first byte
 *   port 587  -> plain connect, then STARTTLS (required — we refuse to send a
 *                password over an unencrypted link except to localhost)
 *
 * Config (env):  SMTP_HOST  SMTP_PORT  SMTP_USER  SMTP_PASS  MAIL_FROM
 *
 * With no SMTP_HOST set the code is printed to the server console instead, so
 * you can develop without a mail account.
 */
const net = require("net");
const tls = require("tls");
const crypto = require("crypto");

function config() {
  const host = (process.env.SMTP_HOST || "").trim();
  if (!host) return null;
  const port = Number(process.env.SMTP_PORT) || 465;
  const user = (process.env.SMTP_USER || "").trim();
  return {
    host,
    port,
    user,
    pass: (process.env.SMTP_PASS || "").replace(/\s+/g, ""), // Gmail shows app passwords with spaces
    from: (process.env.MAIL_FROM || user || "").trim(),
  };
}

const isConfigured = () => !!config();

/* ---------------------------------------------------------------- helpers */
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const wrap76 = (s) => s.replace(/(.{76})/g, "$1\r\n");
const clean = (s) => String(s).replace(/[\r\n]+/g, " ").trim();
const encHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

function parseAddress(from) {
  const m = /^(.*?)<([^>]+)>\s*$/.exec(from);
  if (m) return { name: m[1].trim().replace(/^"|"$/g, ""), addr: m[2].trim() };
  return { name: "", addr: from.trim() };
}

function buildMessage({ from, to, subject, text, html }) {
  const f = parseAddress(from);
  const boundary = "vedu_" + crypto.randomBytes(12).toString("hex");
  const domain = (f.addr.split("@")[1] || "localhost").replace(/[^a-z0-9.-]/gi, "");
  const fromHeader = f.name ? `${encHeader(f.name)} <${f.addr}>` : f.addr;
  const head = [
    `From: ${fromHeader}`,
    `To: ${clean(to)}`,
    `Subject: ${encHeader(clean(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString("hex")}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].join("\r\n");

  const part = (type, body) =>
    `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(body))}\r\n`;

  // base64 bodies never start a line with "." so no dot-stuffing is needed
  return `${head}\r\n\r\n${part("text/plain", text)}${part("text/html", html)}--${boundary}--\r\n`;
}

/* ------------------------------------------------------------ SMTP client */
function makeConn(socket) {
  const conn = { socket, queue: [], waiters: [], buf: "", lines: [], error: null };

  function push(reply) {
    const w = conn.waiters.shift();
    if (w) w.resolve(reply);
    else conn.queue.push(reply);
  }
  function onData(chunk) {
    conn.buf += chunk;
    let i;
    while ((i = conn.buf.indexOf("\r\n")) !== -1 || (i = conn.buf.indexOf("\n")) !== -1) {
      const line = conn.buf.slice(0, i).replace(/\r$/, "");
      conn.buf = conn.buf.slice(conn.buf[i] === "\r" ? i + 2 : i + 1);
      conn.lines.push(line);
      if (/^\d{3}( |$)/.test(line)) {
        push({ code: Number(line.slice(0, 3)), text: conn.lines.join("\n") });
        conn.lines = [];
      }
    }
  }
  function onFail(err) {
    conn.error = err;
    conn.waiters.splice(0).forEach((w) => w.reject(err));
  }

  socket.setEncoding("utf8");
  socket.on("data", onData);
  socket.on("error", onFail);
  socket.on("close", () => onFail(conn.error || new Error("SMTP connection closed unexpectedly")));

  conn.read = () =>
    new Promise((resolve, reject) => {
      if (conn.queue.length) return resolve(conn.queue.shift());
      if (conn.error) return reject(conn.error);
      conn.waiters.push({ resolve, reject });
    });
  conn.write = (line) => socket.write(line + "\r\n");
  conn.cmd = async (line, ok) => {
    conn.write(line);
    return expect(await conn.read(), ok, line.startsWith("AUTH") || /^[A-Za-z0-9+/=]{12,}$/.test(line) ? "(auth)" : line);
  };
  return conn;
}

function expect(reply, ok, what) {
  const okList = Array.isArray(ok) ? ok : [ok];
  if (!okList.includes(reply.code)) {
    throw new Error(`SMTP ${what} -> ${reply.code} ${reply.text.split("\n").pop().slice(4)}`);
  }
  return reply;
}

function connect(cfg, secure) {
  return new Promise((resolve, reject) => {
    const s = secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
      : net.connect({ host: cfg.host, port: cfg.port });
    s.once(secure ? "secureConnect" : "connect", () => resolve(s));
    s.once("error", reject);
  });
}

async function smtpSend(cfg, mail) {
  const secure = cfg.port === 465;
  const local = /^(localhost|127\.0\.0\.1|::1)$/.test(cfg.host);
  let conn = makeConn(await connect(cfg, secure));
  const timer = setTimeout(() => conn.socket.destroy(new Error("SMTP timeout")), 25000);

  try {
    expect(await conn.read(), 220, "greeting");
    let ehlo = await conn.cmd("EHLO vedu.local", 250);

    if (!secure) {
      if (/STARTTLS/i.test(ehlo.text)) {
        await conn.cmd("STARTTLS", 220);
        conn.socket.removeAllListeners("data");
        const upgraded = tls.connect({ socket: conn.socket, servername: cfg.host });
        await new Promise((res, rej) => {
          upgraded.once("secureConnect", res);
          upgraded.once("error", rej);
        });
        conn = makeConn(upgraded);
        ehlo = await conn.cmd("EHLO vedu.local", 250);
      } else if (!local) {
        throw new Error("SMTP server does not offer STARTTLS; refusing to send credentials unencrypted");
      }
    }

    if (cfg.user) {
      await conn.cmd("AUTH LOGIN", 334);
      await conn.cmd(b64(cfg.user), 334);
      await conn.cmd(b64(cfg.pass), 235);
    }

    const from = parseAddress(cfg.from).addr;
    await conn.cmd(`MAIL FROM:<${from}>`, 250);
    await conn.cmd(`RCPT TO:<${clean(mail.to)}>`, [250, 251]);
    await conn.cmd("DATA", 354);
    conn.write(buildMessage({ ...mail, from: cfg.from }) + ".");
    expect(await conn.read(), 250, "message body");
    try {
      conn.write("QUIT");
    } catch {}
  } finally {
    clearTimeout(timer);
    conn.socket.destroy();
  }
}

/* ------------------------------------------------------------- public API */
const PURPOSE_TEXT = {
  signup: { subject: "verify your email", line: "Use this code to finish creating your VEdu account." },
  reset: { subject: "reset your password", line: "Use this code to reset your VEdu password." },
};

async function sendOtp(to, name, code, purpose) {
  const cfg = config();
  const p = PURPOSE_TEXT[purpose] || PURPOSE_TEXT.signup;

  if (!cfg) {
    console.log(
      `\n  ┌─ [DEV MAIL — SMTP not configured] ─────────────\n` +
        `  │ to:      ${to}\n  │ purpose: ${purpose}\n  │ code:    ${code}\n` +
        `  └────────────────────────────────────────────────\n`
    );
    return;
  }

  const safeName = String(name || "there").replace(/[<>&"']/g, "");
  const text =
    `Hi ${safeName},\n\n${p.line}\n\n    ${code}\n\n` +
    `The code expires in 10 minutes. If you didn't ask for it, you can ignore this email.\n\n— VEdu`;
  const html = `<!doctype html><html><body style="margin:0;background:#08080a;padding:32px 12px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:440px;margin:0 auto;background:#111116;border:1px solid #26262d;border-radius:16px;padding:32px;color:#f1f1ef">
    <div style="font-size:20px;letter-spacing:-.03em;margin-bottom:20px">VEdu</div>
    <p style="margin:0 0 6px;font-size:15px">Hi ${safeName},</p>
    <p style="margin:0 0 22px;font-size:15px;color:#b4b4bb">${p.line}</p>
    <div style="font-size:34px;font-weight:700;letter-spacing:10px;text-align:center;background:#08080a;border:1px solid #26262d;border-radius:12px;padding:16px 0;color:#8ab4ff">${code}</div>
    <p style="margin:22px 0 0;font-size:13px;color:#8b8b92">This code expires in 10 minutes. If you didn't request it, you can safely ignore this email.</p>
  </div></body></html>`;

  await smtpSend(cfg, { to, subject: `${code} is your VEdu code to ${p.subject}`, text, html });
}

module.exports = { sendOtp, isConfigured, _smtpSend: smtpSend };
