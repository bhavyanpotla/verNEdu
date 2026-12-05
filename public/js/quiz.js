/**
 * VEdu quiz — plain-JS port of app/quiz/page.tsx (plus the inline
 * QuestionView / ResultView / Constellation sub-components).
 * Markup, class names, aria attributes and animation timing match the original.
 */
(function () {
  "use strict";

  var TOPIC_IDEAS = ["Fractions", "The solar system", "Indian history", "Photosynthesis", "Grammar"];
  var LETTERS = ["A", "B", "C", "D"];
  var RING = 2 * Math.PI * 52;

  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>';
  var RETRY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4.5h4.5" /></svg>';
  var SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>';

  var LANGUAGES = window.VEdu.LANGUAGES;
  function esc(s) { return window.VEdu.esc(s); }
  function reduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /* ───────────── state ───────────── */
  var S = {
    language: "en",
    grade: 5,
    topic: "",
    count: 5,
    questions: [],
    currentQuestion: 0,
    selectedIndex: null,
    score: 0,
    results: [],
    loading: false,
    error: "",
    finished: false
  };

  var wrap = null;
  var lastShape = null;
  var lastQ = -1;

  function isPlaying() { return S.questions.length > 0 && !S.finished; }

  /* ───────────── helpers ───────────── */
  function streakOf(r) {
    var s = 0;
    for (var i = r.length - 1; i >= 0 && r[i]; i--) s++;
    return s;
  }
  function bestStreak(r) {
    var best = 0, cur = 0;
    r.forEach(function (x) { cur = x ? cur + 1 : 0; best = Math.max(best, cur); });
    return best;
  }

  /* constellation geometry (stable) */
  var N = LANGUAGES.length;
  var PTS = LANGUAGES.map(function (_, i) {
    return {
      x: 9 + (i * 82) / Math.max(1, N - 1),
      y: 50 + Math.sin(i * 1.75 + 0.6) * 27
    };
  });
  var LINKS = [];
  (function () {
    for (var i = 0; i < N - 1; i++) LINKS.push([i, i + 1]);
    for (var j = 0; j < N - 2; j += 2) LINKS.push([j, j + 2]);
  })();
  function selIndex() {
    var idx = 0;
    for (var i = 0; i < LANGUAGES.length; i++) if (LANGUAGES[i].code === S.language) idx = i;
    return Math.max(0, idx);
  }

  /* ───────────── typewriter (useTypewriter) ───────────── */
  var typedText = "";
  var typeOn = false, typeTimer = null, typeW = 0, typeI = 0, typeDel = false;

  function writeTyped() {
    var el = wrap ? wrap.querySelector(".qz-type") : null;
    if (el) el.textContent = typedText;
  }
  function typeTick() {
    var word = TOPIC_IDEAS[typeW];
    if (!typeDel) {
      typeI++;
      typedText = word.slice(0, typeI);
      writeTyped();
      if (typeI === word.length) {
        typeDel = true;
        typeTimer = setTimeout(typeTick, 1400);
        return;
      }
    } else {
      typeI--;
      typedText = word.slice(0, typeI);
      writeTyped();
      if (typeI === 0) {
        typeDel = false;
        typeW = (typeW + 1) % TOPIC_IDEAS.length;
      }
    }
    typeTimer = setTimeout(typeTick, typeDel ? 35 : 80);
  }
  function setTypeOn(on) {
    if (on === typeOn) return;
    typeOn = on;
    if (typeTimer) { clearTimeout(typeTimer); typeTimer = null; }
    if (!on) return;
    if (reduced()) { typedText = TOPIC_IDEAS[0]; writeTyped(); return; }
    typeW = 0; typeI = 0; typeDel = false;
    typeTimer = setTimeout(typeTick, 400);
  }

  /* ───────────── markup: config card ───────────── */
  function heroHTML() {
    return '<div class="qz-hero">' +
        '<h1 class="qz-title">Test what you know.</h1>' +
        '<p class="qz-sub">Pick a topic and a language, answer, learn, and watch your streak grow.</p>' +
      "</div>";
  }

  function constellationHTML() {
    var sel = selIndex();
    var lines = LINKS.map(function (pair) {
      var a = pair[0], b = pair[1];
      var hot = a === sel || b === sel;
      return '<line x1="' + PTS[a].x + '" y1="' + PTS[a].y + '" x2="' + PTS[b].x + '" y2="' + PTS[b].y + '"' +
        (hot ? ' data-hot=""' : "") + " />";
    }).join("");

    var stars = LANGUAGES.map(function (l, i) {
      return '<button type="button" role="radio" aria-checked="' + (i === sel) + '" aria-label="' + l.name + '" lang="' + l.code + '"' +
        ' class="qz-star" style="left:' + PTS[i].x + "%;top:" + PTS[i].y + "%;--d:" + ((i * 0.37) % 3) + '">' +
        "<i></i><span>" + l.native + "</span></button>";
    }).join("");

    return '<div class="qz-sky" role="radiogroup" aria-label="Quiz language">' +
        '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + lines + "</svg>" +
        stars +
        '<p class="qz-skycap">Quiz in <b>' + LANGUAGES[sel].name + "</b></p>" +
      "</div>";
  }

  function cardHTML() {
    var grades = "";
    for (var g = 1; g <= 12; g++) {
      grades += '<button type="button" role="radio" aria-checked="' + (g === S.grade) + '" aria-label="Grade ' + g + '"' +
        ' class="qz-badge" style="--r:' + (((g % 3) - 1) * 7) + 'deg">' + g + "</button>";
    }

    return '<section class="qz-card"' + (S.loading ? " data-disabled" : "") + ">" +
      '<div class="qz-body">' +
        '<label for="quiz-topic" class="qz-label">Quiz topic</label>' +
        '<div class="qz-topic">' +
          SEARCH +
          (!S.topic ? '<span class="qz-type" aria-hidden="true">' + esc(typedText) + "</span>" : "") +
          '<input id="quiz-topic" type="text" value="' + esc(S.topic) + '" />' +
        "</div>" +

        '<div class="qz-grid">' +
          "<div>" +
            '<span class="qz-label">Learning language</span>' +
            constellationHTML() +
          "</div>" +
          "<div>" +
            '<span class="qz-label">Grade</span>' +
            '<div class="qz-badges" role="radiogroup" aria-label="Grade">' + grades + "</div>" +

            '<div class="qz-seg" data-v="' + (S.count === 10 ? 1 : 0) + '" role="group" aria-label="Number of questions">' +
              '<span class="qz-thumb"></span>' +
              [5, 10].map(function (num) {
                return '<button type="button" aria-pressed="' + (S.count === num) + '">' + num + " questions</button>";
              }).join("") +
            "</div>" +
          "</div>" +
        "</div>" +
      "</div>" +

      (S.error ? '<div role="alert" class="qz-err">' + esc(S.error) + "</div>" : "") +

      '<div class="qz-bar">' +
        '<span class="qz-hint">Press Enter in the topic bar to start</span>' +
        '<button type="button" class="qz-go"' + (S.loading || !S.topic.trim() ? " disabled" : "") + ">" +
          (S.loading ? '<span class="qz-spin"></span> Generating' : "Start quiz" + ARROW) +
        "</button>" +
      "</div>" +
    "</section>";
  }

  /* ───────────── markup: question view ───────────── */
  function questionHTML() {
    var q = S.questions[S.currentQuestion];
    var n = S.currentQuestion + 1;
    var total = S.questions.length;
    var answered = S.selectedIndex !== null;
    var streak = streakOf(S.results);

    var segs = "";
    for (var i = 0; i < total; i++) {
      var ds = i < S.results.length ? (S.results[i] ? "ok" : "no") : i === n - 1 ? "now" : null;
      segs += "<span" + (ds ? ' data-s="' + ds + '"' : "") + "></span>";
    }

    var opts = q.options.map(function (opt, i) {
      var state = !answered ? null : i === q.answerIndex ? "right" : i === S.selectedIndex ? "wrong" : "dim";
      return '<button type="button" class="qz-opt"' + (state ? ' data-state="' + state + '"' : "") +
        (answered ? " disabled" : "") + ">" +
        "<kbd>" + LETTERS[i] + "</kbd>" +
        "<span>" + esc(opt) + "</span>" +
      "</button>";
    }).join("");

    return '<div class="qz-qcard">' +
      '<div class="qz-segs" aria-hidden="true">' + segs + "</div>" +
      '<div class="qz-qmeta">' +
        "<span>Question " + n + " of " + total + "</span>" +
        (streak >= 2 ? '<em class="qz-streak">' + streak + " in a row</em>" : "") +
      "</div>" +

      '<h2 class="qz-q">' + esc(q.q) + "</h2>" +

      '<div class="qz-opts" role="group" aria-label="Answers">' + opts + "</div>" +

      '<div class="qz-exp"' + (answered ? " data-open" : "") + ">" +
        "<div>" +
          '<p class="qz-expin">' +
            "<b>" + (S.selectedIndex === q.answerIndex ? "Correct. " : "Not quite. ") + "</b>" +
            esc(q.explanation) +
          "</p>" +
        "</div>" +
      "</div>" +

      '<div class="qz-bar">' +
        '<span class="qz-hint">' + (answered ? "Press Enter to continue" : "Tap an answer, or press 1 to 4") + "</span>" +
        '<button type="button" class="qz-go"' + (answered ? "" : " disabled") + ">" +
          (n === total ? "See results" : "Next question") + ARROW +
        "</button>" +
      "</div>" +
    "</div>";
  }

  /* ───────────── markup: result view ───────────── */
  function resultHTML() {
    var total = S.questions.length;
    var pct = total > 0 ? Math.round((S.score / total) * 100) : 0;

    var burst = "";
    if (pct >= 80) {
      for (var k = 0; k < 28; k++) {
        var a = (k / 28) * Math.PI * 2;
        var d = 90 + (k % 4) * 22;
        burst += '<i style="--x:' + (Math.cos(a) * d) + "px;--y:" + (Math.sin(a) * d) + 'px"></i>';
      }
      burst = '<div class="qz-burst" aria-hidden="true">' + burst + "</div>";
    }

    var recap = S.results.map(function (r, i) {
      return "<span" + (r ? ' data-s="ok"' : ' data-s="no"') + ' style="animation-delay:' + i * 60 + 'ms"></span>';
    }).join("");

    return '<div class="qz-qcard qz-result">' +
      burst +
      '<div class="qz-ring">' +
        '<svg viewBox="0 0 120 120" aria-hidden="true">' +
          "<defs>" +
            '<linearGradient id="qzg" x1="0" y1="0" x2="1" y2="1">' +
              '<stop offset="0" stop-color="#8ab4ff" />' +
              '<stop offset="1" stop-color="#c58af9" />' +
            "</linearGradient>" +
          "</defs>" +
          '<circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="6" />' +
          '<circle id="qz-ring-fill" cx="60" cy="60" r="52" fill="none" stroke="url(#qzg)" stroke-width="6" stroke-linecap="round"' +
            ' stroke-dasharray="' + RING + '" stroke-dashoffset="' + RING + '" transform="rotate(-90 60 60)"' +
            ' style="transition:stroke-dashoffset 1.4s cubic-bezier(.16,1,.3,1)" />' +
        "</svg>" +
        "<b><span id=\"qz-shown\">0</span><small>%</small></b>" +
      "</div>" +

      '<h2 class="qz-rtitle">' + (pct >= 80 ? "Excellent work." : pct >= 50 ? "Good effort." : "Keep learning.") + "</h2>" +
      '<p class="qz-rsub">You have completed your quiz on ' + esc(S.topic) + ".</p>" +

      '<div class="qz-recap" aria-hidden="true">' + recap + "</div>" +

      '<div class="qz-stats">' +
        "<div><span>Score</span><b>" + S.score + "/" + total + "</b></div>" +
        "<div><span>Accuracy</span><b>" + pct + "%</b></div>" +
        "<div><span>Best streak</span><b>" + bestStreak(S.results) + "</b></div>" +
      "</div>" +

      '<button type="button" class="qz-go qz-wide" data-act="retry">Try another quiz' + RETRY + "</button>" +
    "</div>";
  }

  /* ───────────── render ───────────── */
  function shape() {
    if (S.questions.length === 0) return "config";
    return S.finished ? "result" : "question";
  }

  function render() {
    var sh = shape();
    var rebuild = sh !== lastShape || (sh === "question" && S.currentQuestion !== lastQ);
    lastShape = sh;
    lastQ = S.currentQuestion;

    if (rebuild) {
      if (sh === "config") {
        wrap.innerHTML = heroHTML() + cardHTML();
        wireConfig();
        setTypeOn(!S.topic && !S.loading);
      } else if (sh === "question") {
        wrap.innerHTML = questionHTML();
        wireQuestion();
      } else {
        wrap.innerHTML = resultHTML();
        wireResult();
        animateResult();
      }
      return;
    }

    if (sh === "config") patchConfig();
    else if (sh === "question") patchQuestion();
  }

  /* ───────────── config patches ───────────── */
  function patchConfig() {
    var card = wrap.querySelector(".qz-card");
    if (card) {
      if (S.loading) card.setAttribute("data-disabled", "true");
      else card.removeAttribute("data-disabled");
    }

    /* typewriter placeholder */
    var typeEl = wrap.querySelector(".qz-type");
    if (S.topic) {
      if (typeEl && typeEl.parentNode) typeEl.parentNode.removeChild(typeEl);
    } else if (!typeEl) {
      var input = wrap.querySelector("#quiz-topic");
      if (input && input.parentNode) {
        var span = document.createElement("span");
        span.setAttribute("class", "qz-type");
        span.setAttribute("aria-hidden", "true");
        span.textContent = typedText;
        input.parentNode.insertBefore(span, input);
      }
    }

    /* start button */
    var go = wrap.querySelector(".qz-bar .qz-go");
    if (go) {
      go.disabled = S.loading || !S.topic.trim();
      go.innerHTML = S.loading ? '<span class="qz-spin"></span> Generating' : "Start quiz" + ARROW;
    }

    /* error */
    var err = wrap.querySelector(".qz-err");
    if (S.error) {
      if (!err && card) {
        err = document.createElement("div");
        err.setAttribute("role", "alert");
        err.setAttribute("class", "qz-err");
        var bar = card.querySelector(".qz-bar");
        card.insertBefore(err, bar);
      }
      if (err) err.textContent = S.error;
    } else if (err && err.parentNode) {
      err.parentNode.removeChild(err);
    }
  }

  function patchConstellation() {
    var sel = selIndex();
    var stars = wrap.querySelectorAll(".qz-star");
    Array.prototype.forEach.call(stars, function (b, i) {
      b.setAttribute("aria-checked", String(i === sel));
    });
    var lines = wrap.querySelectorAll(".qz-sky svg line");
    LINKS.forEach(function (pair, i) {
      if (!lines[i]) return;
      if (pair[0] === sel || pair[1] === sel) lines[i].setAttribute("data-hot", "");
      else lines[i].removeAttribute("data-hot");
    });
    var cap = wrap.querySelector(".qz-skycap b");
    if (cap) cap.textContent = LANGUAGES[sel].name;
  }

  function patchGrade() {
    var badges = wrap.querySelectorAll(".qz-badge");
    Array.prototype.forEach.call(badges, function (b, i) {
      b.setAttribute("aria-checked", String(i + 1 === S.grade));
    });
  }

  function patchSeg() {
    var seg = wrap.querySelector(".qz-seg");
    if (seg) seg.setAttribute("data-v", S.count === 10 ? "1" : "0");
    var btns = wrap.querySelectorAll(".qz-seg button");
    Array.prototype.forEach.call(btns, function (b, i) {
      b.setAttribute("aria-pressed", String(S.count === [5, 10][i]));
    });
  }

  /* ───────────── question patches ───────────── */
  function patchQuestion() {
    var q = S.questions[S.currentQuestion];
    if (!q) return;
    var answered = S.selectedIndex !== null;

    var opts = wrap.querySelectorAll(".qz-opt");
    Array.prototype.forEach.call(opts, function (b, i) {
      if (!answered) b.removeAttribute("data-state");
      else b.setAttribute("data-state", i === q.answerIndex ? "right" : i === S.selectedIndex ? "wrong" : "dim");
      b.disabled = answered;
    });

    var exp = wrap.querySelector(".qz-exp");
    if (exp) {
      if (answered) exp.setAttribute("data-open", "");
      else exp.removeAttribute("data-open");
    }

    var hint = wrap.querySelector(".qz-hint");
    if (hint) hint.textContent = answered ? "Press Enter to continue" : "Tap an answer, or press 1 to 4";

    var go = wrap.querySelector(".qz-bar .qz-go");
    if (go) go.disabled = !answered;

    var bEl = wrap.querySelector(".qz-expin b");
    if (bEl) bEl.textContent = S.selectedIndex === q.answerIndex ? "Correct. " : "Not quite. ";

    var segs = wrap.querySelectorAll(".qz-segs span");
    Array.prototype.forEach.call(segs, function (sp, i) {
      var ds = i < S.results.length ? (S.results[i] ? "ok" : "no") : i === S.currentQuestion ? "now" : null;
      if (ds) sp.setAttribute("data-s", ds);
      else sp.removeAttribute("data-s");
    });

    var meta = wrap.querySelector(".qz-qmeta");
    var streak = streakOf(S.results);
    var em = wrap.querySelector(".qz-streak");
    if (streak >= 2) {
      if (em && em.parentNode) em.parentNode.removeChild(em);
      if (meta) {
        var nEl = document.createElement("em");
        nEl.setAttribute("class", "qz-streak");
        nEl.textContent = streak + " in a row";
        meta.appendChild(nEl);
      }
    } else if (em && em.parentNode) {
      em.parentNode.removeChild(em);
    }
  }

  /* ───────────── result animation ───────────── */
  function animateResult() {
    var total = S.questions.length;
    var pct = total > 0 ? Math.round((S.score / total) * 100) : 0;
    var shown = wrap.querySelector("#qz-shown");
    var fill = wrap.querySelector("#qz-ring-fill");

    if (reduced()) {
      if (shown) shown.textContent = String(pct);
      if (fill) fill.setAttribute("stroke-dashoffset", String(RING * (1 - pct / 100)));
      return;
    }

    /* useCountUp(pct, 1100) */
    var t0 = performance.now(), ms = 1100;
    var tick = function (t) {
      var p = Math.min(1, (t - t0) / ms);
      if (shown) shown.textContent = String(Math.round(pct * (1 - Math.pow(1 - p, 3))));
      if (p < 1) window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);

    /* ring fill starts 120ms later */
    setTimeout(function () {
      if (fill) fill.style.strokeDashoffset = String(RING * (1 - pct / 100));
    }, 120);
  }

  /* ───────────── wiring ───────────── */
  function wireConfig() {
    var sky = wrap.querySelector(".qz-sky");
    if (sky) {
      sky.addEventListener("mousemove", function (e) {
        var r = sky.getBoundingClientRect();
        sky.style.setProperty("--mx", (e.clientX - r.left) + "px");
        sky.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    }

    Array.prototype.forEach.call(wrap.querySelectorAll(".qz-star"), function (b) {
      b.addEventListener("click", function () {
        S.language = b.getAttribute("lang");
        patchConstellation();
      });
    });

    Array.prototype.forEach.call(wrap.querySelectorAll(".qz-badge"), function (b, i) {
      b.addEventListener("click", function () {
        S.grade = i + 1;
        patchGrade();
      });
    });

    Array.prototype.forEach.call(wrap.querySelectorAll(".qz-seg button"), function (b, i) {
      b.addEventListener("click", function () {
        S.count = [5, 10][i];
        patchSeg();
      });
    });

    var input = wrap.querySelector("#quiz-topic");
    if (input) {
      input.addEventListener("input", function () {
        S.topic = input.value;
        S.error = "";
        patchConfig();
        setTypeOn(!S.topic && !S.loading);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !S.loading) startQuiz();
      });
    }

    var go = wrap.querySelector(".qz-bar .qz-go");
    if (go) go.addEventListener("click", function () { startQuiz(); });
  }

  function wireQuestion() {
    Array.prototype.forEach.call(wrap.querySelectorAll(".qz-opt"), function (b, i) {
      b.addEventListener("click", function () { handleAnswer(i); });
    });
    var go = wrap.querySelector(".qz-bar .qz-go");
    if (go) go.addEventListener("click", function () { handleNext(); });
  }

  function wireResult() {
    var btn = wrap.querySelector('[data-act="retry"]');
    if (btn) btn.addEventListener("click", function () { retryQuiz(); });
  }

  /* ───────────── behaviour ───────────── */
  function invalidQuestion(q) {
    return typeof q.q !== "string" ||
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      !Number.isInteger(q.answerIndex) ||
      q.answerIndex < 0 ||
      q.answerIndex > 3 ||
      typeof q.explanation !== "string";
  }

  function startQuiz() {
    if (!S.topic.trim()) {
      S.error = "Please enter a topic.";
      patchConfig();
      return;
    }

    S.loading = true;
    S.error = "";
    patchConfig();
    setTypeOn(false);

    fetch("/api/quiz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: S.topic.trim(), grade: S.grade, language: S.language, count: S.count })
    })
      .then(function (response) {
        return response.json().then(function (data) {
          if (!response.ok) throw new Error(data.error || "Unable to generate quiz.");
          return data;
        });
      })
      .then(function (data) {
        if (
          !Array.isArray(data.questions) ||
          data.questions.length === 0 ||
          data.questions.some(invalidQuestion)
        ) {
          throw new Error("The generated quiz has an invalid format.");
        }
        S.questions = data.questions;
        S.currentQuestion = 0;
        S.selectedIndex = null;
        S.score = 0;
        S.results = [];
        S.finished = false;
      })
      .catch(function (err) {
        S.error = err instanceof Error ? err.message : "Something went wrong.";
      })
      .then(function () {
        S.loading = false;
        render();
      });
  }

  function handleAnswer(index) {
    if (S.selectedIndex !== null) return;
    S.selectedIndex = index;
    var correct = index === S.questions[S.currentQuestion].answerIndex;
    S.results = S.results.concat([correct]);
    if (correct) S.score = S.score + 1;
    patchQuestion();
  }

  function handleNext() {
    if (S.currentQuestion === S.questions.length - 1) {
      S.finished = true;
      window.VEdu.trackEvent({
        type: "quiz",
        language: S.language,
        topic: S.topic,
        score: S.score,
        total: S.questions.length,
        ts: Date.now()
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
      render();
      return;
    }
    S.currentQuestion = S.currentQuestion + 1;
    S.selectedIndex = null;
    render();
  }

  function retryQuiz() {
    S.questions = [];
    S.currentQuestion = 0;
    S.selectedIndex = null;
    S.score = 0;
    S.results = [];
    S.finished = false;
    S.error = "";
    render();
  }

  /* ───────────── boot ───────────── */
  function init() {
    wrap = document.getElementById("qz-wrap");
    if (!wrap) return;

    window.addEventListener("keydown", function (e) {
      if (!isPlaying()) return;
      var answered = S.selectedIndex !== null;
      var k = e.key.toLowerCase();
      var idx = "1234".indexOf(k) !== -1 && k ? Number(k) - 1 : "abcd".indexOf(k);
      if (!answered && idx >= 0 && idx < 4 && k.length === 1) handleAnswer(idx);
      else if (answered && (e.key === "Enter" || e.key === "ArrowRight")) handleNext();
    });

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
