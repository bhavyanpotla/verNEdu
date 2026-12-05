/**
 * VEdu — translate page. Vanilla port of app/translate/page.tsx.
 * Same state, timers, endpoints, payloads and loading/error states.
 */
(function () {
  "use strict";

  /* ───────────── Languages ───────────── */
  var LANGS = [
    { code: "en", native: "English", name: "English", short: "EN" },
    { code: "hi", native: "हिन्दी", name: "Hindi", short: "HI" },
    { code: "bn", native: "বাংলা", name: "Bengali", short: "BN" },
    { code: "mr", native: "मराठी", name: "Marathi", short: "MR" },
    { code: "te", native: "తెలుగు", name: "Telugu", short: "TE" },
    { code: "ta", native: "தமிழ்", name: "Tamil", short: "TA" },
    { code: "gu", native: "ગુજરાતી", name: "Gujarati", short: "GU" },
    { code: "kn", native: "ಕನ್ನಡ", name: "Kannada", short: "KN" },
  ];

  function indexOfLang(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return i;
    return 0;
  }

  function esc(v) {
    return window.VEdu.esc(v);
  }

  var MAX_CHARS = 5000;
  var RING = 2 * Math.PI * 9;

  var ARROW =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 12h14M13 6l6 6-6 6" /></svg>';

  /* ───────────── Graphemes / decode ───────────── */
  function graphemes(s) {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s), function (x) {
        return x.segment;
      });
    }
    return Array.from(s);
  }

  /** Returns `target` revealed left-to-right out of scrambled glyphs from the same script. */
  var decodeTimer = null;
  function startDecode(target, frames) {
    if (decodeTimer) {
      clearInterval(decodeTimer);
      decodeTimer = null;
    }
    if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.shown = target;
      renderOutput();
      return;
    }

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
        state.shown = target;
        renderOutput();
        return;
      }
      var reveal = Math.floor((f / frames) * g.length);
      var out = "";
      for (var k = 0; k < g.length; k++) {
        var ch = g[k];
        if (k < reveal || !ch.trim()) out += ch;
        else out += pool.length ? pool[Math.floor(Math.random() * pool.length)] : "";
      }
      state.shown = out;
      renderOutput();
    }, 30);
  }

  /* ───────────── State ───────────── */
  var state = {
    from: "en",
    to: "te",
    text: "",
    translated: "",
    shown: "",
    loading: false,
    error: "",
    copied: false,
  };

  var route = {
    armed: "to",
    drag: null,
    over: null,
    turns: 0,
    gesture: { id: -1, x: 0, y: 0, moved: false },
  };

  var dom = {};
  var copyTimer = null;

  function canRun() {
    return !state.loading && !!state.text.trim();
  }

  /* ───────────── Render ───────────── */
  function renderPort(role) {
    var parts = dom.ports[role];
    var cur = LANGS[indexOfLang(state[role])];
    var label = role === "from" ? "From" : "To";

    if (route.armed === role) parts.ring.setAttribute("data-armed", "true");
    else parts.ring.removeAttribute("data-armed");
    if (route.over === role) parts.ring.setAttribute("data-over", "true");
    else parts.ring.removeAttribute("data-over");

    parts.ring.setAttribute("aria-pressed", route.armed === role ? "true" : "false");
    parts.ring.setAttribute("aria-label", label + " " + cur.name + ". Select, then choose a language.");

    var b = parts.ring.querySelector("b");
    if (b.getAttribute("lang") !== cur.code) {
      var nb = document.createElement("b");
      nb.setAttribute("lang", cur.code);
      nb.textContent = cur.native;
      b.parentNode.replaceChild(nb, b);
    }
    parts.pname.textContent = cur.name;
  }

  function renderRoute() {
    renderPort("from");
    renderPort("to");

    if (state.loading) dom.link.setAttribute("data-busy", "true");
    else dom.link.removeAttribute("data-busy");

    dom.swap.disabled = state.loading;
    dom.swapSvg.style.transform = "rotate(" + route.turns * 180 + "deg)";

    for (var i = 0; i < dom.chips.length; i++) {
      var chip = dom.chips[i];
      var code = chip.getAttribute("lang");
      chip.disabled = state.loading;
      var role = state.from === code ? "From" : state.to === code ? "To" : null;
      if (role) chip.setAttribute("data-role", role);
      else chip.removeAttribute("data-role");
      if (route.drag && route.drag.code === code) chip.setAttribute("data-lift", "true");
      else chip.removeAttribute("data-lift");
    }

    if (route.drag) {
      if (!dom.ghost) {
        dom.ghost = document.createElement("div");
        dom.ghost.setAttribute("class", "tr-ghost");
        document.querySelector(".tr-page").appendChild(dom.ghost);
      }
      dom.ghost.setAttribute("lang", route.drag.code);
      dom.ghost.style.left = route.drag.x + "px";
      dom.ghost.style.top = route.drag.y + "px";
      dom.ghost.textContent = LANGS[indexOfLang(route.drag.code)].native;
    } else if (dom.ghost) {
      if (dom.ghost.parentNode) dom.ghost.parentNode.removeChild(dom.ghost);
      dom.ghost = null;
    }
  }

  function renderCount() {
    dom.count.firstChild.nodeValue = state.text.length + "/" + MAX_CHARS;
    var ring = dom.count.querySelectorAll("circle")[1];
    ring.setAttribute("stroke-dashoffset", String(RING * (1 - state.text.length / MAX_CHARS)));
  }

  function renderField() {
    dom.field.setAttribute("lang", state.from);
    dom.field.disabled = state.loading;
    if (dom.field.value !== state.text) dom.field.value = state.text;
  }

  function renderOutput() {
    dom.out.setAttribute("lang", state.to);
    if (state.loading) {
      dom.out.innerHTML = '<div class="tr-bars" aria-label="Translating"><span></span><span></span><span></span></div>';
      return;
    }
    if (state.shown) {
      if (dom.out.firstChild && dom.out.firstChild.nodeType === 3) dom.out.firstChild.nodeValue = state.shown;
      else dom.out.textContent = state.shown;
      return;
    }
    dom.out.innerHTML = '<span class="tr-ph">Your translation will appear here.</span>';
  }

  function renderCopy() {
    var head = dom.outHead;
    if (state.translated) {
      if (!dom.copy) {
        dom.copy = document.createElement("button");
        dom.copy.type = "button";
        dom.copy.setAttribute("class", "tr-copy");
        dom.copy.addEventListener("click", copy);
        head.appendChild(dom.copy);
      }
      dom.copy.textContent = state.copied ? "Copied ✓" : "Copy text";
    } else if (dom.copy) {
      if (dom.copy.parentNode) dom.copy.parentNode.removeChild(dom.copy);
      dom.copy = null;
    }
  }

  function renderError() {
    if (state.error) {
      if (!dom.err) {
        dom.err = document.createElement("div");
        dom.err.setAttribute("role", "alert");
        dom.err.setAttribute("class", "tr-err");
        dom.bar.parentNode.insertBefore(dom.err, dom.bar);
      }
      dom.err.textContent = state.error;
    } else if (dom.err) {
      if (dom.err.parentNode) dom.err.parentNode.removeChild(dom.err);
      dom.err = null;
    }
  }

  function renderGo() {
    var run = canRun();
    dom.go.disabled = !run;
    if (state.loading) {
      if (goMode !== "loading") {
        dom.go.innerHTML = '<span class="tr-spin"></span> Translating';
        goMode = "loading";
      }
    } else if (goMode !== "idle") {
      dom.go.innerHTML = "Translate" + ARROW;
      goMode = "idle";
    }
  }

  var goMode = "idle";

  function render() {
    renderRoute();
    renderCount();
    renderField();
    renderOutput();
    renderCopy();
    renderError();
    renderGo();
  }

  /* ───────────── Language route ───────────── */
  function setFrom(code) {
    state.from = code;
    state.error = "";
    render();
  }

  function setTo(code) {
    state.to = code;
    state.error = "";
    render();
  }

  function swap() {
    var from = state.from;
    state.from = state.to;
    state.to = from;
    state.translated = "";
    state.error = "";
    startDecode("", 26);
    render();
  }

  function hit(x, y) {
    var pad = 18;
    var roles = ["from", "to"];
    for (var i = 0; i < roles.length; i++) {
      var role = roles[i];
      var r = dom.ports[role].ring.getBoundingClientRect();
      if (r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return role;
    }
    return null;
  }

  function assign(role, code) {
    if (role === "from") {
      if (code === state.to) swap();
      else setFrom(code);
    } else {
      if (code === state.from) swap();
      else setTo(code);
    }
  }

  function endDrag() {
    route.gesture.id = -1;
    route.drag = null;
    route.over = null;
    renderRoute();
  }

  /* ───────────── Translate ───────────── */
  function translate() {
    if (!state.text.trim()) {
      state.error = "Please enter some text to translate.";
      renderError();
      return;
    }
    if (state.from === state.to) {
      state.error = "Please select two different languages.";
      renderError();
      return;
    }

    state.loading = true;
    state.error = "";
    state.translated = "";
    state.copied = false;
    state.shown = "";
    if (decodeTimer) {
      clearInterval(decodeTimer);
      decodeTimer = null;
    }
    render();

    fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: state.text.trim(), from: state.from, to: state.to }),
    })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data.error || "Translation failed.");
          if (typeof data.translated !== "string" || !data.translated.trim()) {
            throw new Error("The translation service returned an empty response.");
          }
          return data;
        });
      })
      .then(function (data) {
        state.translated = data.translated;
        state.loading = false;
        window.VEdu.trackEvent({ type: "translate", language: state.to, ts: Date.now() });
        render();
        startDecode(data.translated, 26);
      })
      .catch(function (err) {
        state.error = err instanceof Error ? err.message : "Something went wrong. Please try again.";
        state.loading = false;
        render();
      });
  }

  function copy() {
    if (!state.translated) return;
    var pending;
    try {
      pending = navigator.clipboard.writeText(state.translated);
    } catch (e) {
      state.error = "Unable to copy. Please copy the text manually.";
      renderError();
      return;
    }
    Promise.resolve(pending).then(
      function () {
        state.copied = true;
        renderCopy();
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () {
          state.copied = false;
          renderCopy();
        }, 2000);
      },
      function () {
        state.error = "Unable to copy. Please copy the text manually.";
        renderError();
      }
    );
  }

  /* ───────────── Init ───────────── */
  function init() {
    dom.card = document.querySelector(".tr-card");
    dom.link = document.querySelector(".tr-link");
    dom.swap = document.querySelector(".tr-swap");
    dom.swapSvg = dom.swap.querySelector("svg");
    dom.chips = document.querySelectorAll(".tr-chip");
    dom.count = document.querySelector(".tr-count");
    dom.field = document.getElementById("source-text");
    dom.out = document.querySelector(".tr-out");
    dom.outHead = dom.out.parentNode.querySelector(".tr-paneHead");
    dom.bar = document.querySelector(".tr-bar");
    dom.go = document.querySelector(".tr-go");
    dom.ghost = null;

    var ports = document.querySelectorAll(".tr-port");
    dom.ports = {
      from: { ring: ports[0].querySelector(".tr-ring"), pname: ports[0].querySelector(".tr-pname") },
      to: { ring: ports[1].querySelector(".tr-ring"), pname: ports[1].querySelector(".tr-pname") },
    };

    dom.ports.from.ring.addEventListener("click", function () {
      route.armed = "from";
      renderRoute();
    });
    dom.ports.to.ring.addEventListener("click", function () {
      route.armed = "to";
      renderRoute();
    });

    dom.swap.addEventListener("click", function () {
      swap();
      route.turns = route.turns + 1;
      renderRoute();
    });

    for (var i = 0; i < dom.chips.length; i++) {
      (function (chip) {
        var code = chip.getAttribute("lang");

        chip.addEventListener("pointerdown", function (e) {
          route.gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        });

        chip.addEventListener("pointermove", function (e) {
          var g = route.gesture;
          if (g.id !== e.pointerId) return;
          if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) g.moved = true;
          if (g.moved) {
            route.drag = { code: code, x: e.clientX, y: e.clientY };
            route.over = hit(e.clientX, e.clientY);
            renderRoute();
          }
        });

        chip.addEventListener("pointerup", function (e) {
          var g = route.gesture;
          if (g.id !== e.pointerId) return;
          var role = g.moved ? hit(e.clientX, e.clientY) : route.armed;
          endDrag();
          if (role) assign(role, code);
        });

        chip.addEventListener("pointercancel", endDrag);

        chip.addEventListener("click", function (e) {
          if (e.detail === 0) assign(route.armed, code); // keyboard
        });
      })(dom.chips[i]);
    }

    dom.field.addEventListener("input", function (e) {
      var v = e.target.value;
      if (v.length > MAX_CHARS) v = v.slice(0, MAX_CHARS);
      state.text = v;
      state.error = "";
      renderCount();
      renderField();
      renderGo();
      renderError();
    });

    dom.field.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canRun()) translate();
    });

    dom.go.addEventListener("click", translate);

    // Soft pointer light across the card
    dom.card.addEventListener("mousemove", function (e) {
      var el = e.currentTarget;
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px");
      el.style.setProperty("--my", e.clientY - r.top + "px");
    });

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
