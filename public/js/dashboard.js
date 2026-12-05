/**
 * VEdu dashboard — plain-JS port of app/dashboard/page.tsx.
 * Every class name, glyph and inline style matches the original component.
 */
(function () {
  "use strict";

  /* ───────────── constants (page.tsx) ───────────── */
  var NAMES = {
    en: "English", hi: "Hindi", bn: "Bengali", mr: "Marathi",
    te: "Telugu", ta: "Tamil", gu: "Gujarati", kn: "Kannada"
  };
  var NATIVE = {
    en: "En", hi: "हिं", bn: "বা", mr: "मरा", te: "తె", ta: "த", gu: "ગુ", kn: "ಕ"
  };
  var LC = {
    en: "#e5e7eb", hi: "#8ab4ff", bn: "#c58af9", mr: "#67e8f9",
    te: "#4ade80", ta: "#fbbf24", gu: "#f9a8d4", kn: "#86efac"
  };
  var TYPES = {
    translate: { label: "Translations", color: "#8ab4ff", xp: 10, icon: "🌐" },
    lesson: { label: "Lessons", color: "#4ade80", xp: 20, icon: "📖" },
    quiz: { label: "Quizzes", color: "#fbbf24", xp: 15, icon: "🎯" },
    classroom: { label: "Classroom", color: "#c58af9", xp: 5, icon: "🏫" },
    pdf: { label: "PDFs", color: "#f9a8d4", xp: 25, icon: "📄" }
  };
  var TYPE_KEYS = Object.keys(TYPES);
  var TITLES = ["Curious", "Explorer", "Scholar", "Linguist", "Polyglot", "Sage", "Legend"];
  var DAY = 864e5;
  var EASE = "cubic-bezier(.16,1,.3,1)";
  var R_IN = 46, R_LEN = 88;

  /* ───────────── helpers ───────────── */
  function pad2(n) { return String(n).padStart(2, "0"); }

  function dayKey(t) {
    var d = typeof t === "number" ? new Date(t) : t;
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  function hourLabel(h) { return (h % 12 || 12) + " " + (h < 12 ? "AM" : "PM"); }
  function ago(t) {
    var s = (Date.now() - t) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    var d = Math.floor(s / 86400);
    return d < 30 ? d + "d ago" : new Date(t).toLocaleDateString();
  }
  function pctOf(e) { return Math.round(((e.score || 0) / (e.total || 1)) * 100); }
  function xpOf(e) {
    var t = TYPES[e.type];
    return (t ? t.xp : 5) + (e.type === "quiz" && e.total ? Math.round(pctOf(e) / 10) : 0);
  }
  function esc(s) { return window.VEdu.esc(s); }
  function maxOf(arr) { return arr.reduce(function (m, v) { return v > m ? v : m; }, -Infinity); }
  function reduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function makeSample(now) {
    var s = 7;
    function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    var langs = ["hi", "hi", "hi", "ta", "ta", "bn", "mr", "te", "gu", "kn", "en"];
    var types = ["translate", "translate", "translate", "lesson", "lesson", "quiz", "quiz", "classroom", "pdf"];
    var topics = ["Photosynthesis", "Fractions", "Water cycle", "Solar system", "Grammar basics", "Indian history", "Algebra intro", "Ecosystems"];
    var out = [];
    for (var d = 59; d >= 0; d--) {
      if (rnd() < (d % 7 === 6 ? 0.55 : 0.22)) continue;
      var n = 1 + Math.floor(rnd() * 5);
      for (var k = 0; k < n; k++) {
        var type = types[Math.floor(rnd() * types.length)];
        var dt = new Date(now - d * DAY);
        dt.setHours(rnd() < 0.55 ? 18 + Math.floor(rnd() * 5) : 7 + Math.floor(rnd() * 4), Math.floor(rnd() * 60));
        if (dt.getTime() > now) continue;
        var ev = {
          type: type,
          language: langs[Math.floor(rnd() * langs.length)],
          topic: topics[Math.floor(rnd() * topics.length)],
          ts: dt.getTime()
        };
        if (type === "quiz") {
          ev.total = 10;
          ev.score = Math.max(3, Math.min(10, Math.round(5 + ((60 - d) / 60) * 3.5 + rnd() * 2.5)));
        }
        out.push(ev);
      }
    }
    return out.sort(function (a, b) { return a.ts - b.ts; });
  }

  /* ───────────── page state ───────────── */
  var S = {
    events: [],
    ready: false,
    on: false,
    demo: false,
    now: 0,
    range: "30d",
    lang: null,
    type: null,
    day: null,
    hLang: null,
    hHour: null,
    hDay: null,
    hQ: null,
    more: false,
    confirm: false
  };

  var root = null, bodyEl = null, auroraEl = null;
  var shellBuilt = false, lastEmpty = null;
  var cur = null;
  var patches = [];
  var tw = {};
  var nums = {};
  var numRaf = {};
  var sigs = {};

  function byId(id) { return bodyEl.querySelector("#" + id); }

  /* ───────────── derived data ───────────── */
  function compute() {
    var now = S.now;
    var all = (S.demo ? makeSample(now) : S.events).slice().sort(function (a, b) { return a.ts - b.ts; });

    var cutoff = S.range === "7d" ? now - 7 * DAY : S.range === "30d" ? now - 30 * DAY : 0;
    var base = all.filter(function (e) { return e.ts >= cutoff; });

    function pass(e, l, t, d) {
      return (!l || e.language === l) && (!t || e.type === t) && (!d || dayKey(e.ts) === d);
    }
    var view = base.filter(function (e) { return pass(e, S.lang, S.type, S.day); });
    var langView = base.filter(function (e) { return pass(e, null, S.type, S.day); });
    var typeView = base.filter(function (e) { return pass(e, S.lang, null, S.day); });
    var heatSrc = all.filter(function (e) { return pass(e, S.lang, S.type, null); });

    /* level / xp / streak */
    var xp = all.reduce(function (s, e) { return s + xpOf(e); }, 0);
    var lvl = Math.floor(Math.sqrt(xp / 40)) + 1;
    var lvlStart = 40 * Math.pow(lvl - 1, 2), lvlEnd = 40 * Math.pow(lvl, 2);
    var lvlPct = (xp - lvlStart) / (lvlEnd - lvlStart);

    var daySet = {};
    all.forEach(function (e) { daySet[dayKey(e.ts)] = 1; });
    var streak = 0;
    var t = now;
    if (!daySet[dayKey(t)]) t -= DAY;
    while (daySet[dayKey(t)]) { streak++; t -= DAY; }
    var sorted = Object.keys(daySet).sort();
    var best = 0, run = 0, prev = 0;
    sorted.forEach(function (k) {
      var p = k.split("-").map(Number);
      var ts = new Date(p[0], p[1] - 1, p[2]).getTime();
      run = prev && Math.round((ts - prev) / DAY) === 1 ? run + 1 : 1;
      prev = ts;
      best = Math.max(best, run);
    });

    /* per-visual data */
    var quizzes = view.filter(function (e) { return e.type === "quiz" && e.total; });
    var avg = quizzes.length
      ? Math.round(quizzes.reduce(function (s, e) { return s + pctOf(e); }, 0) / quizzes.length)
      : 0;
    function typeCount(ty) { return typeView.filter(function (e) { return e.type === ty; }).length; }
    var typeTotal = typeView.length || 1;

    var langCounts = Object.keys(NAMES).map(function (c) {
      return { code: c, n: langView.filter(function (e) { return e.language === c; }).length };
    });
    var langMax = Math.max(1, maxOf(langCounts.map(function (l) { return l.n; })));
    var langSum = langCounts.reduce(function (s, l) { return s + l.n; }, 0) || 1;

    var hours = [];
    for (var i = 0; i < 24; i++) hours.push(0);
    view.forEach(function (e) { hours[new Date(e.ts).getHours()]++; });
    var hourMax = Math.max(1, maxOf(hours));

    var hm = {};
    heatSrc.forEach(function (e) {
      var k = dayKey(e.ts);
      hm[k] = (hm[k] || 0) + 1;
    });
    var today = new Date(now);
    var start = new Date(today);
    start.setDate(today.getDate() - today.getDay() - 19 * 7);
    var cells = [];
    for (var j = 0; j < 140; j++) {
      var dd = new Date(start);
      dd.setDate(start.getDate() + j);
      cells.push({ key: dayKey(dd), n: hm[dayKey(dd)] || 0, future: dd.getTime() > now, i: j });
    }
    var heatMax = Math.max(1, maxOf(Object.keys(hm).map(function (k) { return hm[k]; })));

    var accent = S.lang ? LC[S.lang] : "#8ab4ff";

    /* insights */
    var insights = [];
    var top = langCounts.slice().sort(function (a, b) { return b.n - a.n; })[0];
    if (top && top.n > 0 && !S.lang) {
      insights.push({
        icon: "🗣️",
        text: NAMES[top.code] + " is your most-used language — " + Math.round((top.n / langSum) * 100) + "% of activity."
      });
    }
    var ph = hours.indexOf(maxOf(hours));
    if (view.length > 2) {
      insights.push({
        icon: ph >= 21 || ph < 4 ? "🦉" : ph < 12 ? "🌅" : "🌆",
        text: "You learn most around " + hourLabel(ph) + "."
      });
    }
    var dow = [0, 0, 0, 0, 0, 0, 0];
    view.forEach(function (e) { dow[new Date(e.ts).getDay()]++; });
    if (view.length > 4) {
      insights.push({
        icon: "📅",
        text: ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][dow.indexOf(maxOf(dow))] + " are your busiest day."
      });
    }
    if (quizzes.length >= 4) {
      var half = Math.floor(quizzes.length / 2);
      function av(arr) { return arr.reduce(function (s, e) { return s + pctOf(e); }, 0) / arr.length; }
      var diff = Math.round(av(quizzes.slice(-half)) - av(quizzes.slice(0, half)));
      insights.push({
        icon: diff >= 0 ? "📈" : "📉",
        text: diff >= 0
          ? "Quiz scores are up " + diff + " points compared with your earlier quizzes."
          : "Quiz scores dipped " + Math.abs(diff) + " points lately — a quick revision lesson could help."
      });
    }
    if (!insights.length) insights = [{ icon: "✨", text: "Keep learning — more activity unlocks personal insights." }];

    /* badges */
    var langsUsedSet = {};
    all.forEach(function (e) { if (e.language !== "en") langsUsedSet[e.language] = 1; });
    var langsUsed = Object.keys(langsUsedSet).length;
    var lessons = all.filter(function (e) { return e.type === "lesson"; }).length;
    var qs = all.filter(function (e) { return e.type === "quiz" && e.total; });
    var qAvg = qs.length ? qs.reduce(function (s, e) { return s + pctOf(e); }, 0) / qs.length : 0;
    function hr(e) { return new Date(e.ts).getHours(); }
    var badges = [
      { icon: "🌱", name: "First steps", hint: "Do anything once", ok: all.length > 0 },
      { icon: "🔥", name: "On fire", hint: "3-day streak (best " + best + ")", ok: best >= 3 },
      { icon: "🌍", name: "Polyglot", hint: "3 languages (" + langsUsed + ")", ok: langsUsed >= 3 },
      { icon: "💯", name: "Perfectionist", hint: "Score 100% on a quiz", ok: qs.some(function (e) { return pctOf(e) === 100; }) },
      { icon: "🧠", name: "Sharp mind", hint: "80%+ average, 3+ quizzes", ok: qs.length >= 3 && qAvg >= 80 },
      { icon: "📚", name: "Bookworm", hint: "5 lessons (" + lessons + ")", ok: lessons >= 5 },
      { icon: "🦉", name: "Night owl", hint: "Learn after 10 PM", ok: all.some(function (e) { return hr(e) >= 22 || hr(e) < 4; }) },
      { icon: "🌅", name: "Early bird", hint: "Learn 4–7 AM", ok: all.some(function (e) { return hr(e) >= 4 && hr(e) < 8; }) }
    ];

    /* quiz trend geometry */
    var W = 600, H = 220, pl = 34, pr = 14, pt = 16, pb = 26;
    var list = quizzes.slice(-40);
    var qPts = list.map(function (e, i) {
      return {
        x: pl + (list.length === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (list.length - 1)),
        y: pt + (1 - pctOf(e) / 100) * (H - pt - pb),
        p: pctOf(e),
        e: e
      };
    });
    var qPath = qPts.map(function (p, i) {
      if (i === 0) return "M" + p.x + "," + p.y;
      var c = (qPts[i - 1].x + p.x) / 2;
      return "C" + c + "," + qPts[i - 1].y + " " + c + "," + p.y + " " + p.x + "," + p.y;
    }).join(" ");
    var qArea = qPts.length > 1
      ? qPath + " L" + qPts[qPts.length - 1].x + ",194 L" + qPts[0].x + ",194 Z"
      : "";

    return {
      all: all, base: base, view: view, langView: langView, typeView: typeView, heatSrc: heatSrc,
      xp: xp, lvl: lvl, lvlStart: lvlStart, lvlEnd: lvlEnd, lvlPct: lvlPct,
      streak: streak, best: best,
      quizzes: quizzes, avg: avg, typeCount: typeCount, typeTotal: typeTotal,
      langCounts: langCounts, langMax: langMax, langSum: langSum,
      hours: hours, hourMax: hourMax,
      heat: { cells: cells, max: heatMax },
      accent: accent, insights: insights, badges: badges,
      qPts: qPts, qPath: qPath, qArea: qArea
    };
  }

  /* ───────────── animated bits (Ring / Num / transitions) ───────────── */
  function twOld(key, init) { return key in tw ? tw[key] : init; }
  function queuePatch(sel, prop, val, key) {
    patches.push({ sel: sel, prop: prop, val: String(val), key: key });
  }
  function flushPatches() {
    var list = patches;
    patches = [];
    if (!list.length) return;
    void bodyEl.offsetHeight; /* commit the "from" values */
    window.requestAnimationFrame(function () {
      list.forEach(function (p) {
        var el = bodyEl.querySelector(p.sel);
        if (!el) return;
        el.style[p.prop] = p.val;
        tw[p.key] = p.val;
      });
    });
  }

  function numHTML(key, target, suffix) {
    var v = key in nums ? nums[key] : 0;
    return '<span data-num="' + key + '" data-target="' + target + '"' +
      (suffix ? ' data-suffix="' + suffix + '"' : "") + ">" +
      Math.round(v) + (suffix || "") + "</span>";
  }
  function runNums() {
    var list = bodyEl.querySelectorAll("[data-num]");
    Array.prototype.forEach.call(list, function (el) {
      var key = el.getAttribute("data-num");
      var target = Number(el.getAttribute("data-target"));
      var suffix = el.getAttribute("data-suffix") || "";
      if (numRaf[key]) window.cancelAnimationFrame(numRaf[key]);
      var from = key in nums ? nums[key] : 0;
      if (reduced() || from === target) {
        nums[key] = target;
        el.textContent = Math.round(target) + suffix;
        return;
      }
      var t0 = performance.now(), dur = 900;
      var f = function (now) {
        var k = Math.min(1, (now - t0) / dur);
        var val = from + (target - from) * (1 - Math.pow(1 - k, 3));
        nums[key] = val;
        el.textContent = Math.round(val) + suffix;
        numRaf[key] = k < 1 ? window.requestAnimationFrame(f) : 0;
      };
      numRaf[key] = window.requestAnimationFrame(f);
    });
  }

  function ringHTML(id, size, stroke, pct, color, children) {
    var r = (size - stroke) / 2, c = 2 * Math.PI * r;
    var clamped = Math.max(0, Math.min(1, S.on ? pct : 0));
    var target = c * (1 - clamped);
    var now = twOld("ring-" + id, c);
    queuePatch('[data-tw="ring-' + id + '"]', "strokeDashoffset", target, "ring-" + id);
    return '<div class="relative grid shrink-0 place-items-center" style="width:' + size + "px;height:" + size + 'px">' +
      '<svg width="' + size + '" height="' + size + '" class="-rotate-90">' +
        '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="' + stroke + '" />' +
        '<circle data-tw="ring-' + id + '" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + stroke + '" stroke-linecap="round" stroke-dasharray="' + c + '" stroke-dashoffset="' + now + '" style="transition:stroke-dashoffset 1.3s ' + EASE + ';filter:drop-shadow(0 0 6px ' + rgba(color, 0.5) + ')" />' +
      "</svg>" +
      '<div class="absolute inset-0 grid place-items-center text-center">' + children + "</div>" +
    "</div>";
  }

  /* ───────────── markup ───────────── */
  function panelInner(o) {
    var s = '<div class="mb-4 flex items-start justify-between gap-3"><div>' +
      '<h2 class="text-[15px] font-medium tracking-tight text-slate-100">' + o.title + "</h2>" +
      (o.sub ? '<p class="mt-0.5 text-xs text-slate-500">' + o.sub + "</p>" : "") +
      "</div>" + (o.right || "") + "</div>" + o.children;
    return s;
  }

  function headerInner(D, empty) {
    var s = "<div>" +
      '<p class="text-xs uppercase tracking-[.18em] text-slate-500">Your progress</p>' +
      '<h1 class="text-3xl font-light tracking-tight sm:text-4xl">Learning Dashboard</h1>' +
      "</div>" +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<div class="flex rounded-full border border-white/10 bg-white/[0.04] p-1">';
    ["7d", "30d", "all"].forEach(function (r) {
      s += '<button data-act="range" data-r="' + r + '" class="rounded-full px-3.5 py-1.5 text-xs font-medium transition ' +
        (S.range === r ? "bg-white text-black" : "text-slate-400 hover:text-white") + '">' +
        (r === "all" ? "All time" : r === "7d" ? "7 days" : "30 days") + "</button>";
    });
    s += "</div>";
    if (!empty) {
      s += '<button data-act="export" class="rounded-full border border-white/10 px-3.5 py-2 text-xs text-slate-300 hover:bg-white/5">Export</button>';
      if (!S.demo) {
        s += '<button data-act="clear" class="rounded-full border px-3.5 py-2 text-xs transition ' +
          (S.confirm ? "border-red-400 bg-red-500/20 text-red-200" : "border-red-400/25 text-red-300 hover:bg-red-500/10") + '">' +
          (S.confirm ? "Click again to confirm" : "Clear data") + "</button>";
      }
    }
    s += "</div>";
    return s;
  }

  function bannerInner() {
    if (!S.demo) return "";
    return '<div class="mb-4 flex items-center justify-between rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-2.5 text-xs text-amber-200">' +
      "<span>Showing sample data — nothing is saved.</span>" +
      '<button data-act="exit-demo" class="font-semibold underline-offset-2 hover:underline">Exit preview</button>' +
    "</div>";
  }

  function emptyInner() {
    return '<div class="relative mb-6 grid h-28 w-28 place-items-center" style="animation:vd-float 5s ease-in-out infinite">' +
        '<div class="vd-orb absolute inset-0 rounded-full" style="background:radial-gradient(circle,' + rgba("#8ab4ff", 0.4) + ',transparent 70%)"></div>' +
        '<span class="relative text-5xl">🏀</span>' +
      "</div>" +
      '<h2 class="text-xl font-light">Nothing here yet</h2>' +
      '<p class="mt-2 max-w-sm text-sm text-slate-400">Try Translate, Lesson, Quiz or Classroom, then come back — your streaks, levels and charts will light up.</p>' +
      '<button data-act="demo" class="mt-6 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:scale-[1.03]">Preview with sample data</button>';
  }

  function filtersInner(D) {
    var list = [];
    if (S.lang) list.push({ k: "lang", label: NAMES[S.lang] });
    if (S.type) list.push({ k: "type", label: TYPES[S.type].label });
    if (S.day) {
      list.push({
        k: "day",
        label: new Date(S.day + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })
      });
    }
    if (!list.length) return "";
    return '<div class="mb-4 flex flex-wrap items-center gap-2">' +
      '<span class="text-xs text-slate-500">Filtering by</span>' +
      list.map(function (f) {
        return '<button data-act="clear-filter" data-k="' + f.k + '" class="group inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-200 hover:border-red-300/40">' +
          f.label + '<span class="text-slate-500 group-hover:text-red-300">×</span></button>';
      }).join("") +
      '<button data-act="reset" class="text-xs text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline">Reset</button>' +
    "</div>";
  }

  function heatCapText(D) {
    if (S.hDay) {
      return new Date(S.hDay.key + "T00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" }) +
        " — " + S.hDay.n + " " + (S.hDay.n === 1 ? "activity" : "activities");
    }
    return D.heat.cells.filter(function (c) { return c.n > 0; }).length + " active days in the last 20 weeks";
  }

  function heatInner(D) {
    var legend = '<div class="hidden items-center gap-1 text-[10px] text-slate-500 sm:flex">Less' +
      [0.08, 0.3, 0.55, 0.8, 1].map(function (a) {
        return '<i class="h-2.5 w-2.5 rounded-[3px]" style="background:' + rgba(D.accent, a) + '"></i>';
      }).join("") + "More</div>";

    var cells = D.heat.cells.map(function (c) {
      if (c.future) return '<i class="h-4 w-4"></i>';
      var bg = c.n === 0 ? "rgba(255,255,255,.06)" : rgba(D.accent, 0.25 + 0.75 * (c.n / D.heat.max));
      return '<button data-act="day" data-key="' + c.key + '" data-heat="' + c.key + '" data-n="' + c.n + '"' +
        ' aria-label="' + c.key + ": " + c.n + ' activities"' +
        ' class="vd-cell h-4 w-4 rounded-[4px] transition-transform duration-200 hover:scale-150"' +
        ' style="--i:' + c.i + ";background:" + bg + ";outline:none;outline-offset:1px" + '"></button>';
    }).join("");

    return panelInner({
      title: "Consistency map",
      sub: "Last 20 weeks · click a day to focus on it",
      right: legend,
      children: '<div class="vd-scroll overflow-x-auto pb-1">' +
          '<div data-heat-grid class="grid w-max gap-[4px]" style="grid-template-rows:repeat(7,16px);grid-auto-flow:column">' + cells + "</div>" +
        "</div>" +
        '<p id="vd-heat-cap" class="mt-3 h-4 text-xs text-slate-400">' + heatCapText(D) + "</p>"
    });
  }

  function bloomInner(D) {
    var bars = D.langCounts.map(function (l, i) {
      var a = (i / D.langCounts.length) * 360;
      var h = (l.n / D.langMax) * R_LEN;
      var dim = (S.hLang && S.hLang !== l.code) || (S.lang && S.lang !== l.code);
      var dash = (S.on ? Math.max(h, 0.1) : 0.1) + " 999";
      var curDash = twOld("bloom-" + l.code, "0.1 999");
      queuePatch('[data-tw="bloom-' + l.code + '"]', "strokeDasharray", dash, "bloom-" + l.code);
      return '<g data-act="lang" data-code="' + l.code + '" transform="rotate(' + a + ')" style="cursor:pointer">' +
        '<line y1="-' + R_IN + '" y2="-' + (R_IN + R_LEN) + '" stroke="transparent" stroke-width="30" />' +
        '<line y1="-' + R_IN + '" y2="-' + (R_IN + R_LEN) + '" stroke="rgba(255,255,255,.05)" stroke-width="16" stroke-linecap="round" />' +
        '<line data-tw="bloom-' + l.code + '" y1="-' + R_IN + '" y2="-' + (R_IN + R_LEN) + '" stroke="' + LC[l.code] + '" stroke-width="16" stroke-linecap="round"' +
          ' stroke-dasharray="' + curDash + '"' +
          ' style="transition:stroke-dasharray 1.1s ' + EASE + ', opacity .3s;opacity:' + (dim ? 0.25 : 1) +
          ";filter:" + ((!dim && l.n) ? "drop-shadow(0 0 5px " + rgba(LC[l.code], 0.55) + ")" : "none") + '" />' +
        '<text data-bloom-txt="' + l.code + '" y="-' + (R_IN + R_LEN + 12) + '" text-anchor="middle" font-size="10" fill="' + LC[l.code] + '" opacity="' + (dim ? 0.3 : 0.9) + '"' +
          ' transform="rotate(' + -a + " 0 " + -(R_IN + R_LEN + 12) + ')">' + NATIVE[l.code] + "</text>" +
      "</g>";
    }).join("");

    var c = S.hLang != null ? S.hLang : S.lang;
    var row = c ? D.langCounts.filter(function (l) { return l.code === c; })[0] : null;
    var bigTxt = row ? row.n : (D.langSum === 1 && !D.langCounts.some(function (l) { return l.n; }) ? 0 : D.langSum);
    var subTxt = row ? NAMES[row.code] + " · " + Math.round((row.n / D.langSum) * 100) + "%" : "activities";
    var center = '<g text-anchor="middle" style="pointer-events:none">' +
      '<text data-bloom-big y="' + (row ? -2 : 4) + '" font-size="22" font-weight="300" fill="#f1f1ef">' + bigTxt + "</text>" +
      '<text data-bloom-sub y="14" font-size="8.5" fill="' + (row ? LC[row.code] : "#8b8b92") + '">' + subTxt + "</text>" +
    "</g>";

    return panelInner({
      title: "Language bloom",
      sub: "Hover to inspect · click to filter",
      children: '<svg data-bloom viewBox="-150 -150 300 300" class="mx-auto w-full max-w-[300px]">' +
          '<circle r="' + (R_IN - 10) + '" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.08)" />' +
          bars + center +
        "</svg>"
    });
  }

  function levelInner(D) {
    var title = TITLES[Math.min(TITLES.length - 1, D.lvl - 1)];
    return panelInner({
      title: "Level",
      sub: D.xp.toLocaleString() + " XP total",
      children: '<div class="flex items-center gap-5">' +
        ringHTML("lvl", 112, 10, D.lvlPct, "#8ab4ff",
          '<div><p class="text-3xl font-light leading-none">' + numHTML("lvl", D.lvl) + "</p>" +
          '<p class="mt-1 text-[10px] uppercase tracking-widest text-slate-500">level</p></div>') +
        '<div class="min-w-0">' +
          '<p class="text-lg font-light">' + title + "</p>" +
          '<p class="mt-1 text-xs text-slate-500">' + Math.max(0, D.lvlEnd - D.xp) + " XP to level " + (D.lvl + 1) + "</p>" +
        "</div>" +
      "</div>"
    });
  }

  function streakInner(D) {
    return panelInner({
      title: "Streak",
      sub: "Days in a row",
      children: '<div class="flex items-center gap-5">' +
        '<div class="text-5xl"><span class="' + (D.streak > 0 ? "vd-flame" : "opacity-30") + '">🔥</span></div>' +
        "<div>" +
          '<p class="text-4xl font-light leading-none">' + numHTML("streak", D.streak) +
            '<span class="ml-1 text-base text-slate-500">days</span></p>' +
          '<p class="mt-2 text-xs text-slate-500">Best streak: ' + D.best + " " + (D.best === 1 ? "day" : "days") + "</p>" +
        "</div>" +
      "</div>"
    });
  }

  function accInner(D) {
    var msg = D.avg >= 80 ? "Mastery zone — brilliant work."
      : D.avg >= 50 ? "Solid progress. Review a lesson to climb higher."
      : D.quizzes.length ? "Keep practising — it gets easier."
      : "Take a quiz to see your score.";
    var color = D.avg >= 80 ? "#4ade80" : D.avg >= 50 ? "#fbbf24" : "#f87171";
    return panelInner({
      title: "Quiz accuracy",
      sub: D.quizzes.length ? D.quizzes.length + " quizzes in view" : "No quizzes in view",
      children: '<div class="flex items-center gap-5">' +
        ringHTML("avg", 112, 10, D.avg / 100, color,
          '<p class="text-2xl font-light">' + numHTML("avg", D.avg, "%") + "</p>") +
        '<p class="text-xs leading-relaxed text-slate-500">' + msg + "</p>" +
      "</div>"
    });
  }

  function curveInner(D) {
    if (D.qPts.length === 0) {
      return panelInner({
        title: "Mastery curve",
        sub: "Scrub across your quizzes",
        children: '<p class="grid h-52 place-items-center text-sm text-slate-500">Take a quiz to see your curve here.</p>'
      });
    }
    var hq = S.hQ !== null ? D.qPts[S.hQ] : D.qPts[D.qPts.length - 1];
    var capColor = hq.p >= 80 ? "#4ade80" : hq.p >= 50 ? "#fbbf24" : "#f87171";
    var cap = '<span class="font-semibold" style="color:' + capColor + '">' + hq.p + "%</span> · " +
      esc(hq.e.topic || "Quiz") + " · " +
      esc(NAMES[hq.e.language] != null ? NAMES[hq.e.language] : hq.e.language) + " · " + esc(ago(hq.e.ts));

    var grid = [0, 50, 100].map(function (v) {
      var y = 16 + (1 - v / 100) * 178;
      return '<g><line x1="34" x2="586" y1="' + y + '" y2="' + y + '" stroke="rgba(255,255,255,.07)" />' +
        '<text x="26" y="' + (y + 3) + '" text-anchor="end" font-size="9" fill="#6b6b73">' + v + "</text></g>";
    }).join("");

    var areaOp = S.on ? 1 : 0;
    var curveOff = S.on ? 0 : 1;
    var curArea = twOld("area", 0);
    var curCurve = twOld("curve", 1);
    queuePatch('[data-tw="area"]', "opacity", areaOp, "area");
    queuePatch('[data-tw="curve"]', "strokeDashoffset", curveOff, "curve");

    var dots = D.qPts.map(function (p, i) {
      var big = S.hQ === i || (S.hQ === null && i === D.qPts.length - 1);
      return '<circle data-curve-dot="' + i + '" cx="' + p.x + '" cy="' + p.y + '" r="' + (big ? 6 : 3) + '" fill="#05050a" stroke="#fbbf24" stroke-width="2" style="transition:r .2s" />';
    }).join("");

    var cross = S.hQ !== null
      ? '<line data-curve-cross x1="' + hq.x + '" x2="' + hq.x + '" y1="16" y2="194" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 3" />'
      : "";

    var children = '<p id="vd-curve-cap" class="mb-2 h-5 text-xs text-slate-400">' + cap + "</p>" +
      '<svg data-curve viewBox="0 0 600 220" class="w-full">' +
        "<defs>" +
          '<linearGradient id="qa" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#fbbf24" stop-opacity=".35" /><stop offset="100%" stop-color="#fbbf24" stop-opacity="0" />' +
          "</linearGradient>" +
        "</defs>" +
        grid +
        '<line x1="34" x2="586" y1="' + (16 + 0.2 * 178) + '" y2="' + (16 + 0.2 * 178) + '" stroke="#4ade80" stroke-opacity=".5" stroke-dasharray="4 4" />' +
        '<text x="586" y="' + (16 + 0.2 * 178 - 4) + '" text-anchor="end" font-size="9" fill="#4ade80" opacity=".7">mastery 80%</text>' +
        (D.qArea ? '<path data-tw="area" d="' + D.qArea + '" fill="url(#qa)" style="opacity:' + curArea + ';transition:opacity 1.2s .5s" />' : "") +
        '<path data-tw="curve" d="' + D.qPath + '" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round" pathLength="1"' +
          ' stroke-dasharray="1" stroke-dashoffset="' + curCurve + '"' +
          ' style="transition:stroke-dashoffset 1.6s ' + EASE + ';filter:drop-shadow(0 0 6px rgba(251,191,36,.5))" />' +
        dots + cross +
      "</svg>";

    return panelInner({ title: "Mastery curve", sub: "Scrub across your quizzes", children: children });
  }

  function clockInner(D) {
    var peak = maxOf(D.hours);
    var centerVal = S.hHour !== null ? D.hours[S.hHour]
      : peak > 0 ? hourLabel(D.hours.indexOf(peak)) : "—";
    var subVal = S.hHour !== null ? hourLabel(S.hHour) : "peak hour";

    var bars = D.hours.map(function (n, h) {
      var len = (n / D.hourMax) * 54;
      var a = (h / 24) * 360;
      var hot = S.hHour === h;
      return '<g data-hour="' + h + '" transform="rotate(' + a + ')">' +
        '<line y1="-40" y2="-96" stroke="transparent" stroke-width="10" />' +
        '<line data-clock-bar="' + h + '" y1="-40" y2="' + -(40 + Math.max(len, 1.5)) + '" stroke-linecap="round" stroke-width="6"' +
          ' stroke="' + (hot ? "#fff" : D.accent) + '"' +
          ' stroke-opacity="' + (n ? 0.35 + 0.65 * (n / D.hourMax) : 0.12) + '"' +
          ' style="transition:all .9s ' + EASE + '" />' +
      "</g>";
    }).join("");

    var labels = [0, 6, 12, 18].map(function (h) {
      var a = ((h / 24) * 360 - 90) * (Math.PI / 180);
      return '<text x="' + Math.cos(a) * 104 + '" y="' + (Math.sin(a) * 104 + 3) + '" text-anchor="middle" font-size="8" fill="#6b6b73">' + hourLabel(h) + "</text>";
    }).join("");

    return panelInner({
      title: "Learning clock",
      sub: "When you learn · hover a bar",
      children: '<svg data-clock viewBox="-110 -110 220 220" class="mx-auto w-full max-w-[260px]">' +
        '<circle r="34" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.08)" />' +
        bars + labels +
        '<g text-anchor="middle" style="pointer-events:none">' +
          '<text data-clock-center y="2" font-size="15" font-weight="300" fill="#f1f1ef">' + centerVal + "</text>" +
          '<text data-clock-sub y="14" font-size="7.5" fill="#8b8b92">' + subVal + "</text>" +
        "</g>" +
      "</svg>"
    });
  }

  function insightsInner(D) {
    return panelInner({
      title: "Insights",
      sub: "Spotted in your data",
      children: '<ul class="space-y-2.5">' +
        D.insights.map(function (x, i) {
          return '<li class="vd-up flex gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3 text-sm leading-snug text-slate-300" style="--d:' + (0.6 + i * 0.1) + 's">' +
            '<span class="text-lg">' + x.icon + "</span><span>" + esc(x.text) + "</span></li>";
        }).join("") +
      "</ul>"
    });
  }

  function badgesInner(D) {
    var unlocked = D.badges.filter(function (b) { return b.ok; }).length;
    return panelInner({
      title: "Achievements",
      sub: unlocked + " of " + D.badges.length + " unlocked",
      children: '<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">' +
        D.badges.map(function (b, i) {
          return '<div title="' + esc(b.hint) + '" class="vd-up rounded-2xl border p-3 text-center transition hover:-translate-y-1"' +
            ' style="--d:' + (0.65 + i * 0.04) + "s;border-color:" + (b.ok ? "rgba(251,191,36,.35)" : "rgba(255,255,255,.08)") +
            ";background:" + (b.ok ? "rgba(251,191,36,.07)" : "rgba(255,255,255,.02)") +
            ";box-shadow:" + (b.ok ? "0 0 24px rgba(251,191,36,.12)" : "none") + '">' +
            '<p class="text-2xl ' + (b.ok ? "" : "opacity-25 grayscale") + '">' + b.icon + "</p>" +
            '<p class="mt-1 text-xs font-medium ' + (b.ok ? "text-slate-100" : "text-slate-500") + '">' + b.name + "</p>" +
            '<p class="mt-0.5 text-[10px] leading-tight text-slate-500">' + esc(b.hint) + "</p></div>";
        }).join("") +
      "</div>"
    });
  }

  function feedInner(D) {
    var rows = D.view.slice().reverse().slice(0, S.more ? 40 : 10);
    var body = D.view.length === 0
      ? '<p class="py-8 text-center text-sm text-slate-500">No activity matches these filters. <button data-act="reset" class="text-slate-300 underline">Reset</button></p>'
      : '<ol class="relative space-y-1 border-l border-white/10 pl-5">' +
        rows.map(function (e, i) {
          var t = TYPES[e.type];
          var lc = LC[e.language] || "#888888";
          return '<li class="vd-up group relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 transition hover:bg-white/[0.04]" style="--d:' + Math.min(i, 10) * 0.04 + 's">' +
            '<span class="absolute -left-[26px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full ring-4 ring-[#05050a]" style="background:' + (t ? t.color : "#888") + '"></span>' +
            '<span class="text-sm text-slate-200">' + (t ? t.label.replace(/s$/, "") : esc(e.type)) + "</span>" +
            (e.topic ? '<span class="max-w-[16rem] truncate text-sm text-slate-500">' + esc(e.topic) + "</span>" : "") +
            '<span class="rounded-full px-2 py-0.5 text-[10px] font-medium" style="background:' + rgba(lc, 0.15) + ";color:" + lc + '">' +
              esc(NAMES[e.language] != null ? NAMES[e.language] : e.language) + "</span>" +
            (e.type === "quiz" && e.total
              ? '<span class="rounded-full bg-amber-300/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">' + e.score + "/" + e.total + "</span>"
              : "") +
            '<span class="ml-auto text-xs text-slate-600">' + esc(ago(e.ts)) + "</span>" +
          "</li>";
        }).join("") +
      "</ol>";

    var more = D.view.length > 10
      ? '<button data-act="more" class="mx-auto mt-3 block text-xs text-slate-400 hover:text-white">' + (S.more ? "Show less" : "Show more") + "</button>"
      : "";

    return panelInner({
      title: "Activity feed",
      sub: D.view.length + " " + (D.view.length === 1 ? "event" : "events") + " match your filters",
      children: body + more
    });
  }

  function typesShell() {
    return TYPE_KEYS.map(function (k, i) {
      var t = TYPES[k];
      return '<button data-act="type" data-k="' + k + '" class="vd-up group relative overflow-hidden rounded-2xl border p-4 text-left transition duration-300 hover:-translate-y-1" style="--d:' + (0.38 + i * 0.05) + 's">' +
        '<span class="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-30 blur-2xl transition group-hover:opacity-60" style="background:' + t.color + '"></span>' +
        '<p class="text-lg">' + t.icon + "</p>" +
        '<p class="mt-2 text-3xl font-light"><span data-num="type-' + k + '" data-target="0">0</span></p>' +
        '<p class="text-xs text-slate-500">' + t.label + "</p>" +
        '<div class="mt-3 h-1 overflow-hidden rounded-full bg-white/10">' +
          '<div data-tw="bar-' + k + '" class="h-full rounded-full" style="width:0%;background:' + t.color + ";transition:width 1s " + EASE + '"></div>' +
        "</div>" +
      "</button>";
    }).join("");
  }

  /* ───────────── shell + regions ───────────── */
  function buildShell(empty) {
    var html = '<header id="r-header" class="vd-up mb-6 flex flex-wrap items-end justify-between gap-4"></header>' +
      '<div id="r-banner"></div>';

    if (empty) {
      html += '<div id="r-empty" class="vd-up grid place-items-center rounded-3xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-20 text-center"></div>';
    } else {
      html +=
        '<div id="r-filters"></div>' +
        '<div class="grid gap-4 lg:grid-cols-[1.35fr_1fr]">' +
          '<section id="r-heat" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.05s"></section>' +
          '<section id="r-bloom" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.12s"></section>' +
        "</div>" +
        '<div class="mt-4 grid gap-4 md:grid-cols-3">' +
          '<section id="r-level" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.2s"></section>' +
          '<section id="r-streak" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.26s"></section>' +
          '<section id="r-acc" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.32s"></section>' +
        "</div>" +
        '<div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">' + typesShell() + "</div>" +
        '<div class="mt-4 grid gap-4 lg:grid-cols-[1.35fr_1fr]">' +
          '<section id="r-curve" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.5s"></section>' +
          '<section id="r-clock" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.5s"></section>' +
        "</div>" +
        '<div class="mt-4 grid gap-4 lg:grid-cols-[1fr_1.35fr]">' +
          '<section id="r-insights" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.55s"></section>' +
          '<section id="r-badges" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur" style="--d:0.6s"></section>' +
        "</div>" +
        '<section id="r-feed" class="vd-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur mt-4" style="--d:0.65s"></section>';
    }

    bodyEl.innerHTML = html;
    sigs = {};
    lastEmpty = empty;
  }

  function fillRegion(id, sigKey, sig, html) {
    if (sigs[sigKey] === sig) return;
    sigs[sigKey] = sig;
    var el = byId(id);
    if (el) el.innerHTML = html;
  }

  function fillTypes(D) {
    var btns = bodyEl.querySelectorAll('[data-act="type"]');
    TYPE_KEYS.forEach(function (k, i) {
      var btn = btns[i];
      if (!btn) return;
      var active = S.type === k;
      btn.setAttribute("class", "vd-up group relative overflow-hidden rounded-2xl border p-4 text-left transition duration-300 hover:-translate-y-1 " +
        (active ? "border-white/40 bg-white/[0.08]" : "border-white/10 bg-white/[0.03] hover:border-white/25") +
        " " + (S.type && !active ? "opacity-50" : ""));
      var span = btn.querySelector('[data-num="type-' + k + '"]');
      if (span) span.setAttribute("data-target", D.typeCount(k));
      var w = S.on ? (D.typeCount(k) / D.typeTotal) * 100 : 0;
      queuePatch('[data-tw="bar-' + k + '"]', "width", w + "%", "bar-" + k);
    });
  }

  function updateAurora(D) {
    if (!auroraEl) return;
    auroraEl.style.background =
      "radial-gradient(ellipse 50% 35% at 15% 0%," + rgba(D.accent, 0.16) + ",transparent 70%)," +
      "radial-gradient(ellipse 40% 30% at 90% 20%,rgba(197,138,249,.1),transparent 70%)";
  }

  function render() {
    if (!S.ready) return;
    var D = compute();
    cur = D;
    var empty = D.all.length === 0;

    if (!shellBuilt || empty !== lastEmpty) {
      buildShell(empty);
      shellBuilt = true;
    }

    fillRegion("r-header", "header", [S.range, empty, S.demo, S.confirm].join("|"), headerInner(D, empty));
    fillRegion("r-banner", "banner", S.demo ? "1" : "0", bannerInner());

    if (empty) {
      fillRegion("r-empty", "empty", "1", emptyInner());
    } else {
      fillRegion("r-filters", "filters", [S.lang, S.type, S.day].join("|"), filtersInner(D));
      fillRegion("r-heat", "heat", D.accent + "|" + D.heat.cells.map(function (c) { return c.key + ":" + c.n + ":" + (c.future ? 1 : 0); }).join(","), heatInner(D));
      fillRegion("r-bloom", "bloom", D.langCounts.map(function (l) { return l.n; }).join(",") + "|" + D.langMax + "|" + D.langSum + "|" + S.lang + "|" + S.on, bloomInner(D));
      fillRegion("r-level", "level", D.xp + "|" + D.lvl + "|" + S.on, levelInner(D));
      fillRegion("r-streak", "streak", D.streak + "|" + D.best, streakInner(D));
      fillRegion("r-acc", "acc", D.avg + "|" + D.quizzes.length + "|" + S.on, accInner(D));
      fillTypes(D);
      fillRegion("r-curve", "curve", D.qPts.map(function (p) { return p.x.toFixed(2) + ":" + p.y.toFixed(2); }).join(",") + "|" + S.on, curveInner(D));
      fillRegion("r-clock", "clock", D.hours.join(",") + "|" + D.hourMax + "|" + D.accent, clockInner(D));
      fillRegion("r-insights", "insights", D.insights.map(function (x) { return x.icon + x.text; }).join("|"), insightsInner(D));
      fillRegion("r-badges", "badges", D.badges.map(function (b) { return (b.ok ? 1 : 0) + b.hint; }).join("|"), badgesInner(D));
      fillRegion("r-feed", "feed", D.view.length + "|" + S.more + "|" + D.view.map(function (e) { return e.ts; }).join(","), feedInner(D));
    }

    updateAurora(D);
    flushPatches();
    runNums();
    wireHover();
  }

  /* ───────────── hover patches ───────────── */
  function patchHeat() {
    var el = byId("vd-heat-cap");
    if (!el || !cur) return;
    el.textContent = heatCapText(cur);
  }

  function patchBloom() {
    if (!cur) return;
    var D = cur;
    D.langCounts.forEach(function (l) {
      var dim = (S.hLang && S.hLang !== l.code) || (S.lang && S.lang !== l.code);
      var bar = bodyEl.querySelector('[data-tw="bloom-' + l.code + '"]');
      if (bar) {
        bar.style.opacity = dim ? 0.25 : 1;
        bar.style.filter = (!dim && l.n) ? "drop-shadow(0 0 5px " + rgba(LC[l.code], 0.55) + ")" : "none";
      }
      var txt = bodyEl.querySelector('[data-bloom-txt="' + l.code + '"]');
      if (txt) txt.setAttribute("opacity", dim ? 0.3 : 0.9);
    });
    var c = S.hLang != null ? S.hLang : S.lang;
    var row = c ? D.langCounts.filter(function (l) { return l.code === c; })[0] : null;
    var big = bodyEl.querySelector("[data-bloom-big]");
    var sub = bodyEl.querySelector("[data-bloom-sub]");
    if (big) {
      big.setAttribute("y", row ? -2 : 4);
      big.textContent = row ? row.n : (D.langSum === 1 && !D.langCounts.some(function (l) { return l.n; }) ? 0 : D.langSum);
    }
    if (sub) {
      sub.setAttribute("fill", row ? LC[row.code] : "#8b8b92");
      sub.textContent = row ? NAMES[row.code] + " · " + Math.round((row.n / D.langSum) * 100) + "%" : "activities";
    }
  }

  function patchClock() {
    if (!cur) return;
    var D = cur;
    D.hours.forEach(function (n, h) {
      var bar = bodyEl.querySelector('[data-clock-bar="' + h + '"]');
      if (!bar) return;
      bar.setAttribute("stroke", S.hHour === h ? "#fff" : D.accent);
      bar.setAttribute("stroke-opacity", String(n ? 0.35 + 0.65 * (n / D.hourMax) : 0.12));
    });
    var peak = maxOf(D.hours);
    var big = bodyEl.querySelector("[data-clock-center]");
    var small = bodyEl.querySelector("[data-clock-sub]");
    if (big) {
      big.textContent = S.hHour !== null ? D.hours[S.hHour]
        : peak > 0 ? hourLabel(D.hours.indexOf(peak)) : "—";
    }
    if (small) small.textContent = S.hHour !== null ? hourLabel(S.hHour) : "peak hour";
  }

  function patchCurve() {
    if (!cur) return;
    var D = cur;
    if (!D.qPts.length) return;
    var hq = S.hQ !== null ? D.qPts[S.hQ] : D.qPts[D.qPts.length - 1];
    D.qPts.forEach(function (p, i) {
      var c = bodyEl.querySelector('[data-curve-dot="' + i + '"]');
      if (!c) return;
      var big = S.hQ === i || (S.hQ === null && i === D.qPts.length - 1);
      c.setAttribute("r", big ? 6 : 3);
    });
    var svg = bodyEl.querySelector("[data-curve]");
    var cross = bodyEl.querySelector("[data-curve-cross]");
    if (S.hQ !== null) {
      if (!cross && svg) {
        cross = document.createElementNS("http://www.w3.org/2000/svg", "line");
        cross.setAttribute("data-curve-cross", "");
        cross.setAttribute("y1", "16");
        cross.setAttribute("y2", "194");
        cross.setAttribute("stroke", "rgba(255,255,255,.25)");
        cross.setAttribute("stroke-dasharray", "3 3");
        svg.appendChild(cross);
      }
      if (cross) {
        cross.setAttribute("x1", hq.x);
        cross.setAttribute("x2", hq.x);
      }
    } else if (cross && cross.parentNode) {
      cross.parentNode.removeChild(cross);
    }
    var cap = byId("vd-curve-cap");
    if (cap) {
      var color = hq.p >= 80 ? "#4ade80" : hq.p >= 50 ? "#fbbf24" : "#f87171";
      cap.innerHTML = '<span class="font-semibold" style="color:' + color + '">' + hq.p + "%</span> · " +
        esc(hq.e.topic || "Quiz") + " · " +
        esc(NAMES[hq.e.language] != null ? NAMES[hq.e.language] : hq.e.language) + " · " + esc(ago(hq.e.ts));
    }
  }

  function patchHeatSel() {
    var cells = bodyEl.querySelectorAll("[data-heat]");
    Array.prototype.forEach.call(cells, function (c) {
      c.style.outline = S.day === c.getAttribute("data-heat") ? "2px solid #fff" : "none";
      c.style.outlineOffset = "1px";
    });
  }

  function wireHover() {
    if (!bodyEl) return;

    var heatGrid = bodyEl.querySelector("[data-heat-grid]");
    if (heatGrid && !heatGrid.__wired) {
      heatGrid.__wired = 1;
      heatGrid.addEventListener("mouseleave", function () {
        if (S.hDay) { S.hDay = null; patchHeat(); }
      });
      heatGrid.addEventListener("mouseover", function (ev) {
        var el = ev.target.closest ? ev.target.closest("[data-heat]") : null;
        if (!el || !heatGrid.contains(el)) return;
        var key = el.getAttribute("data-heat");
        var n = Number(el.getAttribute("data-n"));
        if (!S.hDay || S.hDay.key !== key || S.hDay.n !== n) {
          S.hDay = { key: key, n: n };
          patchHeat();
        }
      });
    }
    patchHeatSel();

    var bloom = bodyEl.querySelector("[data-bloom]");
    if (bloom && !bloom.__wired) {
      bloom.__wired = 1;
      bloom.addEventListener("mouseleave", function () {
        if (S.hLang) { S.hLang = null; patchBloom(); }
      });
      bloom.addEventListener("mouseover", function (ev) {
        var g = ev.target.closest ? ev.target.closest("[data-lang]") : null;
        if (!g) return;
        var code = g.getAttribute("data-code");
        if (S.hLang !== code) { S.hLang = code; patchBloom(); }
      });
    }

    var clock = bodyEl.querySelector("[data-clock]");
    if (clock && !clock.__wired) {
      clock.__wired = 1;
      clock.addEventListener("mouseleave", function () {
        if (S.hHour !== null) { S.hHour = null; patchClock(); }
      });
      clock.addEventListener("mouseover", function (ev) {
        var g = ev.target.closest ? ev.target.closest("[data-hour]") : null;
        if (!g) return;
        var h = Number(g.getAttribute("data-h"));
        if (S.hHour !== h) { S.hHour = h; patchClock(); }
      });
    }

    var curve = bodyEl.querySelector("[data-curve]");
    if (curve && cur && !curve.__wired) {
      curve.__wired = 1;
      curve.addEventListener("mouseleave", function () {
        if (S.hQ !== null) { S.hQ = null; patchCurve(); }
      });
      curve.addEventListener("mousemove", function (ev) {
        if (!cur || !cur.qPts.length) return;
        var r = curve.getBoundingClientRect();
        var x = ((ev.clientX - r.left) / r.width) * 600;
        var bi = 0, bd = 1e9;
        cur.qPts.forEach(function (p, i) {
          var d = Math.abs(p.x - x);
          if (d < bd) { bd = d; bi = i; }
        });
        if (S.hQ !== bi) { S.hQ = bi; patchCurve(); }
      });
    }
  }

  /* ───────────── actions ───────────── */
  function resetAll() {
    S.lang = null;
    S.type = null;
    S.day = null;
  }

  function exportJson() {
    if (!cur) return;
    var url = URL.createObjectURL(new Blob([JSON.stringify(cur.all, null, 2)], { type: "application/json" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = "learning-activity.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function clearData() {
    if (!S.confirm) {
      S.confirm = true;
      setTimeout(function () { S.confirm = false; render(); }, 3000);
      render();
      return;
    }
    try { localStorage.removeItem("vedu_events"); } catch (e) {}
    S.events = [];
    S.confirm = false;
    resetAll();
    render();
  }

  function onClick(ev) {
    var el = ev.target.closest ? ev.target.closest("[data-act]") : null;
    if (!el || !bodyEl.contains(el)) return;
    var act = el.getAttribute("data-act");

    if (act === "range") {
      S.range = el.getAttribute("data-r");
      render();
    } else if (act === "export") {
      exportJson();
    } else if (act === "clear") {
      clearData();
    } else if (act === "demo") {
      S.demo = true;
      render();
    } else if (act === "exit-demo") {
      S.demo = false;
      resetAll();
      render();
    } else if (act === "clear-filter") {
      var k = el.getAttribute("data-k");
      if (k === "lang") S.lang = null;
      else if (k === "type") S.type = null;
      else S.day = null;
      render();
    } else if (act === "reset") {
      resetAll();
      render();
    } else if (act === "type") {
      var tk = el.getAttribute("data-k");
      S.type = S.type === tk ? null : tk;
      render();
    } else if (act === "lang") {
      var code = el.getAttribute("data-code");
      S.lang = S.lang === code ? null : code;
      render();
    } else if (act === "day") {
      var key = el.getAttribute("data-key");
      S.day = S.day === key ? null : key;
      render();
    } else if (act === "more") {
      S.more = !S.more;
      render();
    }
  }

  /* ───────────── boot ───────────── */
  function init() {
    root = document.getElementById("vd-root");
    if (!root) return;

    root.innerHTML = '<div class="grid min-h-[60vh] place-items-center bg-[#05050a] text-slate-500">Loading…</div>';

    window.requestAnimationFrame(function () {
      S.now = Date.now();
      S.events = window.VEdu.getEvents();
      S.ready = true;

      root.innerHTML =
        '<div class="vd relative min-h-screen overflow-x-clip bg-[#05050a] text-slate-100">' +
          '<div class="vd-aurora"></div>' +
          '<div class="relative mx-auto max-w-6xl px-4 py-10" id="vd-body"></div>' +
        "</div>";
      bodyEl = root.querySelector("#vd-body");
      auroraEl = root.querySelector(".vd-aurora");
      bodyEl.addEventListener("click", onClick);

      render();

      window.requestAnimationFrame(function () {
        S.on = true;
        render();
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
