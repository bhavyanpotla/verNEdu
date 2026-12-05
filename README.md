# VEdu — plain HTML / CSS / JavaScript

An AI-powered multilingual education platform for Indian classrooms, ported from a
Next.js 16 + React 19 + TypeScript codebase into **plain HTML, CSS and JavaScript**
with no framework, no bundler and no build step. The design, layout, copy, icons,
colours and animations are unchanged from the original.

> Translate, explain, quiz and caption — in eight Indian languages.

---

## Run it

```bash
node server.js          # http://localhost:3000
PORT=8080 node server.js
```

Only Node 18+ is required. There is nothing to install to run the app.

To make the AI features work, copy `.env.example` to `.env` and add keys:

```bash
cp .env.example .env
# then edit:
# SARVAM_KEYS=key1,key2
# GEMINI_KEYS=key1
```

Both providers are optional but at least one is needed: translation and lessons
try Sarvam first and fall back to Gemini. Speech synthesis uses Sarvam and falls
back to the browser's own voice. Without keys the pages still load and render
normally; only the AI calls return an error.

## Accounts, OTP email and live classes

Login, accounts and classes live in the Node server (`lib/auth.js`,
`lib/classes.js`, `lib/mailer.js`, `lib/store.js`) — still zero dependencies.

**How it works**

1. A user signs up as a **teacher** or **student** with name, email and password.
2. VEdu emails a 6-digit code (valid 10 min, 5 tries); entering it verifies the
   address and logs them in. Forgotten passwords are reset the same way.
3. A teacher creates a class at `/classes` and gets a random code such as `K7QM2X`.
4. A student logs in, types the code on `/classes` (or opens `/join/K7QM2X`) and
   lands in that class's display. Pick a language and the lesson is translated live.
5. Every class is an isolated room. The teacher console POSTs each recognised
   sentence to `/api/classes/send`; the server pushes it over Server-Sent Events
   to *only* that class. Any number of teachers and classes can run at once, on
   any devices — the old `BroadcastChannel` (same browser only) is gone.

**Set up the email (Gmail example)**

1. Google Account → Security → turn on **2-Step Verification**.
2. Open <https://myaccount.google.com/apppasswords>, create an app password.
3. In `.env`:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=yourname@gmail.com
   SMTP_PASS=abcd efgh ijkl mnop
   MAIL_FROM=VEdu <yourname@gmail.com>
   ```
   Any SMTP provider works (Brevo, Mailgun, Zoho, school mail…): use port 465
   (TLS) or 587 (STARTTLS). Gmail allows roughly 500 mails/day — use a
   transactional provider for a large school. With no `SMTP_HOST` the codes are
   printed in the server console, which is handy for local development.

**Security notes** — passwords are hashed with scrypt + per-user salt; sessions
are random tokens in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` on HTTPS);
OTPs are HMAC-hashed at rest; login/OTP/join-code attempts are rate limited;
POSTs must be same-origin JSON. Data is stored in `DATA_DIR/db.json`
(default `./data`) — **mount a persistent disk there in production**.

**Hosting** — the live classroom needs one long-running Node process, so run it
with `node server.js` / Docker (Render, Railway, Fly.io, a VPS). It will **not**
work on Netlify or Vercel serverless: functions there can't hold open
connections or share memory. (The AI routes alone still run there.)

## Deploy

The repo ships config for three targets. In all of them the keys belong in the
host's environment variables — never in a file that gets committed.

### Netlify

`netlify.toml` is already set up: `public/` is published as-is, the four files in
`netlify/functions/` become serverless functions, `/api/*` is redirected to them,
and the clean URLs the pages link to (`/translate`, `/classroom/teacher`, …) are
mapped.

1. New site → import `XX1`.
2. Build command stays as the no-op in `netlify.toml`; publish directory `public`.
3. Site configuration → Environment variables → add `SARVAM_KEYS` and/or
   `GEMINI_KEYS` (comma-separate several keys to rotate between them).
4. Deploy.

### Vercel

`vercel.json` sets `outputDirectory: public`, turns on `cleanUrls` and gives the
functions a 60s duration. The files in `api/` are the Vercel handlers.

1. Add New → Project → import `XX1`. Framework preset: **Other**. No build command.
2. Settings → Environment Variables → `SARVAM_KEYS`, `GEMINI_KEYS`.
3. Deploy.

### Any Node host / Docker

