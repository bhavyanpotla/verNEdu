/**
 * VEdu home page — vanilla port of app/page.tsx.
 *
 * React state became plain variables in this closure; each state setter became a
 * call to the matching render function, which updates only the DOM that the
 * original re-render changed.
 */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Data (verbatim from app/page.tsx)
   * ------------------------------------------------------------------ */
  var languages = [
    { native: "English",   code: "EN", name: "English",  word: "Learn" },
    { native: "हिन्दी",    code: "HI", name: "Hindi",    word: "सीखो" },
    { native: "বাংলা",     code: "BN", name: "Bengali",  word: "শেখো" },
    { native: "मराठी",    code: "MR", name: "Marathi",  word: "शिका" },
    { native: "తెలుగు",   code: "TE", name: "Telugu",   word: "నేర్చుకో" },
    { native: "தமிழ்",    code: "TA", name: "Tamil",    word: "கற்க" },
    { native: "ગુજરાતી",  code: "GU", name: "Gujarati", word: "શીખો" },
    { native: "ಕನ್ನಡ",    code: "KN", name: "Kannada",  word: "ಕಲಿಯಿರಿ" }
  ];

  var INTERVAL = 2000;
  var n8 = languages.length;

  var lessonText = [
    "Plants turn sunlight into energy.",
    "पौधे सूरज की रोशनी को ऊर्जा में बदलते हैं।",
    "গাছপালা সূর্যের আলোকে শক্তিতে রূপান্তরিত করে।",
    "झाडे सूर्यप्रकाशाचे ऊर्जेत रूपांतर करतात.",
    "మొక్కలు సూర్యకాంతిని శక్తిగా మారుస్తాయి.",
    "தாவரங்கள் சூரிய ஒளியை ஆற்றலாக மாற்றுகின்றன.",
    "છોડ સૂર્યપ્રકાશને ઊર્જામાં ફેરવે છે.",
    "ಸಸ್ಯಗಳು ಸೂರ್ಯನ ಬೆಳಕನ್ನು ಶಕ್ತಿಯಾಗಿ ಪರಿವರ್ತಿಸುತ್ತವೆ."
  ];

  var esc = function (v) { return window.VEdu.esc(v); };
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function graphemes(s) {
    var I = Intl;
    if (I.Segmenter) {
      var seg = new I.Segmenter(undefined, { granularity: "grapheme" });
      return Array.from(seg.segment(s), function (x) { return x.segment; });
    }
    return Array.from(s);
  }

  /* ------------------------------------------------------------------ *
   * Home — hero reel + tuner
   * ------------------------------------------------------------------ */
  var mainEl;
  var i = 0;                 // state: active language index
  var ready = false;         // state: entrance transition unlocked
  var paused = false;        // state: autoplay paused after a pick
  var resumeTimer;           // timer handle: autoplay resume
  var autoplayTimer = null;
  var reelEls = [];
  var tunerScaleEl, ticksEl, needleEl, labelsEl;
  var tickEls = [], labelEls = [];
  var hover = null;          // tuner hover focus (null = use value)
  var LAST = n8 - 1;
  var STEPS = 8;

  function renderReel() {
    for (var k = 0; k < reelEls.length; k++) {
      var off = (k - i + n8) % n8;
      var cls = off === 0 ? "on" : off === n8 - 1 ? "up" : "";
      if (cls) reelEls[k].setAttribute("class", cls);
      else reelEls[k].removeAttribute("class");
    }
  }

  function renderTuner() {
    var focus = hover === null ? i : hover;
    for (var t = 0; t < tickEls.length; t++) {
      var d = t / STEPS - focus;
      var w = Math.exp(-(d * d) / 0.45);
      var major = t % STEPS === 0;
      tickEls[t].style.height = ((major ? 14 : 8) + 30 * w) + "px";
      tickEls[t].style.opacity = 0.22 + 0.78 * w;
    }
    needleEl.style.left = (i / LAST) * 100 + "%";
    for (var k = 0; k < labelEls.length; k++) {
      labelEls[k].setAttribute("aria-pressed", k === i ? "true" : "false");
    }
  }

  function buildHero() {
    /* .ve-reel — the eight word spans are in the markup, in languages order */
    var reel = mainEl.querySelector(".ve-reel");
    reelEls = Array.prototype.slice.call(reel.children);

    /* Tuner ticks + labels */
    tunerScaleEl = mainEl.querySelector(".ve-scale");
    ticksEl = tunerScaleEl.querySelector(".ve-ticks");
    needleEl = tunerScaleEl.querySelector(".ve-needle");
    labelsEl = tunerScaleEl.querySelector(".ve-tlabels");

    var thtml = "";
    for (var t = 0; t <= LAST * STEPS; t++) thtml += "<i></i>";
    ticksEl.innerHTML = thtml;
    tickEls = Array.prototype.slice.call(ticksEl.children);

    var lhtml = "";
    for (var j = 0; j < languages.length; j++) {
      var l = languages[j];
      lhtml +=
        '<button lang="' + l.code.toLowerCase() + '" class="ve-tl" style="left:' + (j / LAST) * 100 + '%"' +
        ' aria-pressed="' + (j === i) + '" aria-label="' + esc(l.name) + '">' +
        '<span class="ve-tl-n">' + esc(l.native) + "</span>" +
        '<span class="ve-tl-c">' + esc(l.code) + "</span></button>";
    }
    labelsEl.innerHTML = lhtml;
    labelEls = Array.prototype.slice.call(labelsEl.children);
  }

  function at(e) {
    var r = tunerScaleEl.getBoundingClientRect();
    return Math.min(LAST, Math.max(0, ((e.clientX - r.left) / r.width) * LAST));
  }

  function pickHome(k) {
    i = k;
    renderReel();
    renderTuner();
    paused = true;
    syncAutoplay();
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(function () {
      paused = false;
      syncAutoplay();
    }, 8000);
  }

  function syncAutoplay() {
    if (autoplayTimer) { clearInterval(autoplayTimer); autoplayTimer = null; }
    if (!ready || paused) return;
    if (reducedMotion.matches) return;
    autoplayTimer = setInterval(function () {
      i = (i + 1) % n8;
      renderReel();
      renderTuner();
    }, INTERVAL);
  }

  /* ------------------------------------------------------------------ *
   * Home — feature rail
   * ------------------------------------------------------------------ */
  var railEl, thumbEl, prevEl, nextEl;
  var drag = { down: false, x: 0, left: 0, moved: false };

  function buildRail() {
    railEl = mainEl.querySelector(".ve-rail");
    thumbEl = mainEl.querySelector(".ve-track span");
    prevEl = mainEl.querySelectorAll(".ve-ctl")[0];
    nextEl = mainEl.querySelectorAll(".ve-ctl")[1];
  }

  function updateRail() {
    var max = railEl.scrollWidth - railEl.clientWidth;
    var ratio = railEl.clientWidth / railEl.scrollWidth;
    var pos = max > 0 ? railEl.scrollLeft / max : 0;
    if (thumbEl) {
      thumbEl.style.width = (ratio * 100) + "%";
      thumbEl.style.left = (pos * (1 - ratio) * 100) + "%";
    }
    if (prevEl) prevEl.disabled = railEl.scrollLeft < 4;
    if (nextEl) nextEl.disabled = railEl.scrollLeft > max - 4;
  }

  function step(dir) {
    var card = railEl ? railEl.querySelector(".ve-card") : null;
    if (railEl && card) railEl.scrollBy({ left: dir * (card.offsetWidth + 16), behavior: "smooth" });
  }

  function dragStart(e) {
    if (e.pointerType !== "mouse") return;
    drag = { down: true, x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  }
  function dragMove(e) {
    if (!drag.down) return;
    var dx = e.clientX - drag.x;
    if (Math.abs(dx) > 5 && !drag.moved) {
      drag.moved = true;
      e.currentTarget.classList.add("drag");
    }
    if (drag.moved) e.currentTarget.scrollLeft = drag.left - dx;
  }
  function dragEnd(e) {
    drag.down = false;
    e.currentTarget.classList.remove("drag");
  }
  function dragClick(e) {
    if (drag.moved) {
      e.preventDefault();
      e.stopPropagation();
      drag.moved = false;
    }
  }

  /* ------------------------------------------------------------------ *
   * Shared pointer effects
   * ------------------------------------------------------------------ */
  function spot(e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-spot]") : null;
    if (!t) return;
    var r = t.getBoundingClientRect();
    t.style.setProperty("--mx", (e.clientX - r.left) + "px");
    t.style.setProperty("--my", (e.clientY - r.top) + "px");
  }

  var magEl;

  function pull(e) {
    if (!magEl) return;
    var r = e.currentTarget.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2);
    var dy = e.clientY - (r.top + r.height / 2);
    magEl.style.transform = "translate(" + dx * 0.3 + "px, " + dy * 0.4 + "px)";
    var inner = magEl.firstElementChild;
    if (inner) inner.style.transform = "translate(" + dx * 0.07 + "px, " + dy * 0.1 + "px)";
  }

  function release() {
    if (!magEl) return;
    magEl.style.transform = "";
    var inner = magEl.firstElementChild;
    if (inner) inner.style.transform = "";
  }

  /* ------------------------------------------------------------------ *
   * Lesson demo
   * ------------------------------------------------------------------ */
  var lessonEl, dialEl, dcEl, dcBEl, orbEl, ltextEl, lorigEl, meterEl, capEl, gotEl, burstEl;
  var nodeEls = [];
  var lv = 0;                 // state: lesson language index
  var lText = lessonText[0];  // state: text currently on screen
  var done = [];              // state: languages understood
  var rot = 0;                // state: orb rotation in degrees
  var lInView = false;        // state: lesson section in view
  var lPaused = false;        // state: lesson autoplay paused
  var lvRef = 0;              // latest lesson index (for the interval)
  var lResume;                // timer handle: lesson resume
  var lessonTimer = null;
  var scrambleTimer = null;
  var dcLv = 0;               // last lv the dial centre was rendered for

  function buildLesson() {
    lessonEl = mainEl.querySelector(".ve-lesson");
    dialEl = lessonEl.querySelector(".ve-dial");
    dcEl = lessonEl.querySelector(".ve-dc");
    dcBEl = dcEl.querySelector("b");
    orbEl = lessonEl.querySelector(".ve-orb");
    ltextEl = lessonEl.querySelector(".ve-ltext");
    lorigEl = lessonEl.querySelector(".ve-lorig");
    meterEl = lessonEl.querySelector(".ve-meter");
    capEl = lessonEl.querySelector(".ve-cap");
    gotEl = lessonEl.querySelector(".ve-got");
    burstEl = lessonEl.querySelector(".ve-burst");

    var html = "";
    for (var k = 0; k < languages.length; k++) {
      var l = languages[k];
      var a = ((-90 + k * 45) * Math.PI) / 180;
      html +=
        '<button lang="' + l.code.toLowerCase() + '" class="ve-node" style="left:' +
        (50 + 41 * Math.cos(a)) + "%;top:" + (50 + 41 * Math.sin(a)) + '%"' +
        ' aria-pressed="' + (k === lv) + '">' + esc(l.native) + "</button>";
    }
    dcEl.insertAdjacentHTML("afterend", html);
    nodeEls = Array.prototype.slice.call(dialEl.querySelectorAll(".ve-node"));

    var mhtml = "";
    for (var j = 0; j < languages.length; j++) mhtml += "<i></i>";
    meterEl.innerHTML = mhtml;
  }

  function renderLesson() {
    var code = languages[lv].code.toLowerCase();

    if (dcLv !== lv) {
      dcLv = lv;
      /* key={lv} in the original remounted this node so ve-swap replays */
      var b = document.createElement("b");
      b.setAttribute("lang", code);
      b.textContent = languages[lv].native;
      if (dcBEl && dcBEl.parentNode) dcBEl.parentNode.replaceChild(b, dcBEl);
      dcBEl = b;
      dcEl.querySelector("span").textContent = languages[lv].name;
    }

    orbEl.style.transform = "rotate(" + rot + "deg)";

    for (var k = 0; k < nodeEls.length; k++) {
      nodeEls[k].setAttribute("aria-pressed", k === lv ? "true" : "false");
      nodeEls[k].setAttribute("class", "ve-node" + (done.indexOf(k) !== -1 ? " done" : ""));
    }

    ltextEl.setAttribute("lang", code);
    ltextEl.textContent = lText;
    lorigEl.textContent = lv === 0 ? "Original lesson in English" : lessonText[0];

    var m = meterEl.children;
    for (var j = 0; j < m.length; j++) m[j].setAttribute("class", done.indexOf(j) !== -1 ? "on" : "");

    capEl.textContent = done.length === n8 ? "All eight languages. Well done." : done.length + " of 8 languages understood";
  }

  function renderText() {
    ltextEl.textContent = lText;
  }

  function select(k) {
    var changed = k !== lv;
    lvRef = k;
    lv = k;
    var cur = ((rot % 360) + 360) % 360;
    var d = k * 45 - cur;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    rot = rot + d;
    renderLesson();
    if (changed) scramble();
  }

  function pickLesson(k) {
    select(k);
    lPaused = true;
    syncLessonAutoplay();
    clearTimeout(lResume);
    lResume = setTimeout(function () {
      lPaused = false;
      syncLessonAutoplay();
    }, 6000);
  }

  function scramble() {
    var target = lessonText[lv];
    clearInterval(scrambleTimer);
    scrambleTimer = null;
    if (reducedMotion.matches) {
      lText = target;
      renderText();
      return;
    }
    var g = graphemes(target);
    var pool = g.filter(function (c) { return c.trim(); });
    var total = 22;
    var f = 0;
    scrambleTimer = setInterval(function () {
      f++;
      if (f >= total) {
        clearInterval(scrambleTimer);
        scrambleTimer = null;
        lText = target;
        renderText();
        return;
      }
      var reveal = Math.floor((f / total) * g.length);
      lText = g
        .map(function (c, k) {
          return k < reveal || !c.trim() ? c : pool[Math.floor(Math.random() * pool.length)];
        })
        .join("");
      renderText();
    }, 32);
  }

  function syncLessonAutoplay() {
    if (lessonTimer) { clearInterval(lessonTimer); lessonTimer = null; }
    if (!lInView || lPaused) return;
    if (reducedMotion.matches) return;
    lessonTimer = setInterval(function () {
      select((lvRef + 1) % languages.length);
    }, INTERVAL);
  }

  function celebrate() {
    var id = Date.now();
    var made = [];
    for (var k = 0; k < 12; k++) {
      var a = (k / 12) * Math.PI * 2;
      var d = 46 + (k % 3) * 14;
      var it = document.createElement("i");
      it.style.setProperty("--x", (Math.cos(a) * d) + "px");
      it.style.setProperty("--y", (Math.sin(a) * d) + "px");
      burstEl.appendChild(it);
      made.push(it);
    }
    setTimeout(function () {
      for (var n = 0; n < made.length; n++) {
        if (made[n].parentNode) made[n].parentNode.removeChild(made[n]);
      }
    }, 1000);
    if (done.indexOf(lv) === -1) {
      done = done.concat([lv]);
      renderLesson();
    }
    return id;
  }

  /* ------------------------------------------------------------------ *
   * Init
   * ------------------------------------------------------------------ */
  function init() {
    mainEl = document.querySelector("main.ve");
    if (!mainEl) return;

    buildHero();
    buildRail();
    buildLesson();

    magEl = mainEl.querySelector(".ve-mag .ve-btn");
    if (!magEl) magEl = mainEl.querySelector(".ve-mag");

    /* first paint */
    renderReel();
    renderTuner();
    renderLesson();

    /* Tuner interactions */
    tunerScaleEl.addEventListener("pointermove", function (e) {
      hover = at(e);
      renderTuner();
    });
    tunerScaleEl.addEventListener("pointerleave", function () {
      hover = null;
      renderTuner();
    });
    tunerScaleEl.addEventListener("click", function (e) {
      pickHome(Math.round(at(e)));
    });
    for (var k = 0; k < labelEls.length; k++) {
      (function (idx) {
        labelEls[idx].addEventListener("click", function (e) {
          e.stopPropagation();
          pickHome(idx);
        });
      })(k);
    }

    /* Rail controls */
    prevEl.addEventListener("click", function () { step(-1); });
    nextEl.addEventListener("click", function () { step(1); });
    railEl.addEventListener("pointerdown", dragStart);
    railEl.addEventListener("pointermove", dragMove);
    railEl.addEventListener("pointerup", dragEnd);
    railEl.addEventListener("pointerleave", dragEnd);
    railEl.addEventListener("click", dragClick, true);

    updateRail();
    railEl.addEventListener("scroll", updateRail, { passive: true });
    window.addEventListener("resize", updateRail);

    /* Spotlight + magnet button */
    mainEl.addEventListener("mousemove", spot);
    var mag = mainEl.querySelector(".ve-mag");
    if (mag) {
      mag.addEventListener("mousemove", pull);
      mag.addEventListener("mouseleave", release);
    }

    /* Dial nodes + celebrate */
    for (var d = 0; d < nodeEls.length; d++) {
      (function (idx) {
        nodeEls[idx].addEventListener("click", function () { pickLesson(idx); });
      })(d);
    }
    gotEl.addEventListener("click", celebrate);

    /* IntersectionObserver gating (threshold 0.25) */
    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (entries) {
        lInView = entries[0].isIntersecting;
        syncLessonAutoplay();
      }, { threshold: 0.25 });
      io.observe(lessonEl);
    } else {
      lInView = true;
      syncLessonAutoplay();
    }

    /* is-ready after 80ms */
    setTimeout(function () {
      ready = true;
      mainEl.classList.add("is-ready");
      syncAutoplay();
    }, 80);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
