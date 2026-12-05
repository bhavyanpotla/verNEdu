(function () {
  "use strict";

  /* ── icons ── */
  var ICON = {
    mic:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="9" y="3" width="6" height="11" rx="3"/>' +
      '<path d="M5 10a7 7 0 0 0 14 0M12 19v3M9 22h6"/></svg>',
    stop:
      '<svg viewBox="0 0 24 24" fill="currentColor">' +
      '<rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    wave:
      '<svg viewBox="0 0 48 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
      '<path d="M2 12h4M8 6v12M14 9v6M20 4v16M26 7v10M32 10v4M38 5v14M44 9v6"/></svg>',
  };

  var state = {
    listening: false,
    interim: "",
    sentences: [],
    error: "",
    ready: false,
    cleared: false,
  };

  var stopRef = null;
  var idRef = 0;
  var clearedTimer = null;
  var interimMode = null;

  var supported =
    typeof window !== "undefined" && "webkitSpeechRecognition" in window;

  var code = VEdu.classCode();
  var unsubscribe = null;

  /* ── status pill ─────────────────────────────────────────────────── */
  function renderStatus() {
    var el = document.getElementById("status");
    if (!el) return;
    el.setAttribute("class", "tp-status" + (state.listening ? " live" : ""));
    el.innerHTML =
      '<span class="tp-status-dot"></span>' +
      (state.listening ? "Microphone Active" : "Microphone Inactive");
  }

  /* ── mic orb, wave bars, label, actions, error ───────────────────── */
  function renderMic() {
    var card = document.getElementById("micCard");
    if (card) {
      card.setAttribute(
        "class",
        "tp-mic-card tp-in" + (state.listening ? " tp-live-card" : "")
      );
    }

    var wrap = document.getElementById("micWrap");
    if (wrap) {
      wrap.setAttribute(
        "class",
        "tp-mic-wrap" + (state.listening ? " tp-mic-live" : "")
      );
      wrap.innerHTML =
        (state.listening
          ? '<span class="tp-pulse tp-pulse1"></span>' +
            '<span class="tp-pulse tp-pulse2"></span>' +
            '<span class="tp-pulse tp-pulse3"></span>'
          : "") +
        '<div class="tp-mic-btn-inner">' +
        (state.listening ? ICON.stop : ICON.mic) +
        "</div>";
    }

    var bars = document.querySelectorAll("#wave .tp-bar");
    Array.prototype.forEach.call(bars, function (bar) {
      bar.setAttribute(
        "class",
        state.listening ? "tp-bar tp-bar-active" : "tp-bar"
      );
    });

    var label = document.getElementById("micLabel");
    if (label) {
      label.innerHTML = state.listening
        ? "<strong>Live</strong> — speak naturally in English"
        : "Press <strong>Start</strong> to begin transcription";
    }

    var actions = document.getElementById("micActions");
    if (actions) {
      actions.innerHTML =
        (state.listening
          ? '<button class="tp-btn-stop" data-action="stop">' +
            ICON.stop +
            "<span>Stop</span></button>"
          : '<button class="tp-btn-start" data-action="start"' +
            (supported ? "" : " disabled") +
            ">" +
            ICON.mic +
            "<span>Start Microphone</span></button>") +
        '<button class="tp-btn-clear" data-action="clear" title="Clear all sentences">' +
        ICON.trash +
        "</button>";
    }

    renderError();
  }

  function renderError() {
    var card = document.getElementById("micCard");
    if (!card) return;
    var box = document.getElementById("errorBox");
    if (state.error) {
      if (!box) {
        box = document.createElement("div");
        box.setAttribute("class", "tp-error");
        box.id = "errorBox";
        card.appendChild(box);
      }
      box.innerHTML =
        '<span class="tp-error-icon">!</span>' + VEdu.esc(state.error);
    } else if (box) {
      box.parentNode.removeChild(box);
    }
  }

  /* ── stats ───────────────────────────────────────────────────────── */
  function renderStats() {
    var count = document.getElementById("statSentences");
    if (count) count.textContent = String(state.sentences.length);

    var words = state.sentences.reduce(function (a, s) {
      return a + s.text.split(" ").length;
    }, 0);
    var wordEl = document.getElementById("statWords");
    if (wordEl) wordEl.textContent = String(words);
  }

  /* ── interim panel ───────────────────────────────────────────────── */
  function renderInterim() {
    var tag = document.getElementById("panelTag");
    if (tag) {
      var live = state.listening && state.interim;
      tag.setAttribute("class", "tp-panel-tag" + (live ? " tp-tag-live" : ""));
      tag.textContent = live ? "● Capturing" : "Interim";
    }

    var box = document.getElementById("interimBox");
    if (!box) return;

    if (state.interim) {
      if (interimMode !== "text") {
        box.innerHTML =
          '<p class="tp-interim-text"></p>';
        var p = box.firstChild;
        p.appendChild(document.createTextNode(""));
        var cursor = document.createElement("span");
        cursor.setAttribute("class", "tp-cursor");
        cursor.setAttribute("aria-hidden", "true");
        p.appendChild(cursor);
        interimMode = "text";
      }
      var text = box.firstChild.firstChild;
      if (text) text.nodeValue = state.interim;
    } else {
      if (interimMode !== "placeholder") {
        box.innerHTML =
          '<p class="tp-interim-placeholder"></p>';
        interimMode = "placeholder";
      }
      var ph = box.firstChild;
      if (ph) {
        ph.textContent = state.listening
          ? "Listening… start speaking."
          : "Start the microphone to see live transcription.";
      }
    }
  }

  /* ── sentences list ──────────────────────────────────────────────── */
  function buildRow(sentence, index) {
    return (
      '<div class="tp-row">' +
      '<span class="tp-row-num">' + (index + 1) + ".</span>" +
      '<p class="tp-row-text">' + VEdu.esc(sentence.text) + "</p>" +
      "</div>"
    );
  }

  function buildEmpty() {
    return (
      '<div class="tp-empty">' +
      '<div class="tp-empty-icon">' + ICON.wave + "</div>" +
      "<p>No sentences recognized yet.</p>" +
      "<span>Your finalized speech will appear here.</span>" +
      "</div>"
    );
  }

  function renderList() {
    var list = document.getElementById("list");
    if (!list) return;

    var n = state.sentences.length;
    var rows = list.querySelectorAll(".tp-row");
    var banner = list.querySelector(".tp-cleared");
    var empty = list.querySelector(".tp-empty");

    /* cleared feedback */
    if (state.cleared && !banner) {
      list.insertAdjacentHTML(
        "afterbegin",
        '<div class="tp-cleared">✓ Sentences cleared and display reset</div>'
      );
    } else if (!state.cleared && banner) {
      banner.parentNode.removeChild(banner);
    }

    if (!state.cleared && n === 0) {
      for (var r = 0; r < rows.length; r++) {
        rows[r].parentNode.removeChild(rows[r]);
      }
      if (!empty) list.insertAdjacentHTML("beforeend", buildEmpty());
    } else {
      if (empty) empty.parentNode.removeChild(empty);
      for (var x = rows.length - 1; x >= n; x--) {
        rows[x].parentNode.removeChild(rows[x]);
      }
      if (n > rows.length) {
        var html = "";
        for (var i = rows.length; i < n; i++) {
          html += buildRow(state.sentences[i], i);
        }
        list.insertAdjacentHTML("beforeend", html);
      }
    }

    var count = document.getElementById("sentCount");
    if (count) {
      count.textContent = n + " Sentence" + (n !== 1 ? "s" : "");
    }

    /* auto-scroll sentence list */
    list.scrollTop = list.scrollHeight;
  }

  /* ── actions ─────────────────────────────────────────────────────── */
  function handleStart() {
    if (!supported) {
      state.error =
        "Your browser does not support speech recognition. Please use Google Chrome.";
      renderError();
      return;
    }

    state.error = "";
    state.interim = "";
    state.listening = true;
    renderStatus();
    renderMic();
    renderInterim();

    stopRef = VEdu.startRecognition({
      lang: "en-IN",
      onFinal: function (text) {
        var clean = text.trim();
        if (!clean) return;
        idRef += 1;
        state.sentences.push({ id: idRef, text: clean });
        renderList();
        renderStats();
        VEdu.sendMessage({ type: "sentence", text: clean }).catch(function (err) {
          state.error = "Students may not have received that line: " + err.message;
          renderError();
        });
      },
      onInterim: function (text) {
        state.interim = text;
        renderInterim();
      },
      onError: function (msg) {
        state.error = msg;
        renderError();
        if (msg === "not-allowed" || msg === "service-not-allowed") {
          if (stopRef) stopRef();
          stopRef = null;
          state.listening = false;
          renderStatus();
          renderMic();
          renderInterim();
        }
      },
    });
  }

  function handleStop() {
    if (stopRef) stopRef();
    stopRef = null;
    state.listening = false;
    state.interim = "";
    renderStatus();
    renderMic();
    renderInterim();
  }

  function handleClear() {
    state.sentences = [];
    state.interim = "";
    state.error = "";
    state.cleared = true;
    if (clearedTimer) clearTimeout(clearedTimer);
    clearedTimer = setTimeout(function () {
      state.cleared = false;
      renderList();
    }, 1800);

    renderList();
    renderStats();
    renderMic();
    renderInterim();

    VEdu.sendMessage({ type: "clear" }).catch(function (err) {
      state.error = err.message;
      renderError();
    });
  }

  /* ── class card: name, join code, students online ────────────────── */
  function renderOnline(n) {
    var box = document.querySelector(".tp-class-online");
    var label = document.getElementById("onlineCount");
    if (box) box.classList.toggle("on", n > 0);
    if (label) label.textContent = n + (n === 1 ? " student online" : " students online");
  }

  function initClass() {
    if (!code) { location.replace("/classes"); return; }

    var links = document.querySelectorAll("[data-display-link]");
    Array.prototype.forEach.call(links, function (a) {
      a.setAttribute("href", "/classroom/display?code=" + encodeURIComponent(code));
    });

    var codeEl = document.getElementById("classCode");
    if (codeEl) codeEl.textContent = code;
    var host = document.getElementById("classHost");
    if (host) host.textContent = location.host;

    var copy = document.getElementById("copyCode");
    if (copy) {
      copy.addEventListener("click", function () {
        var done = function () {
          copy.textContent = "Copied ✓";
          setTimeout(function () { copy.textContent = "Copy"; }, 1500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(done, function () {});
        }
      });
    }

    /* the stream tells us the class name and, live, who has joined */
    unsubscribe = VEdu.subscribe(function (msg) {
      if (msg.type === "hello" && msg.class) {
        if (msg.class.role !== "owner") { location.replace("/classes"); return; }
        var nameEl = document.getElementById("className");
        if (nameEl) nameEl.textContent = msg.class.name;
        document.title = "VEdu — " + msg.class.name + " (teacher)";
      } else if (msg.type === "presence") {
        renderOnline(msg.students || 0);
      }
    });
    window.addEventListener("beforeunload", function () { if (unsubscribe) unsubscribe(); });
  }

  /* ── init ────────────────────────────────────────────────────────── */
  function init() {
    var wave = document.getElementById("wave");
    if (wave) {
      var bars = "";
      for (var k = 0; k < 9; k++) {
        bars +=
          '<span class="tp-bar" style="--i:' + k + '"></span>';
      }
      wave.innerHTML = bars;
    }

    if (!supported) {
      var left = document.querySelector(".tp-left");
      if (left) {
        var warn = document.createElement("div");
        warn.setAttribute("class", "tp-warn tp-in");
        warn.innerHTML =
          "<strong>Browser Not Supported</strong>" +
          "Speech recognition requires Web Speech API — please open this page in Google Chrome and allow microphone access.";
        left.insertBefore(warn, left.firstChild);
      }
    }

    document.addEventListener("click", function (e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
      if (!target) return;
      var action = target.getAttribute("data-action");
      if (action === "start") handleStart();
      else if (action === "stop") handleStop();
      else if (action === "clear") handleClear();
    });

    renderStatus();
    renderMic();
    renderInterim();
    renderStats();
    renderList();
    initClass();

    setTimeout(function () {
      state.ready = true;
      var main = document.querySelector("main.tp");
      if (main) main.classList.add("tp-ready");
    }, 60);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