`node server.js` is all it needs — Render, Railway, Fly.io, Cloud Run, a VPS:

```bash
docker build -t vedu .
docker run -p 3000:3000 -e SARVAM_KEYS=... -e GEMINI_KEYS=... vedu
```

Or run `node server.js` directly with `PORT` set. This target has no function
timeout, which matters for the reason below.

### Serverless timeouts

Translation and TTS calls are allowed 25–30s and quiz/lesson generation 40s. A
serverless function that is cut off before the model replies returns an error to
the page. Free tiers are the tightest; if quiz or lesson generation fails in
production but works locally, raise the function timeout on your plan or move to
the Docker/Node target.

## Pages

| Route | File | What it does |
|---|---|---|
| `/` | `public/index.html` | Landing page with the animated language dial |
| `/translate` | `public/translate.html` | Text translation across 8 languages |
| `/lesson` | `public/lesson.html` | AI lesson explainer by topic, language and grade |
| `/quiz` | `public/quiz.html` | AI-generated multiple-choice quiz with scoring |
| `/pdf` | `public/pdf.html` | Upload a PDF, translate it page by page |
| `/dashboard` | `public/dashboard.html` | Learning analytics from local activity |
| `/classroom` | `public/classroom.html` | Live classroom overview |
| `/login` | `public/auth.html` | Log in, sign up, email OTP, password reset |
| `/classes` | `public/classes.html` | Teachers create classes + codes; students join by code |
| `/classroom/teacher?code=…` | `public/classroom-teacher.html` | Speech-to-text teacher console (teachers, own class only) |
| `/classroom/display?code=…` | `public/classroom-display.html` | Live translated display for a class (logged-in users) |
| `/join/CODE` | — | Shareable link that opens that class |

The teacher console and the display talk through the server, scoped by class
code, so they work across devices (see above).

## How it is put together

```
server.js              Node HTTP server: static files, clean URLs, JSON API
lib/routes/            the four request handlers — the logic, shared by all targets
lib/                   server helpers: key pool, Sarvam/Gemini chat, prompts
api/                   Vercel handlers wrapping lib/routes
netlify/functions/     Netlify handlers wrapping lib/routes
netlify.toml           Netlify config: publish dir, functions, clean URLs
vercel.json            Vercel config: output dir, clean URLs, duration
Dockerfile             image for any Node host
public/
  *.html               one file per route
  css/base.css         fonts, resets, body defaults
  css/navbar.css       shared navbar (verbatim from the original component)
  css/tailwind.css     prebuilt Tailwind utilities used by the pages
  css/<page>.css       each page's own styles, verbatim from its <style> block
  js/shared.js         window.VEdu: languages, activity tracker, speech,
                       BroadcastChannel, PDF text extraction
  js/navbar.js         injects the shared navbar into #navbar
  js/<page>.js         each page's behaviour
```

### Styling

Each page keeps its original `class` names and its original `<style>` block,
copied byte for byte into `css/<page>.css`. Tailwind utilities are loaded twice:
from the Tailwind Play CDN (so nothing has to be built) and from
`css/tailwind.css`, a prebuilt copy of exactly the utilities these pages use. The
prebuilt sheet means the design still renders correctly when the CDN is blocked
or the site is opened offline.

If you add new Tailwind classes, regenerate that sheet:

```bash
npm install
npm run build:css
```

### What changed in the port

* React components became plain markup plus a small IIFE per page; `useState` and
  `useEffect` became variables and explicit render calls. Behaviour, timings and
  thresholds are unchanged.
* `next/font` became a Google Fonts `<link>` with the same Noto Sans families and
  the same `--f-en … --f-te` CSS variables.
* `next/link` became `<a href>`; the server maps clean URLs (`/quiz`) to files.
* `recharts` was not needed — the dashboard draws its own inline SVG, as the
  original did.
* `pdfjs-dist` is loaded from a CDN inside `VEdu.extractPages` instead of being
  bundled.
* Server route handlers were rewritten as plain Node handlers returning the same
  JSON shapes and the same error messages.

### Notes

* `app/api/dashboard/page.tsx` in the original was an older duplicate of the
  dashboard page served at `/api/dashboard`. It was not ported; the current
  dashboard is `/dashboard`.
* The navbar is `position: absolute` and overlays the top of every page, exactly
  as in the original — on the light PDF page it therefore sits over the heading.

## License

MIT.
