/**
 * VEdu — classroom display page (/classroom/display).
 * Port of app/classroom/display/page.tsx (Next.js 16 / React 19) to vanilla JS.
 *
 * Receives { type: "sentence", text, ts } / { type: "clear" } messages from the
 * teacher console over the "vedu-classroom" BroadcastChannel through
 * window.VEdu.subscribe().
 */
(function () {
  "use strict";

  /* ── data ── */
  var TAU = Math.PI * 2;

  var LANG_COLORS = {
    hi: ["#8ab4ff", "#4f8ef7"],
    bn: ["#c58af9", "#9b59f5"],
    mr: ["#67e8f9", "#0ea5e9"],
    te: ["#4ade80", "#16a34a"],
    ta: ["#fbbf24", "#f59e0b"],
    gu: ["#f9a8d4", "#ec4899"],
    kn: ["#86efac", "#22c55e"],
    pa: ["#fdba74", "#f97316"],
  };

  var DISPLAY_LANGS = [
    { code: "hi", name: "Hindi",    native: "हिन्दी"  },
    { code: "bn", name: "Bengali",  native: "বাংলা"   },
    { code: "mr", name: "Marathi",  native: "मराठी"  },
    { code: "te", name: "Telugu",   native: "తెలుగు"  },
    { code: "ta", name: "Tamil",    native: "தமிழ்"   },
    { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
    { code: "kn", name: "Kannada",  native: "ಕನ್ನಡ"   },
  ];

  var ACCENT_MAP = {
    hi: "138,180,255", bn: "197,138,249", mr: "103,232,249",
    te: "74,222,128", ta: "251,191,36", gu: "249,168,212",
    kn: "134,239,172",
  };

  /* ── icons ── */
  var ICON_BACK =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" width="13" height="13">' +
    '<path d="M9 3 4 7l5 4"></path></svg>';

  var ICON_SPEAK_ON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" width="15" height="15">' +
    '<path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"></path></svg>';

  var ICON_SPEAK_OFF =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" width="15" height="15">' +
    '<path d="M11 5 6 9H3v6h3l5 4V5zM23 9l-6 6M17 9l6 6"></path></svg>';

  var ICON_ARROW =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M3 11 11 3M4.5 3H11v6.5"></path></svg>';

  function esc(v) {
    return window.VEdu ? window.VEdu.esc(v) : String(v == null ? "" : v);
  }

  function findLang(code) {
    for (var i = 0; i < DISPLAY_LANGS.length; i++) {
      if (DISPLAY_LANGS[i].code === code) return DISPLAY_LANGS[i];
    }
    return null;
  }

  function langColor1(code) {
    var pair = LANG_COLORS[code];
    return (pair || ["#8ab4ff"])[0];
  }

  /* ══════════════════════════════════════════════
     PARTICLE FIELD — waiting state
  ══════════════════════════════════════════════ */
  function mountParticleField(canvas, accentRgb) {
    var ctx = canvas.getContext("2d");
    var particles = [];
    var COUNT = 55;

    function resize() {
      canvas.width  = canvas.offsetWidth  * devicePixelRatio;
      canvas.height = canvas.offsetHeight * devicePixelRatio;
      ctx.scale(devicePixelRatio, devicePixelRatio);
    }
    resize();
    window.addEventListener("resize", resize);

    function W() { return canvas.offsetWidth; }
    function H() { return canvas.offsetHeight; }

    for (var i = 0; i < COUNT; i++) {
      particles.push({
        x:     Math.random() * W(),
        y:     Math.random() * H(),
        vx:    (Math.random() - 0.5) * 0.35,
        vy:    (Math.random() - 0.5) * 0.35,
        r:     1 + Math.random() * 2.5,
        op:    0.15 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2,
        speed: 0.004 + Math.random() * 0.008,
      });
    }

    var raf = 0, t = 0;
    function tick() {
      ctx.clearRect(0, 0, W(), H());
      t += 0.012;
      var rgb = accentRgb.split(",").map(Number);
      var r = rgb[0], g = rgb[1], b = rgb[2];

      /* connections */
      for (var a = 0; a < particles.length; a++) {
        for (var c = a + 1; c < particles.length; c++) {
          var dx = particles[a].x - particles[c].x;
          var dy = particles[a].y - particles[c].y;
          var d  = Math.sqrt(dx * dx + dy * dy);
          if (d < 110) {
            ctx.beginPath();
            ctx.strokeStyle = "rgba(" + r + "," + g + "," + b + "," + (0.12 * (1 - d / 110)) + ")";
            ctx.lineWidth   = 0.6;
            ctx.moveTo(particles[a].x, particles[a].y);
            ctx.lineTo(particles[c].x, particles[c].y);
            ctx.stroke();
          }
        }
      }

      /* dots */
      particles.forEach(function (p) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = W(); if (p.x > W()) p.x = 0;
        if (p.y < 0) p.y = H(); if (p.y > H()) p.y = 0;
        var pulse = 0.5 + 0.5 * Math.sin(t * p.speed * 60 + p.phase);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.7 + 0.3 * pulse), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(" + r + "," + g + "," + b + "," + (p.op * pulse) + ")";
        ctx.fill();
      });

      /* center breathing orb */
      var cx = W() / 2, cy = H() / 2;
      var orbR = 48 + Math.sin(t * 1.1) * 8;
      var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbR * 2.5);
      grad.addColorStop(0,   "rgba(" + r + "," + g + "," + b + ",0.18)");
      grad.addColorStop(0.4, "rgba(" + r + "," + g + "," + b + ",0.07)");
      grad.addColorStop(1,   "rgba(" + r + "," + g + "," + b + ",0)");
      ctx.beginPath(); ctx.arc(cx, cy, orbR * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = grad; ctx.fill();

      /* inner ring */
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(" + r + "," + g + "," + b + "," + (0.25 + 0.15 * Math.sin(t * 1.1)) + ")";
      ctx.lineWidth   = 1;
      ctx.stroke();

      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    return {
      canvas: canvas,
      stop: function () {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", resize);
      },
    };
  }

  /* ══════════════════════════════════════════════
     BASKETBALL HOOP LANGUAGE SELECTOR  (v2)
     - One ball per language. Drag + flick a ball into the hoop,
       or TAP it and it shoots by itself.
     - Keyboard: ← → pick a ball, Enter / Space shoots.
  ══════════════════════════════════════════════ */

  /* pre-rendered sprites: rotating base (leather + pebbles + seams) and a fixed shading/label layer */
  function makeSprites(code, r, dpr) {
    var pair = LANG_COLORS[code] || ["#f97316", "#c2410c"];
    var c1 = pair[0], c2 = pair[1];
    var size = Math.ceil(r * 2 * dpr);
    function mk() {
      var c = document.createElement("canvas");
      c.width = c.height = size;
      var x = c.getContext("2d");
      x.scale(size / (r * 2), size / (r * 2));
      x.translate(r, r);
      return [c, x];
    }

    var made = mk(), base = made[0], b = made[1];
    b.beginPath(); b.arc(0, 0, r, 0, TAU); b.clip();
    var g = b.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    b.fillStyle = g; b.fillRect(-r, -r, r * 2, r * 2);
    b.fillStyle = "rgba(0,0,0,.11)";
    for (var i = 0; i < 150; i++) {
      var a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
      b.beginPath(); b.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.022, 0, TAU); b.fill();
    }
    b.strokeStyle = "rgba(20,10,5,.78)"; b.lineWidth = Math.max(1.4, r * 0.07); b.lineCap = "round";
    b.beginPath(); b.moveTo(0, -r); b.lineTo(0, r); b.moveTo(-r, 0); b.lineTo(r, 0); b.stroke();
    b.beginPath(); b.arc(-r * 1.55, 0, r * 1.08, -1.3, 1.3); b.stroke();
    b.beginPath(); b.arc(r * 1.55, 0, r * 1.08, Math.PI - 1.3, Math.PI + 1.3); b.stroke();

    var made2 = mk(), shade = made2[0], s = made2[1];
    var sg = s.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.05, 0, 0, r * 1.05);
    sg.addColorStop(0, "rgba(255,255,255,.6)");
    sg.addColorStop(0.25, "rgba(255,255,255,0)");
    sg.addColorStop(0.65, "rgba(0,0,0,0)");
    sg.addColorStop(1, "rgba(0,0,0,.55)");
    s.beginPath(); s.arc(0, 0, r, 0, TAU); s.fillStyle = sg; s.fill();
    var lang = findLang(code);
    var native = lang ? lang.native : "";
    s.font = "600 " + Math.max(r * 0.42, 9) + 'px Figtree, "Noto Sans", sans-serif';
    s.textAlign = "center"; s.textBaseline = "middle";
    var tw = s.measureText(native).width + 8, th = Math.max(r * 0.62, 14);
    s.fillStyle = "rgba(255,255,255,.62)";
    s.beginPath();
    if (s.roundRect) s.roundRect(-tw / 2, -th / 2, tw, th, th / 2); else s.rect(-tw / 2, -th / 2, tw, th);
    s.fill();
    s.fillStyle = "rgba(0,0,0,.88)"; s.fillText(native, 0, 1);
    return { base: base, shade: shade };
  }

  function mountBasketballSelector(wrap, value, onChange) {
    var activeLang = value;
    var onChangeRef = { current: onChange };
    var valueRef = { current: value };

    var labelEl = document.createElement("div");
    labelEl.className = "bsk-label";
    labelEl.innerHTML =
      '<span class="bsk-label-native"></span><span class="bsk-label-name"></span>';
    var nativeEl = labelEl.querySelector(".bsk-label-native");
    var nameEl = labelEl.querySelector(".bsk-label-name");

    var canvas = document.createElement("canvas");
    canvas.className = "bsk-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      "Drag a basketball into the hoop to select a language. Tap a ball to shoot it. Arrow keys and Enter also work."
    );

    wrap.appendChild(labelEl);
    wrap.appendChild(canvas);

    function paintLabel() {
      var l = findLang(activeLang);
      labelEl.style.color = langColor1(activeLang);
      nativeEl.textContent = l ? l.native : "";
      nameEl.textContent = l ? l.name : "";
    }
    function setActiveLang(code) {
      activeLang = code;
      paintLabel();
    }
    paintLabel();

    /* ── canvas physics ── */
    var ctx = canvas.getContext("2d");
    var W = 0, H = 0, dpr = 1, r = 24, hoopR = 48, netD = 52, hx = 0, hy = 0, homeY = 0;
    var sprites = {};
    var play = null;
    var drag = null;
    var commit = 0, scoreAnim = 0, boardShake = 0, netAmp = 0, frame = 0, raf = 0, dead = false;
    var kb = Math.max(0, DISPLAY_LANGS.map(function (l) { return l.code; }).indexOf(valueRef.current));

    var G = 0.42, E_FLOOR = 0.55, E_RIM = 0.6;
    var balls = DISPLAY_LANGS.map(function (l) {
      return {
        code: l.code, hx: 0, x: 0, y: 0, vx: 0, vy: 0, ang: 0, w: 0,
        mode: "home", t: 0, bx: 0, by: 0, scored: false,
      };
    });

    function buildSprites() {
      sprites = {};
      balls.forEach(function (b) { sprites[b.code] = makeSprites(b.code, r, dpr); });
    }

    function layout() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      if (!W || !H) return;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      r = Math.max(15, Math.min(26, (W / balls.length) * 0.36));
      hoopR = r * 2.05; netD = hoopR * 1.1;
      hx = W / 2; hy = H * 0.3; homeY = H * 0.78;
      var slotW = W / balls.length;
      play = null; drag = null;
      balls.forEach(function (b, i) {
        b.hx = slotW * i + slotW / 2; b.x = b.hx; b.y = homeY; b.vx = b.vy = b.w = 0;
        b.mode = "home"; b.scored = false;
      });
      buildSprites();
    }

    /* ── physics ── */
    function sub(b, dt) {
      var py = b.y;
      b.vy += G * dt;
      if (b.scored && b.y > hy && b.y < hy + netD && Math.abs(b.x - hx) < hoopR) {
        b.vx *= Math.pow(0.93, dt); b.vy *= Math.pow(0.95, dt); b.vx += (hx - b.x) * 0.01 * dt;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.ang += b.w * dt;

      if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * 0.6; }
      if (b.x > W - r) { b.x = W - r; b.vx = -Math.abs(b.vx) * 0.6; }
      if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy) * 0.5; }

      if (!b.scored) {
        [hx - hoopR, hx + hoopR].forEach(function (rx) {
          var dx = b.x - rx, dy = b.y - hy, d = Math.hypot(dx, dy), min = r + 3;
          if (d < min && d > 0) {
            var nx = dx / d, ny = dy / d;
            b.x = rx + nx * min; b.y = hy + ny * min;
            var vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= (1 + E_RIM) * vn * nx; b.vy -= (1 + E_RIM) * vn * ny;
              b.w = -b.vx / r * 0.6;
              if (-vn > 2) boardShake = 8;
            }
          }
        });
        if (py < hy && b.y >= hy && b.vy > 0 && Math.abs(b.x - hx) < hoopR - 3) {
          b.scored = true; scoreAnim = 60; netAmp = 1;
          setActiveLang(b.code);
          if (!commit) {
            var code = b.code;
            commit = window.setTimeout(function () { onChangeRef.current(code); }, 900);
          }
        }
      }
      if (b.y >= homeY) {
        b.y = homeY;
        b.vy = b.vy > 1.5 ? -b.vy * E_FLOOR : 0;
        b.vx *= 0.97; b.w = b.vx / r;
      }
    }

    function update() {
      frame++;
      if (boardShake > 0) boardShake--;
      if (scoreAnim > 0) scoreAnim--;
      netAmp *= 0.95;
      var b = play; if (!b) return;
      if (b.mode === "fly") {
        b.t++;
        sub(b, 0.5); sub(b, 0.5);
        var rest = b.y >= homeY - 0.5 && Math.abs(b.vx) < 0.8 && b.vy < 1;
        if ((rest && b.t > 20) || b.t > 300) { b.mode = "back"; b.t = 0; b.bx = b.x; b.by = b.y; b.w = 0; }
      } else if (b.mode === "back") {
        b.t += 1 / 26;
        var k = Math.min(1, b.t), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        b.x = b.bx + (b.hx - b.bx) * e;
        b.y = b.by + (homeY - b.by) * e - Math.sin(Math.PI * k) * 40;
        b.ang += 0.08 * (1 - k);
        if (k >= 1) { b.mode = "home"; b.x = b.hx; b.y = homeY; b.vx = b.vy = 0; b.scored = false; play = null; }
      }
    }

    /* ── drawing ── */
    function shadow(x, h) {
      var k = 1 - 0.6 * Math.min(1, h / (H * 0.5));
      ctx.fillStyle = "rgba(0,0,0," + (0.38 * k) + ")";
      ctx.beginPath(); ctx.ellipse(x, homeY + r * 0.95, r * 0.85 * k, r * 0.2 * k, 0, 0, TAU); ctx.fill();
    }
    function drawBall(b) {
      var sp = sprites[b.code]; if (!sp) return;
      var sc = b.mode === "drag" ? 1.08 : 1;
      ctx.save(); ctx.translate(b.x, b.y); ctx.scale(sc, sc);
      ctx.save(); ctx.rotate(b.ang); ctx.drawImage(sp.base, -r, -r, r * 2, r * 2); ctx.restore();
      ctx.drawImage(sp.shade, -r, -r, r * 2, r * 2);
      ctx.restore();
    }
    function drawBoard() {
      var bw = hoopR * 3, bh = hoopR * 1.9, sx = boardShake > 0 ? (Math.random() - 0.5) * boardShake * 0.4 : 0;
      ctx.save(); ctx.translate(sx, 0);
      ctx.fillStyle = "rgba(255,255,255,.07)"; ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(hx - bw / 2, hy - bh - 10, bw, bh, 8); else ctx.rect(hx - bw / 2, hy - bh - 10, bw, bh);
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(hx - bw * 0.2, hy - bh * 0.62, bw * 0.4, bh * 0.4);
      ctx.restore();
    }
    function drawRim(back) {
      ctx.strokeStyle = "#f97316"; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(hx, hy, hoopR, hoopR * 0.28, 0, back ? Math.PI : 0, back ? TAU : Math.PI);
      ctx.stroke();
    }
    function netPt(i, f, pull, bx) {
      var a = (i / 8) * Math.PI, c = Math.cos(a);
      var tx = hx + c * hoopR, ty = hy + Math.sin(a) * hoopR * 0.28;
      var sw = Math.sin(frame * 0.5 + i * 0.4) * netAmp * 5;
      var botX = hx + c * hoopR * 0.5 + sw + (bx - hx) * pull * 0.5, botY = hy + netD;
      var midX = (tx + botX) / 2 + c * pull * hoopR * 0.3 + sw * 0.5, midY = hy + netD * 0.5;
      var u = 1 - f;
      return [u * u * tx + 2 * u * f * midX + f * f * botX, u * u * ty + 2 * u * f * midY + f * f * botY];
    }
    function drawNet() {
      var pull = 0, bx = hx;
      if (play && play.y > hy - r && play.y < hy + netD + r && Math.abs(play.x - hx) < hoopR) {
        pull = Math.max(0, 1 - Math.abs(play.y - (hy + netD * 0.4)) / (netD * 0.9)); bx = play.x;
      }
      ctx.save(); ctx.strokeStyle = "rgba(255,255,255,.4)"; ctx.lineWidth = 1;
      for (var i = 0; i <= 8; i++) {
        ctx.beginPath();
        for (var k = 0; k <= 6; k++) {
          var p = netPt(i, k / 6, pull, bx);
          if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      [0.3, 0.6, 0.95].forEach(function (f) {
        ctx.beginPath();
        for (var j = 0; j <= 8; j++) {
          var q = netPt(j, f, pull, bx);
          if (j) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
        }
        ctx.stroke();
      });
      ctx.restore();
    }

    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      var focused = document.activeElement === canvas;

      balls.forEach(function (b, i) {
        var colPair = LANG_COLORS[b.code];
        var col = (colPair && colPair[0]) || "#8ab4ff", on = b.code === valueRef.current;
        ctx.save();
        ctx.strokeStyle = on ? col : "rgba(255,255,255,.1)"; ctx.lineWidth = on ? 2 : 1; ctx.setLineDash(on ? [] : [4, 4]);
        ctx.beginPath(); ctx.arc(b.hx, homeY, r + 7, 0, TAU); ctx.stroke();
        if (focused && kb === i) {
          ctx.setLineDash([]); ctx.strokeStyle = "rgba(255,255,255,.55)";
          ctx.beginPath(); ctx.arc(b.hx, homeY, r + 12, 0, TAU); ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = on ? col : "rgba(255,255,255,.3)";
        ctx.font = (on ? 500 : 300) + " 11px Figtree, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.fillText(DISPLAY_LANGS[i].name, b.hx, homeY + r + 14);
        if (b.mode === "home") shadow(b.hx, 0);
      });
      balls.forEach(function (b) { if (b.mode === "home") drawBall(b); });

      drawBoard(); drawRim(true);
      var behind = false;
      if (play) {
        shadow(play.x, homeY - play.y);
        behind = play.vy > 0 && play.mode === "fly" && play.y > hy - r * 1.8 && play.y < hy + netD + r && Math.abs(play.x - hx) < hoopR + r;
        if (behind) drawBall(play);
      }
      drawRim(false); drawNet();
      ctx.strokeStyle = "#f97316"; ctx.lineWidth = 2.5;
      [-1, 1].forEach(function (s) {
        ctx.beginPath(); ctx.moveTo(hx + s * (hoopR + 2), hy); ctx.lineTo(hx + s * (hoopR + 2), hy - 6); ctx.stroke();
      });
      if (play && !behind) drawBall(play);

      if (scoreAnim > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(scoreAnim / 20, 1) * Math.min(1, (60 - scoreAnim) / 8);
        ctx.fillStyle = "#fbbf24"; ctx.font = "700 " + (26 + (60 - scoreAnim) * 0.2) + "px Figtree, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("SCORE!", hx, hy - hoopR * 2.1 - (60 - scoreAnim) * 0.8);
        ctx.restore();
      }
    }

    /* ── input ── */
    function shoot(b) {
      var T = 44, dx = hx - b.x, dy = hy - b.y;
      b.mode = "fly"; b.t = 0; b.scored = false;
      b.vx = dx / T; b.vy = (dy - G * (T * T / 2 + T / 4)) / T; b.w = -0.1;
      play = b;
    }
    function pos(e) {
      var rc = canvas.getBoundingClientRect();
      return { x: e.clientX - rc.left, y: e.clientY - rc.top };
    }

    function onDown(e) {
      if (play) return;
      var p = pos(e); var best = null, bd = r + 14;
      balls.forEach(function (b) {
        var d = Math.hypot(p.x - b.x, p.y - b.y);
        if (d < bd) { bd = d; best = b; }
      });
      if (!best) return;
      var b = best;
      play = b; b.mode = "drag"; b.scored = false; b.t = 0; b.w = 0;
      drag = { b: b, ox: p.x - b.x, oy: p.y - b.y, sx: p.x, sy: p.y, st: performance.now(), s: [{ x: p.x, y: p.y, t: performance.now() }] };
      kb = balls.indexOf(b);
      canvas.setPointerCapture(e.pointerId); e.preventDefault();
    }
    function onMove(e) {
      if (!drag) return;
      var p = pos(e), now = performance.now();
      drag.b.x = Math.max(r, Math.min(W - r, p.x - drag.ox));
      drag.b.y = Math.max(r, Math.min(homeY, p.y - drag.oy));
      drag.s.push({ x: p.x, y: p.y, t: now });
      while (drag.s.length > 2 && now - drag.s[0].t > 90) drag.s.shift();
      e.preventDefault();
    }
    function onUp(e) {
      if (!drag) return;
      var d = drag; drag = null;
      var b = d.b, p = pos(e), now = performance.now();
      if (Math.hypot(p.x - d.sx, p.y - d.sy) < 8 && now - d.st < 300) { shoot(b); return; }
      var a = d.s[0], z = d.s[d.s.length - 1], dt = Math.max(1, z.t - a.t) / 16.667;
      var vx = (z.x - a.x) / dt * 1.15, vy = (z.y - a.y) / dt * 1.15;
      var sp = Math.hypot(vx, vy);
      if (sp > 24) { vx *= 24 / sp; vy *= 24 / sp; }
      if (sp < 1.5) { vx = 0; vy = 0; }
      b.vx = vx; b.vy = vy; b.w = vx / r; b.mode = "fly"; b.t = 0;
    }
    function onKey(e) {
      if (e.key === "ArrowRight") { kb = (kb + 1) % balls.length; e.preventDefault(); }
      else if (e.key === "ArrowLeft") { kb = (kb + balls.length - 1) % balls.length; e.preventDefault(); }
      else if ((e.key === "Enter" || e.key === " ") && !play) { shoot(balls[kb]); e.preventDefault(); }
    }

    /* ── loop (fixed 60Hz step, no state per frame) ── */
    var last = performance.now(), acc = 0;
    function loop(now) {
      acc += Math.min(50, now - last); last = now;
      while (acc >= 16.667) { acc -= 16.667; update(); }
      draw();
      raf = requestAnimationFrame(loop);
    }

    layout();
    var ro = new ResizeObserver(layout);
    ro.observe(canvas);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (!dead && W) buildSprites(); });
    }
    canvas.addEventListener("pointerdown", onDown, { passive: false });
    canvas.addEventListener("pointermove", onMove, { passive: false });
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("keydown", onKey);
    raf = requestAnimationFrame(loop);

    return {
      destroy: function () {
        dead = true; cancelAnimationFrame(raf); ro.disconnect(); clearTimeout(commit);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
        canvas.removeEventListener("keydown", onKey);
      },
    };
  }

  /* ══════════════════════════════════════════════
     MAIN DISPLAY PAGE
  ══════════════════════════════════════════════ */
  var state = {
    language: "hi",
    current: null,
    history: [],
    fontSize: 64,
    started: false,
    speakEnabled: true,
    noVoice: false,
    loading: false,
    error: "",
    connected: false,
    scramble: 0,
    ready: false,
    showSelector: false,
  };

  var queue = [];
  var processing = false;
  var clearVersion = 0;
  var sentenceId = 0;

  var elMain, elBarInner, elStage, elFootLang;
  var classLabel = ""; /* "Maths 9A · K7QM2X · " — filled when the server says hello */
  var dom = { history: null, card: null, cardText: null, cardEng: null, cardTag: null, waiting: null, err: null, errText: null, warn: null, warnText: null };
  var particle = null;
  var particleAccent = null;
  var selector = null;
  var scrambleTimer = null;
  var scramblePrev = 0;

  function accentRgb() {
    return ACCENT_MAP[state.language] || "138,180,255";
  }
  function selectedLang() {
    return findLang(state.language);
  }

  /* ── grapheme scramble ── */
  function scrambleTo(node, text, trigger, initial) {
    if (!initial && scramblePrev === trigger) return;
    scramblePrev = trigger;
    if (scrambleTimer) { clearInterval(scrambleTimer); scrambleTimer = null; }
    if (initial) { node.textContent = text; return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.textContent = text; return;
    }
    var chars = Array.from(text);
    var pool  = chars.filter(function (c) { return c.trim(); });
    var total = 26, f = 0;
    scrambleTimer = setInterval(function () {
      f++;
      if (f >= total) { clearInterval(scrambleTimer); scrambleTimer = null; node.textContent = text; return; }
      var rev = Math.floor((f / total) * chars.length);
      node.textContent = chars.map(function (c, i) {
        if (i < rev || !c.trim()) return c;
        var pick = pool[Math.floor(Math.random() * pool.length)];
        return pick === undefined ? c : pick;
      }).join("");
    }, 26);
  }

  /* ── rendering ── */
  function renderMain() {
    elMain.className = "dp" + (state.ready ? " dp-ready" : "");
    elMain.style.setProperty("--accent", accentRgb());
    elMain.style.setProperty("--c1", langColor1(state.language));
  }

  function renderBar() {
    var lang = selectedLang();
    var html = "";

    html += '<a href="/classes" class="dp-back">' + ICON_BACK + " My classes</a>";
    html += '<div class="dp-sep"></div>';

    html += '<div class="dp-pill' + (state.connected ? " live" : "") + '">' +
      '<span class="dp-pill-dot"></span>' +
      (state.connected ? "Receiving" : "Waiting for teacher") +
      "</div>";

    html += '<button class="dp-lang-badge" data-act="lang" aria-label="Change language">' +
      '<span class="dp-lang-badge-dot"></span>' +
      esc(lang.native) + " · " + esc(lang.name) +
      "</button>";

    html += '<button class="dp-ico-btn' + (state.speakEnabled ? " on" : "") + '" data-act="speech" aria-label="' +
      (state.speakEnabled ? "Disable speech" : "Enable speech") + '">' +
      (state.speakEnabled ? ICON_SPEAK_ON : ICON_SPEAK_OFF) +
      "</button>";

    html += '<div class="dp-fs">' +
      '<button class="dp-fs-btn" data-act="smaller" aria-label="Smaller text">−</button>' +
      '<span class="dp-fs-val">' + state.fontSize + "px</span>" +
      '<button class="dp-fs-btn" data-act="larger" aria-label="Larger text">+</button>' +
      "</div>";

    if (state.loading) {
      html += '<div class="dp-loading">' +
        [0, 1, 2].map(function (i) { return '<i style="--i:' + i + '"></i>'; }).join("") +
        '<span style="margin-left:4px">Translating</span></div>';
    }

    if (!state.started) {
      html += '<button class="dp-start-btn" data-act="start" style="margin-left:auto">' +
        "<span>Enable Audio</span>" +
        '<span class="dp-start-arr" aria-hidden="true">' + ICON_ARROW + ICON_ARROW + "</span>" +
        "</button>";
    } else {
      html += '<span style="margin-left:auto;font-size:12px;color:var(--dim)">Audio ✓</span>';
    }

    elBarInner.innerHTML = html;
  }

  function clearNode(key) {
    var n = dom[key];
    if (!n) return;
    if (key === "waiting" && particle) { particle.stop(); particle = null; particleAccent = null; }
    if (n.parentNode) n.parentNode.removeChild(n);
    dom[key] = null;
    if (key === "card") { dom.cardText = null; dom.cardEng = null; dom.cardTag = null; }
    if (key === "err") dom.errText = null;
    if (key === "warn") dom.warnText = null;
  }

  function buildCard() {
    var node = document.createElement("div");
    node.className = "dp-card dp-in";
    node.style.setProperty("--d", ".1s");
    var lang = selectedLang();
    node.innerHTML =
      '<div class="dp-live-tag"><span class="dp-live-dot"></span>Live Translation · ' + esc(lang.native) + "</div>" +
      '<h2 class="dp-translation"></h2>' +
      '<div class="dp-eng-wrap"><p class="dp-eng-label">Original English</p><p class="dp-eng-text"></p></div>';
    dom.card = node;
    dom.cardTag = node.querySelector(".dp-live-tag");
    dom.cardText = node.querySelector(".dp-translation");
    dom.cardEng = node.querySelector(".dp-eng-text");
  }

  function buildWaiting() {
    var node = document.createElement("div");
    node.className = "dp-waiting dp-in";
    node.style.setProperty("--d", ".1s");

    var canvas = document.createElement("canvas");
    canvas.className = "pf-canvas";
    canvas.setAttribute("aria-hidden", "true");
    node.appendChild(canvas);

    var content = document.createElement("div");
    content.className = "dp-wait-content";
    var lang = selectedLang();
    content.innerHTML =
      '<h2 class="dp-wait-title">Waiting for<br>the teacher…</h2>' +
      '<p class="dp-wait-sub">Translations will appear here in ' + esc(lang ? lang.name : "your language") +
        " the moment speaking begins.</p>" +
      '<button class="dp-wait-hint" data-act="lang">🏀 Change language</button>';
    node.appendChild(content);

    dom.waiting = node;
  }

  function buildNotice(cls, icon, strongText, msgText) {
    var node = document.createElement("div");
    node.className = "dp-notice " + cls + " dp-in";
    node.innerHTML =
      '<span class="dp-notice-icon">' + icon + "</span>" +
      '<div><strong style="display:block;margin-bottom:3px;font-weight:500">' + strongText + "</strong></div>";
    var textNode = document.createTextNode(msgText);
    node.querySelector("div").appendChild(textNode);
    return { node: node, textNode: textNode };
  }

  function renderStage() {
    var lang = selectedLang();
    var restartParticle = false;

    if (state.current) {
      /* history */
      if (state.history.length > 0) {
        if (!dom.history) {
          var h = document.createElement("div");
          h.className = "dp-history dp-in";
          h.style.setProperty("--d", ".05s");
          dom.history = h;
        }
        dom.history.innerHTML = state.history.slice(0, 3).map(function (item) {
          var fs = "clamp(13px, " + (Math.max(state.fontSize * 0.28, 13) / 16) + "rem, " +
            Math.max(state.fontSize * 0.3, 16) + "px)";
          return '<p class="dp-hist" style="font-size:' + fs + ';margin-bottom:6px">' + esc(item.translated) + "</p>";
        }).join("");
      } else {
        clearNode("history");
      }

      clearNode("waiting");

      var fresh = false;
      if (!dom.card) { buildCard(); fresh = true; }
      dom.cardTag.innerHTML = '<span class="dp-live-dot"></span>Live Translation · ' + esc(lang.native);
      dom.cardText.style.fontSize = "clamp(26px, " + (state.fontSize / 10) + "vw, " + state.fontSize + "px)";
      scrambleTo(dom.cardText, state.current.translated, state.scramble, fresh);
      dom.cardEng.textContent = state.current.english;
    } else {
      clearNode("history");
      clearNode("card");
      if (!dom.waiting) { buildWaiting(); restartParticle = true; }
      else if (particleAccent !== accentRgb()) restartParticle = true;
      var sub = dom.waiting.querySelector(".dp-wait-sub");
      if (sub) {
        sub.textContent = "Translations will appear here in " + (lang ? lang.name : "your language") +
          " the moment speaking begins.";
      }
    }

    /* notices */
    if (state.error) {
      if (!dom.err) {
        var e = buildNotice("dp-notice-err", "!", "Translation Error", state.error);
        dom.err = e.node; dom.errText = e.textNode;
      } else {
        dom.errText.nodeValue = state.error;
      }
    } else {
      clearNode("err");
    }

    if (state.noVoice && state.speakEnabled) {
      var warnMsg = "Text is translating correctly — your device has no speech voice for " +
        (lang ? lang.name : "") + ".";
      if (!dom.warn) {
        var w = buildNotice("dp-notice-warn", "i", "No voice for this language", warnMsg);
        dom.warn = w.node; dom.warnText = w.textNode;
      } else {
        dom.warnText.nodeValue = warnMsg;
      }
    } else {
      clearNode("warn");
    }

    orderStage();

    /* ParticleField mounts after it is in the DOM (its effect runs on mount),
       and re-runs its effect when accentRgb changes. */
    if (restartParticle && dom.waiting) {
      if (particle) particle.stop();
      var pfCanvas = dom.waiting.querySelector(".pf-canvas");
      particleAccent = accentRgb();
      particle = mountParticleField(pfCanvas, particleAccent);
    }
  }

  function orderStage() {
    var order = [];
    if (dom.history) order.push(dom.history);
    if (dom.card) order.push(dom.card);
    if (dom.waiting) order.push(dom.waiting);
    if (dom.err) order.push(dom.err);
    if (dom.warn) order.push(dom.warn);
    for (var i = 0; i < order.length; i++) {
      if (elStage.children[i] !== order[i]) {
        elStage.insertBefore(order[i], elStage.children[i] || null);
      }
    }
  }

  function renderFoot() {
    var lang = selectedLang();
    if (elFootLang) elFootLang.textContent = classLabel + lang.name + " · Live Display";
  }

  function renderSelector() {
    if (state.showSelector) {
      if (selector) return;
      var overlay = document.createElement("div");
      overlay.className = "dp-selector-overlay";
      overlay.innerHTML =
        '<button class="dp-selector-close" aria-label="Close">×</button>' +
        '<p class="dp-selector-title">Flick a ball into the hoop — or just tap one</p>';
      var wrap = document.createElement("div");
      wrap.className = "bsk-wrap";
      overlay.appendChild(wrap);
      elMain.appendChild(overlay);

      overlay.querySelector(".dp-selector-close").addEventListener("click", function () {
        setShowSelector(false);
      });

      var instance = mountBasketballSelector(wrap, state.language, function (code) {
        setLanguage(code);
        setShowSelector(false);
      });

      selector = {
        overlay: overlay,
        destroy: function () {
          instance.destroy();
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        },
      };
    } else if (selector) {
      selector.destroy();
      selector = null;
    }
  }

  function render() {
    renderMain();
    renderBar();
    renderStage();
    renderFoot();
    renderSelector();
  }

  /* ── state setters ── */
  function setLanguage(code) {
    state.language = code;
    render();
  }
  function setShowSelector(v) {
    state.showSelector = v;
    renderSelector();
  }
  function setFontSize(v) {
    state.fontSize = v;
    renderBar();
    renderStage();
  }
  function setStarted(v) {
    state.started = v;
    renderBar();
  }
  function setNoVoice(v) {
    state.noVoice = v;
    renderStage();
  }
  function setLoading(v) {
    state.loading = v;
    renderBar();
  }
  function setError(v) {
    state.error = v;
    renderStage();
  }
  function setConnected(v) {
    state.connected = v;
    renderBar();
  }

  function handleSpeechToggle() {
    var n = !state.speakEnabled;
    state.speakEnabled = n;
    if (!n && "speechSynthesis" in window) window.speechSynthesis.cancel();
    renderBar();
    renderStage();
  }

  /* ── translation queue ── */
  function processQueue() {
    if (processing) return Promise.resolve();
    processing = true;
    setLoading(true);
    return (async function () {
      try {
        while (queue.length > 0) {
          var item = queue.shift();
          if (!item) continue;
          var ver = clearVersion;
          setError("");
          try {
            var res = await fetch("/api/translate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: item.text, from: "en", to: item.language }),
            });
            var data = await res.json();
            if (!res.ok) throw new Error(data.error || "Translation failed.");
            if (typeof data.translated !== "string") throw new Error("Invalid response.");
            if (ver !== clearVersion) continue;
            var result = { id: ++sentenceId, english: item.text, translated: data.translated };
            if (state.current) state.history = [state.current].concat(state.history).slice(0, 3);
            state.current = result;
            state.scramble = state.scramble + 1;
            renderStage();
            try {
              window.VEdu.trackEvent({
                type: "classroom",
                language: item.language,
                topic: item.text,
                ts: Date.now(),
              });
            } catch (e) {}
            if (state.speakEnabled && state.started) {
              state.noVoice = !window.VEdu.speak(data.translated, item.language);
              renderStage();
            }
          } catch (err) {
            if (ver !== clearVersion) continue;
            setError(err instanceof Error ? err.message : "Something went wrong.");
          }
        }
      } finally {
        processing = false;
        setLoading(false);
        if (queue.length > 0) processQueue();
      }
    })();
  }

  /* ── init ── */
  function init() {
    elMain = document.getElementById("dp-main");
    elBarInner = elMain.querySelector(".dp-bar-inner");
    elStage = elMain.querySelector(".dp-stage");
    elFootLang = document.getElementById("dp-foot-lang");

    /* bar + stage click handling */
    elMain.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-act]") : null;
      if (!btn) return;
      if (selector && selector.overlay.contains(btn)) return;
      var act = btn.getAttribute("data-act");
      if (act === "lang") setShowSelector(true);
      else if (act === "speech") handleSpeechToggle();
      else if (act === "smaller") setFontSize(Math.max(28, state.fontSize - 8));
      else if (act === "larger") setFontSize(Math.min(120, state.fontSize + 8));
      else if (act === "start") {
        if ("speechSynthesis" in window) window.speechSynthesis.resume();
        setStarted(true);
      }
    });

    render();

    /* effects */
    setTimeout(function () {
      state.ready = true;
      renderMain();
    }, 60);

    var unsub = window.VEdu.subscribe(function (msg) {
      if (msg.type === "hello" && msg.class) {
        classLabel = msg.class.name + " · " + msg.class.code + " · ";
        document.title = "VEdu — " + msg.class.name;
        renderFoot();
        return;
      }
      if (msg.type === "clear") {
        clearVersion++;
        queue = [];
        state.current = null;
        state.history = [];
        state.error = "";
        state.noVoice = false;
        state.loading = false;
        if (scrambleTimer) { clearInterval(scrambleTimer); scrambleTimer = null; }
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        render();
        return;
      }
      if (msg.type === "sentence" && msg.text.trim()) {
        queue.push({ text: msg.text.trim(), language: state.language });
        setConnected(true);
        processQueue();
      }
    });

    window.addEventListener("beforeunload", function () {
      unsub();
      queue = [];
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
