/**
 * VEdu — lesson page. Vanilla port of app/lesson/page.tsx.
 * Same state, timers, thresholds, endpoints and payloads as the original.
 */
(function () {
  "use strict";

  /* ───────────── Types & data ───────────── */
  var LANGS = [
    { code: "en", hello: "Hello", native: "English", name: "English" },
    { code: "hi", hello: "नमस्ते", native: "हिन्दी", name: "Hindi" },
    { code: "bn", hello: "নমস্কার", native: "বাংলা", name: "Bengali" },
    { code: "mr", hello: "नमस्कार", native: "मराठी", name: "Marathi" },
    { code: "te", hello: "నమస్కారం", native: "తెలుగు", name: "Telugu" },
    { code: "ta", hello: "வணக்கம்", native: "தமிழ்", name: "Tamil" },
    { code: "gu", hello: "નમસ્તે", native: "ગુજરાતી", name: "Gujarati" },
    { code: "kn", hello: "ನಮಸ್ಕಾರ", native: "ಕನ್ನಡ", name: "Kannada" },
  ];

  function indexOfLang(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return i;
    return 0;
  }

  var SUGGESTIONS = ["Photosynthesis", "Fractions", "Solar System", "Newton's laws", "Water cycle"];
  var STEPS = ["Understanding your topic", "Writing the explanation", "Picking the key points", "Finding a real-world example"];
  var RING = 2 * Math.PI * 9;
  var MAX_TOPIC = 200;

  var CHECK =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3.5 8.5l3 3 6-7" /></svg>';

  var ARROW =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 12h14M13 6l6 6-6 6" /></svg>';

  function esc(v) {
    return window.VEdu.esc(v);
  }

  /* ───────────── Graphemes / decode ───────────── */
  function graphemes(s) {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s), function (x) {
        return x.segment;
      });
    }
    return Array.from(s);
  }

  /** Reveals `target` left-to-right out of scrambled glyphs of the same script. */
  var decodeTimer = null;
  function decodeInto(node, target, frames) {
    if (decodeTimer) {
      clearInterval(decodeTimer);
      decodeTimer = null;
    }
    node.textContent = target;
    if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var g = graphemes(target);
    var pool = g.filter(function (ch) {
      return ch.trim();
    });
    var f = 0;
    decodeTimer = setInterval(function () {
      f++;
      if (f >= frames) {
        clearInterval(decodeTimer);
        decodeTimer = null;
        node.textContent = target;
        return;
      }
      var reveal = Math.floor((f / frames) * g.length);
      var out = "";
      for (var k = 0; k < g.length; k++) {
        var ch = g[k];
        if (k < reveal || !ch.trim()) out += ch;
        else out += pool.length ? pool[Math.floor(Math.random() * pool.length)] : "";
      }
      node.textContent = out;
    }, 30);
  }

  /* ───────────── State ───────────── */
  var state = {
    language: "te",
    grade: 8,
    topic: "",
    question: "",
    qOpen: false,
    result: null,
    loading: false,
    error: "",
  };

  var dom = {};

  function canRun() {
    return !state.loading && !!state.topic.trim();
  }

  /* ───────────── Language deck ───────────── */
  var deck = {
    order: [],
    dx: 0,
    dragging: false,
    fly: null,
    dropKey: 0,
    lock: false,
    g: { id: -1, x: 0, last: 0, lastT: 0, vx: 0, moved: false },
    cards: [],
  };

  function topIndex() {
    return deck.order[0];
  }

  function deckRender() {
    var top = topIndex();
    for (var k = 0; k < deck.cards.length; k++) {
      var el = deck.cards[k];
      var p = deck.order.indexOf(k);
      var isTop = p === 0;

      var cls = "ls-lc ";
      if (isTop && deck.dropKey) cls += deck.dropKey % 2 ? "ls-dropA" : "ls-dropB";
      el.setAttribute("class", cls);

      if (isTop) el.setAttribute("data-top", "true");
      else el.removeAttribute("data-top");

      if (isTop && deck.dragging) el.setAttribute("data-grab", "");
      else el.removeAttribute("data-grab");

      el.setAttribute("aria-hidden", isTop ? "false" : "true");

      var s = el.style;
      if (isTop) {
        if (deck.fly) {
          s.transform = "translateX(" + deck.fly.dir * 130 + "%) rotate(" + deck.fly.dir * 16 + "deg)";
          s.opacity = "0";
          s.transition = "transform " + deck.fly.ms + "ms ease-in, opacity " + deck.fly.ms + "ms";
          s.zIndex = "30";
        } else {
          s.transform =
            "translateX(" + deck.dx + "px) rotate(" + deck.dx * 0.05 + "deg) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg))";
          s.transition = deck.dragging ? "none" : "transform .5s var(--out)";
          s.zIndex = "30";
          s.opacity = "";
        }
      } else {
        s.transform =
          "translateY(" + p * 16 + "px) scale(" + (1 - p * 0.06) + ") rotate(" + (p % 2 ? 2.4 : -2.4) + "deg)";
        s.opacity = p < 4 ? String(1 - p * 0.2) : "0";
        s.transition = "";
        s.zIndex = String(20 - p);
      }

      var hint = el.querySelector(".ls-lc-name i");
      if (hint) hint.textContent = isTop ? "swipe or tap" : "";
    }

    dom.deckSr.textContent = LANGS[top].name;
  }

  /** The card on top is the chosen language. */
  function applyTop() {
    setLanguage(LANGS[topIndex()].code);
  }

  function setOrder(next) {
    var before = deck.order[0];
    deck.order = next;
    deckRender();
    if (deck.order[0] !== before) applyTop();
  }

  function flingTop(dir, ms, then) {
    if (ms === undefined) ms = 300;
    if (deck.lock && !then) return;
    deck.lock = true;
    deck.fly = { dir: dir, ms: ms };
    deckRender();
    setTimeout(function () {
      deck.order = deck.order.slice(1).concat([deck.order[0]]);
      deck.fly = null;
      deck.dx = 0;
      deck.lock = false;
      deckRender();
      applyTop();
      if (then) then();
    }, ms + 10);
  }

  function deckPrev() {
    if (deck.lock) return;
    deck.order = [deck.order[deck.order.length - 1]].concat(deck.order.slice(0, -1));
    deck.dropKey = deck.dropKey + 1;
    deckRender();
    applyTop();
  }

  function deckJump(k) {
    if (deck.lock) return;
    var i = deck.order.indexOf(k);
    deck.order = deck.order.slice(i).concat(deck.order.slice(0, i));
    deck.dropKey = deck.dropKey + 1;
    deckRender();
    applyTop();
  }

  function deckShuffle() {
    if (deck.lock) return;
    var steps = 5 + Math.floor(Math.random() * 5);
    var i = 0;
    var run = function () {
      flingTop(i % 2 ? -1 : 1, 120, function () {
        i = i + 1;
        if (i < steps) run();
      });
    };
    run();
  }

  function onCardPointerDown(k, e) {
    if (deck.order.indexOf(k) !== 0) return;
    if (deck.lock) return;
    deck.g = {
      id: e.pointerId,
      x: e.clientX,
      last: e.clientX,
      lastT: performance.now(),
      vx: 0,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onCardPointerMove(k, e) {
    if (deck.order.indexOf(k) !== 0) return;
    var s = deck.g;
    if (s.id !== e.pointerId) return;
    var now = performance.now();
    s.vx = (e.clientX - s.last) / Math.max(1, now - s.lastT);
    s.last = e.clientX;
    s.lastT = now;
    var d = e.clientX - s.x;
    if (Math.abs(d) > 4) {
      s.moved = true;
      deck.dragging = true;
    }
    deck.dx = d;
    deckRender();
  }

  function onCardPointerUp(k, e) {
    if (deck.order.indexOf(k) !== 0) return;
    var s = deck.g;
    if (s.id !== e.pointerId) return;
    s.id = -1;
    deck.dragging = false;
    var d = e.clientX - s.x;
    if (Math.abs(d) > 80 || Math.abs(s.vx) > 0.7) flingTop(d >= 0 ? 1 : -1);
    else if (!s.moved) flingTop(1);
    else {
      deck.dx = 0;
      deckRender();
    }
  }

  function onCardPointerCancel(k) {
    if (deck.order.indexOf(k) !== 0) return;
    deck.g.id = -1;
    deck.dragging = false;
    deck.dx = 0;
    deckRender();
  }

  function buildDeck() {
    var deckEl = dom.deck;
    deck.cards = [];
    for (var k = 0; k < LANGS.length; k++) {
      (function (k) {
        var l = LANGS[k];
        var card = document.createElement("div");
        card.setAttribute("lang", l.code);
        card.setAttribute("class", "ls-lc ");
        card.innerHTML =
          '<span class="ls-lc-ghost" aria-hidden="true">' + esc(l.hello) + "</span>" +
          '<span class="ls-lc-hello">' + esc(l.hello) + "</span>" +
          '<b class="ls-lc-native">' + esc(l.native) + "</b>" +
          '<span class="ls-lc-name">' + esc(l.name) + "<i></i></span>";

        card.addEventListener("click", function () {
          var p = deck.order.indexOf(k);
          if (p > 0 && p < 4) deckJump(k);
        });
        card.addEventListener("pointerdown", function (e) {
          onCardPointerDown(k, e);
        });
        card.addEventListener("pointermove", function (e) {
          onCardPointerMove(k, e);
        });
        card.addEventListener("pointerup", function (e) {
          onCardPointerUp(k, e);
        });
        card.addEventListener("pointercancel", function () {
          onCardPointerCancel(k);
        });

        deckEl.appendChild(card);
        deck.cards.push(card);
      })(k);
    }

    var start = indexOfLang(state.language);
    var order = [];
    for (var i = 0; i < LANGS.length; i++) order.push((start + i) % LANGS.length);
    deck.order = order;
    deckRender();
  }

  function setLanguage(code) {
    state.language = code;
  }

  /* ───────────── Grade ladder ───────────── */
  var ladder = { hover: null, steps: [], label: null };

  function ladderRender() {
    var shown = ladder.hover === null ? state.grade : ladder.hover;

    for (var i = 0; i < ladder.steps.length; i++) {
      var g = i + 1;
      var btn = ladder.steps[i];
      btn.setAttribute("aria-checked", g === state.grade ? "true" : "false");
      if (g <= state.grade) btn.setAttribute("data-on", "true");
      else btn.removeAttribute("data-on");
      if (ladder.hover !== null && g <= ladder.hover) btn.setAttribute("data-hot", "true");
      else btn.removeAttribute("data-hot");
      btn.disabled = state.loading;
    }

    if (ladder.label.textContent !== String(shown)) {
      var nb = document.createElement("b");
      nb.textContent = String(shown);
      ladder.label.parentNode.replaceChild(nb, ladder.label);
      ladder.label = nb;
    }

    if (state.loading) dom.ladder.setAttribute("data-disabled", "true");
    else dom.ladder.removeAttribute("data-disabled");
  }

  function buildLadder() {
    var host = dom.ladder.querySelector(".ls-steps");
    ladder.label = dom.ladder.querySelector(".ls-gradehead b");
    ladder.steps = [];
    for (var g = 1; g <= 12; g++) {
      (function (g) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "radio");
        btn.setAttribute("aria-checked", g === state.grade ? "true" : "false");
        btn.setAttribute("aria-label", "Grade " + g);
        btn.setAttribute("class", "ls-step");
        btn.style.height = 22 + g * 6.5 + "px";
        btn.style.setProperty("--i", String(g));
        btn.addEventListener("pointerenter", function () {
          ladder.hover = g;
          ladderRender();
        });
        btn.addEventListener("click", function () {
          setGrade(g);
        });
        host.appendChild(btn);
        ladder.steps.push(btn);
      })(g);
    }

    host.addEventListener("pointerleave", function () {
      ladder.hover = null;
      ladderRender();
    });
  }

  function setGrade(g) {
    state.grade = g;
    ladderRender();
  }

  /* ───────────── Composing ───────────── */
  var composing = { el: null, step: 0, timer: null };

  function mountComposing() {
    unmountComposing();
    var el = document.createElement("div");
    el.setAttribute("class", "ls-comp");
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = "<ul></ul>" + '<div class="ls-prog"><span></span></div>';
    var ul = el.querySelector("ul");
    for (var i = 0; i < STEPS.length; i++) {
      var li = document.createElement("li");
      li.setAttribute("class", "ls-cstep");
      li.innerHTML = '<span class="ls-dot"></span>' + esc(STEPS[i]);
      ul.appendChild(li);
    }
    insertBeforeInfo(el);

    composing.el = el;
    composing.step = 0;
    composingRender();
    composing.timer = setInterval(function () {
      composing.step = Math.min(composing.step + 1, STEPS.length - 1);
      composingRender();
    }, 1600);
  }

  function composingRender() {
    if (!composing.el) return;
    var lis = composing.el.querySelectorAll(".ls-cstep");
    for (var i = 0; i < lis.length; i++) {
      var li = lis[i];
      var st = i < composing.step ? "done" : i === composing.step ? "active" : null;
      if (st) li.setAttribute("data-state", st);
      else li.removeAttribute("data-state");

      var dot = li.querySelector(".ls-dot");
      var want = i < composing.step ? CHECK : "";
      if (dot.innerHTML !== want) dot.innerHTML = want;
    }
    composing.el
      .querySelector(".ls-prog span")
      .style.setProperty("--p", ((composing.step + 1) / STEPS.length) * 100 + "%");
  }

  function unmountComposing() {
    if (composing.timer) {
      clearInterval(composing.timer);
      composing.timer = null;
    }
    if (composing.el && composing.el.parentNode) composing.el.parentNode.removeChild(composing.el);
    composing.el = null;
  }

  /* ───────────── Result ───────────── */
  var result = { wrap: null, ticked: [], lesson: null };

  function chapterMarkup(n, title, body) {
    return (
      '<div class="ls-ch">' +
      '<span class="ls-num">' + esc(n) + "</span>" +
      "<div>" +
      "<h3>" + esc(title) + "</h3>" +
      body +
      "</div></div>"
    );
  }

  function mountResult(lesson) {
    unmountResult();
    result.lesson = lesson;
    result.ticked = [];

    var total = lesson.keyPoints.length;
    var L = LANGS[indexOfLang(lesson.language)];

    var body1 = '<p class="ls-body"></p>';

    var body2;
    if (total > 0) {
      var items = "";
      for (var i = 0; i < lesson.keyPoints.length; i++) {
        items +=
          "<li>" +
          '<button type="button" class="ls-point" aria-pressed="false" data-i="' + i + '">' +
          '<span class="ls-box">' + CHECK + "</span>" +
          "<span>" + esc(lesson.keyPoints[i]) + "</span>" +
          "</button></li>";
      }
      body2 =
        '<ul class="ls-points">' + items + "</ul>" +
        '<div class="ls-meter">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="2" />' +
        '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="' +
        RING + '" stroke-dashoffset="' + RING + '" transform="rotate(-90 12 12)" />' +
        "</svg>" +
        "</div>";
    } else {
      body2 = '<p class="ls-body">No additional key points were provided.</p>';
    }

    var body3 = '<div class="ls-example"><p class="ls-body">' + esc(lesson.example) + "</p></div>";

    var wrap = document.createElement("div");
    var card = document.createElement("div");
    card.setAttribute("class", "ls-rcard");
    card.setAttribute("lang", lesson.language);
    card.innerHTML =
      '<p class="ls-kicker">Your lesson</p>' +
      '<h2 class="ls-rtitle">' + esc(lesson.topic) + "</h2>" +
      '<div class="ls-badges">' +
      "<span>Grade " + esc(lesson.grade) + "</span>" +
      "<span>" + esc(L.name) + "</span>" +
      "</div>" +
      chapterMarkup("01", "Understanding the concept", body1) +
      chapterMarkup("02", "Important key points", body2) +
      chapterMarkup("03", "Practical example", body3) +
      '<button type="button" class="ls-again">Create another lesson</button>';

    wrap.appendChild(card);
    insertBeforeInfo(wrap);
    result.wrap = wrap;

    // decode the explanation
    decodeInto(card.querySelectorAll(".ls-ch")[0].querySelector(".ls-body"), lesson.explanation, 30);

    // reveal chapters as they enter the viewport
    var chapters = card.querySelectorAll(".ls-ch");
    for (var c = 0; c < chapters.length; c++) {
      observeChapter(chapters[c]);
    }

    // key points
    var points = card.querySelectorAll(".ls-point");
    for (var j = 0; j < points.length; j++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          togglePoint(Number(btn.getAttribute("data-i")));
        });
      })(points[j]);
    }

    var again = card.querySelector(".ls-again");
    again.addEventListener("click", reset);

    resultRender();
    wrap.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function togglePoint(i) {
    var t = result.ticked;
    if (t.indexOf(i) >= 0) t.splice(t.indexOf(i), 1);
    else t.push(i);
    resultRender();
  }

  function resultRender() {
    if (!result.wrap) return;
    var lesson = result.lesson;
    var total = lesson.keyPoints.length;
    var card = result.wrap.firstChild;

    var points = card.querySelectorAll(".ls-point");
    for (var i = 0; i < points.length; i++) {
      var idx = Number(points[i].getAttribute("data-i"));
      points[i].setAttribute("aria-pressed", result.ticked.indexOf(idx) >= 0 ? "true" : "false");
    }

    var meter = card.querySelector(".ls-meter");
    if (!meter) return;
    var ring = meter.querySelectorAll("circle")[1];
    ring.setAttribute("stroke-dashoffset", String(RING * (1 - result.ticked.length / total)));

    var label = result.ticked.length === total
      ? "All key points covered. Nicely done."
      : result.ticked.length + " of " + total + " understood. Tap each one as you go.";
    var textNode = meter.lastChild;
    if (textNode && textNode.nodeType === 3) textNode.nodeValue = label;
    else meter.appendChild(document.createTextNode(label));
  }

  function unmountResult() {
    if (decodeTimer) {
      clearInterval(decodeTimer);
      decodeTimer = null;
    }
    if (result.wrap && result.wrap.parentNode) result.wrap.parentNode.removeChild(result.wrap);
    result.wrap = null;
    result.lesson = null;
  }

  function observeChapter(el) {
    if (typeof IntersectionObserver === "undefined") {
      el.setAttribute("data-in", "");
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        var e = entries[0];
        if (e.isIntersecting) {
          el.setAttribute("data-in", "");
          io.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    io.observe(el);
  }

  /* ───────────── Error ───────────── */
  var errorEl = null;

  function errorRender() {
    if (state.error) {
      if (!errorEl) {
        errorEl = document.createElement("div");
        errorEl.setAttribute("role", "alert");
        errorEl.setAttribute("class", "ls-err");
        dom.bar.parentNode.insertBefore(errorEl, dom.bar);
      }
      errorEl.textContent = state.error;
    } else if (errorEl) {
      if (errorEl.parentNode) errorEl.parentNode.removeChild(errorEl);
      errorEl = null;
    }
  }

  /* ───────────── Regions ───────────── */
  /** Keeps the conditional regions in the same order the JSX produced them. */
  function insertBeforeInfo(node) {
    if (dom.info.parentNode === dom.wrap) dom.wrap.insertBefore(node, dom.info);
    else dom.wrap.appendChild(node);
  }

  function syncInfo() {
    var want = !state.result && !state.loading;
    var attached = dom.info.parentNode === dom.wrap;
    if (want && !attached) dom.wrap.appendChild(dom.info);
    else if (!want && attached) dom.wrap.removeChild(dom.info);
  }

  /* ───────────── Controls ───────────── */
  var goMode = "idle";

  function controlsRender() {
    dom.topicInput.disabled = state.loading;
    dom.questionInput.disabled = state.loading;
    dom.topicCount.textContent = state.topic.length + "/" + MAX_TOPIC;

    for (var i = 0; i < dom.chips.length; i++) dom.chips[i].disabled = state.loading;

    if (state.qOpen) dom.acc.setAttribute("data-open", "true");
    else dom.acc.removeAttribute("data-open");
    dom.accBtn.setAttribute("aria-expanded", state.qOpen ? "true" : "false");
    dom.questionInput.tabIndex = state.qOpen ? 0 : -1;

    if (state.loading) dom.deckWrap.setAttribute("data-disabled", "true");
    else dom.deckWrap.removeAttribute("data-disabled");

    var run = canRun();
    dom.go.disabled = !run;
    if (state.loading) {
      if (goMode !== "loading") {
        dom.go.innerHTML = '<span class="ls-spin"></span> Creating';
        goMode = "loading";
      }
    } else if (goMode !== "idle") {
      dom.go.innerHTML = "Generate lesson" + ARROW;
      goMode = "idle";
    }

    ladderRender();
    errorRender();
    syncInfo();
  }

  /* ───────────── Generate ───────────── */
  function handleGenerate() {
    if (!state.topic.trim()) {
      state.error = "Please enter a topic to generate your lesson.";
      controlsRender();
      return;
    }
    if (state.topic.trim().length > MAX_TOPIC) {
      state.error = "Topic must be 200 characters or fewer.";
      controlsRender();
      return;
    }

    state.loading = true;
    state.error = "";
    state.result = null;
    unmountResult();
    mountComposing();
    controlsRender();

    var payload = {
      topic: state.topic.trim(),
      grade: state.grade,
      language: state.language,
    };
    if (state.question.trim()) payload.question = state.question.trim();

    fetch("/api/lesson", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(function (response) {
        return response.json().then(function (data) {
          if (!response.ok) throw new Error(data.error || "Unable to generate the lesson.");
          if (
            typeof data.explanation !== "string" ||
            !Array.isArray(data.keyPoints) ||
            typeof data.example !== "string"
          ) {
            throw new Error("The lesson service returned an invalid response.");
          }
          return data;
        });
      })
      .then(function (data) {
        state.result = {
          id: Date.now(),
          topic: state.topic.trim(),
          grade: state.grade,
          language: state.language,
          explanation: data.explanation,
          keyPoints: data.keyPoints,
          example: data.example,
        };
        window.VEdu.trackEvent({
          type: "lesson",
          language: state.language,
          topic: state.topic.trim(),
          ts: Date.now(),
        });
        state.loading = false;
        unmountComposing();
        mountResult(state.result);
        controlsRender();
      })
      .catch(function (err) {
        state.error = err instanceof Error ? err.message : "Something went wrong. Please try again.";
        state.loading = false;
        unmountComposing();
        controlsRender();
      });
  }

  function reset() {
    state.result = null;
    state.topic = "";
    state.question = "";
    state.qOpen = false;
    state.error = "";
    unmountResult();
    dom.topicInput.value = "";
    dom.questionInput.value = "";
    controlsRender();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ───────────── Init ───────────── */
  function init() {
    dom.wrap = document.querySelector(".ls-wrap");
    dom.info = document.querySelector(".ls-info");
    dom.deckWrap = document.querySelector(".ls-deckwrap");
    dom.deck = document.querySelector(".ls-deck");
    dom.deckSr = document.querySelector(".ls-sr");
    dom.ladder = document.querySelector(".ls-ladder");
    dom.topicInput = document.getElementById("topic");
    dom.questionInput = document.getElementById("question");
    dom.topicCount = document.querySelector(".ls-meta span:last-child");
    dom.acc = document.querySelector(".ls-acc");
    dom.accBtn = document.querySelector(".ls-accbtn");
    dom.bar = document.querySelector(".ls-bar");
    dom.go = document.querySelector(".ls-go");
    dom.chips = document.querySelectorAll(".ls-sugchip");

    // deck controls
    var ctl = document.querySelectorAll(".ls-deckctl .ls-ctl");
    ctl[0].addEventListener("click", deckPrev);
    ctl[1].addEventListener("click", function () {
      flingTop(1);
    });
    document.querySelector(".ls-dice").addEventListener("click", deckShuffle);

    // deck pointer tilt
    dom.deck.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = dom.deck.getBoundingClientRect();
      dom.deck.style.setProperty("--ry", ((e.clientX - r.left) / r.width - 0.5) * 14 + "deg");
      dom.deck.style.setProperty("--rx", -((e.clientY - r.top) / r.height - 0.5) * 14 + "deg");
    });
    dom.deck.addEventListener("pointerleave", function () {
      dom.deck.style.setProperty("--rx", "0deg");
      dom.deck.style.setProperty("--ry", "0deg");
    });
    dom.deck.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") flingTop(1);
      if (e.key === "ArrowLeft") deckPrev();
    });

    // card spotlight
    var card = document.querySelector(".ls-card");
    card.addEventListener("mousemove", function (e) {
      var el = e.currentTarget;
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px");
      el.style.setProperty("--my", e.clientY - r.top + "px");
    });

    // topic input
    dom.topicInput.addEventListener("input", function (e) {
      state.topic = e.target.value;
      state.error = "";
      controlsRender();
    });
    dom.topicInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && canRun()) handleGenerate();
    });

    // suggestions
    for (var i = 0; i < dom.chips.length; i++) {
      (function (chip, idx) {
        chip.addEventListener("click", function () {
          state.topic = SUGGESTIONS[idx];
          dom.topicInput.value = SUGGESTIONS[idx];
          state.error = "";
          controlsRender();
        });
      })(dom.chips[i], i);
    }

    // optional question
    dom.accBtn.addEventListener("click", function () {
      state.qOpen = !state.qOpen;
      controlsRender();
    });
    dom.questionInput.addEventListener("input", function (e) {
      state.question = e.target.value;
    });

    dom.go.addEventListener("click", handleGenerate);

    buildDeck();
    buildLadder();
    controlsRender();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
