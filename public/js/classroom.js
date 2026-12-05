(function () {
  "use strict";

  var languages = ["English", "हिन्दी", "বাংলা", "मराठी", "తెలుగు", "தமிழ்", "ગુજરાતી", "ಕನ್ನಡ"];

  var steps = [
    { n: "01", label: "Teacher", body: "Log in as a teacher, create a class and open its console. Grant microphone access and speak naturally — no special prep needed." },
    { n: "02", label: "Display", body: "Share the random class code. Students log in on any device, type it in, and land straight in your class — or open it on the classroom projector." },
    { n: "03", label: "Learn",   body: "Students choose their language and follow along with live translations — audio pronunciation included." },
  ];

  /* ---- language chips ------------------------------------------------ */
  function renderChips() {
    var host = document.getElementById("langChips");
    if (!host) return;
    host.innerHTML = languages
      .map(function (l) {
        return '<span class="cl-chip">' + VEdu.esc(l) + "</span>";
      })
      .join("");
  }

  /* ---- orbiting language tag ring ------------------------------------ */
  function initOrbit() {
    var orbit = document.getElementById("orbit");
    if (!orbit) return;

    var tags = languages.map(function (lang) {
      var node = document.createElement("span");
      node.setAttribute("class", "cl-orbit-tag");
      node.textContent = lang;
      orbit.appendChild(node);
      return node;
    });

    var angle = 0;
    var last = 0;
    var raf = 0;

    function tick(now) {
      var dt = now - last;
      last = now;
      angle = angle + dt * 0.018;

      for (var k = 0; k < tags.length; k++) {
        var a = ((angle + k * (360 / tags.length)) * Math.PI) / 180;
        var r = 42; /* % of container */
        tags[k].style.left = 50 + r * Math.cos(a) + "%";
        tags[k].style.top = 50 + r * Math.sin(a) + "%";
      }

      raf = requestAnimationFrame(tick);
    }

    raf = requestAnimationFrame(tick);
  }

  /* ---- how-it-works steps -------------------------------------------- */
  function renderSteps() {
    var host = document.getElementById("steps");
    if (!host) return;
    host.innerHTML = steps
      .map(function (s, k) {
        return (
          '<div class="cl-step cl-in" style="--d:' + (0.1 + k * 0.12) + 's">' +
          '<div class="cl-step-n">' + VEdu.esc(s.n) + "</div>" +
          "<h3>" + VEdu.esc(s.label) + "</h3>" +
          "<p>" + VEdu.esc(s.body) + "</p>" +
          "</div>"
        );
      })
      .join("");
  }

  /* ---- animated counters --------------------------------------------- */
  function initCounters() {
    var nodes = document.querySelectorAll(".cl-stat-n[data-to]");
    Array.prototype.forEach.call(nodes, function (el) {
      var to = Number(el.getAttribute("data-to"));
      var suffix = el.getAttribute("data-suffix") || "";

      var io = new IntersectionObserver(function (entries) {
        var e = entries[0];
        if (!e.isIntersecting) return;
        io.disconnect();

        var dur = 1400;
        var t0 = performance.now();

        function tick(now) {
          var p = Math.min((now - t0) / dur, 1);
          var ease = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(ease * to) + suffix;
          if (p < 1) requestAnimationFrame(tick);
        }

        requestAnimationFrame(tick);
      }, { threshold: 0.5 });

      io.observe(el);
    });
  }

  /* ---- pointer light for [data-spot] panels --------------------------- */
  function spot(e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-spot]") : null;
    if (!t) return;
    var r = t.getBoundingClientRect();
    t.style.setProperty("--mx", (e.clientX - r.left) + "px");
    t.style.setProperty("--my", (e.clientY - r.top) + "px");
  }

  function init() {
    var main = document.getElementById("top");

    renderChips();
    initOrbit();
    renderSteps();
    initCounters();

    if (main) main.addEventListener("mousemove", spot);

    /* load animation */
    setTimeout(function () {
      if (main) main.classList.add("cl-ready");
    }, 60);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
