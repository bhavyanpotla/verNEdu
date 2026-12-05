(function () {
  "use strict";

  var params = new URLSearchParams(location.search);

  /* where to go after logging in — only same-site paths, never an external URL */
  function nextUrl() {
    var n = params.get("next") || "";
    return n.charAt(0) === "/" && n.charAt(1) !== "/" ? n : "/classes";
  }

  var state = { view: "login", email: "", role: "student", resendTimer: null };

  var views = {};
  Array.prototype.forEach.call(document.querySelectorAll("[data-view]"), function (el) {
    views[el.getAttribute("data-view")] = el;
  });

  function show(name) {
    state.view = name;
    Object.keys(views).forEach(function (k) {
      views[k].hidden = k !== name;
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-email]"), function (el) {
      el.textContent = state.email;
    });
    clearMessages();
    var first = views[name].querySelector("input");
    if (first) setTimeout(function () { first.focus(); }, 30);
  }

  function clearMessages() {
    Array.prototype.forEach.call(document.querySelectorAll(".ac-msg"), function (m) {
      m.textContent = "";
      m.className = "ac-msg";
    });
  }

  function say(form, text, kind) {
    var m = form.querySelector(".ac-msg");
    if (!m) return;
    m.textContent = text || "";
    m.className = "ac-msg" + (kind ? " " + kind : "");
  }

  function api(path, body) {
    return fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  function busy(form, on) {
    var btn = form.querySelector(".ac-btn");
    if (!btn) return;
    btn.disabled = on;
    btn.classList.toggle("busy", on);
  }

  function run(form, path, body, onOk, onFail) {
    busy(form, true);
    say(form, "");
    return api(path, body)
      .then(function (r) {
        busy(form, false);
        if (r.ok) return onOk(r.data);
        if (onFail && onFail(r) === true) return;
        say(form, r.data.error || "Something went wrong. Please try again.", "err");
      })
      .catch(function () {
        busy(form, false);
        say(form, "Can't reach the server. Check your connection.", "err");
      });
  }

  /* ── resend countdown ─────────────────────────────────────────── */
  function startCountdown(seconds) {
    clearInterval(state.resendTimer);
    var buttons = document.querySelectorAll("[data-resend]");
    var left = seconds;
    function paint() {
      Array.prototype.forEach.call(buttons, function (b) {
        b.disabled = left > 0;
        b.textContent = left > 0 ? "Resend code in " + left + "s" : "Resend code";
      });
    }
    paint();
    state.resendTimer = setInterval(function () {
      left -= 1;
      paint();
      if (left <= 0) clearInterval(state.resendTimer);
    }, 1000);
  }

  function goVerify(email, wait) {
    state.email = email;
    show("verify");
    startCountdown(wait || 60);
  }

  function done() {
    location.replace(nextUrl());
  }

  /* ── forms ────────────────────────────────────────────────────── */
  var forms = {
    login: function (form, v) {
      state.email = v.email.trim().toLowerCase();
      run(
        form,
        "/api/auth/login",
        { email: v.email, password: v.password },
        done,
        function (r) {
          if (r.data.needsVerify) {
            goVerify(r.data.email || state.email, r.data.wait);
            say(views.verify.querySelector("form"), r.data.error, "ok");
            return true;
          }
        }
      );
    },

    signup: function (form, v) {
      if (v.name.trim().length < 2) return say(form, "Please enter your name.", "err");
      if (v.password.length < 8) return say(form, "Password must be at least 8 characters.", "err");
      run(
        form,
        "/api/auth/signup",
        { name: v.name, email: v.email, password: v.password, role: state.role },
        function (d) { goVerify(d.email, d.wait); },
        function (r) {
          if (r.data.code === "exists") {
            say(form, r.data.error, "err");
            return true;
          }
        }
      );
    },

    verify: function (form, v) {
      if (!/^\d{6}$/.test(v.otp.trim())) return say(form, "Enter the 6-digit code from your email.", "err");
      run(form, "/api/auth/verify", { email: state.email, otp: v.otp.trim() }, done);
    },

    forgot: function (form, v) {
      run(form, "/api/auth/forgot", { email: v.email }, function (d) {
        state.email = d.email || v.email.trim().toLowerCase();
        show("reset");
        startCountdown(d.wait || 60);
        say(views.reset.querySelector("form"), "If that email has an account, a code is on its way.", "ok");
      });
    },

    reset: function (form, v) {
      if (!/^\d{6}$/.test(v.otp.trim())) return say(form, "Enter the 6-digit code from your email.", "err");
      if (v.password.length < 8) return say(form, "Password must be at least 8 characters.", "err");
      run(form, "/api/auth/reset", { email: state.email, otp: v.otp.trim(), password: v.password }, done);
    },
  };

  Array.prototype.forEach.call(document.querySelectorAll("form[data-form]"), function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = {};
      Array.prototype.forEach.call(form.elements, function (el) {
        if (el.name) v[el.name] = el.value;
      });
      forms[form.getAttribute("data-form")](form, v);
    });
  });

  /* digits only in the OTP boxes; auto-submit when the 6th digit lands */
  Array.prototype.forEach.call(document.querySelectorAll(".ac-otp"), function (input) {
    input.addEventListener("input", function () {
      input.value = input.value.replace(/\D/g, "").slice(0, 6);
      var form = input.form;
      if (input.value.length === 6 && form.getAttribute("data-form") === "verify") {
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
  });

  /* ── buttons ──────────────────────────────────────────────────── */
  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("button") : null;
    if (!t) return;

    if (t.hasAttribute("data-go")) {
      var target = t.getAttribute("data-go");
      // carry a typed email across login <-> signup <-> forgot
      var cur = views[state.view].querySelector('input[name="email"]');
      var typed = cur ? cur.value.trim() : "";
      show(target);
      var nxt = views[target].querySelector('input[name="email"]');
      if (nxt && typed) nxt.value = typed;
      return;
    }

    if (t.hasAttribute("data-role")) {
      state.role = t.getAttribute("data-role");
      Array.prototype.forEach.call(document.querySelectorAll("[data-role]"), function (b) {
        b.setAttribute("aria-pressed", String(b === t));
      });
      return;
    }

    if (t.hasAttribute("data-toggle-pw")) {
      var input = t.parentNode.querySelector("input");
      var showing = input.type === "text";
      input.type = showing ? "password" : "text";
      t.textContent = showing ? "Show" : "Hide";
      return;
    }

    if (t.hasAttribute("data-resend")) {
      var purpose = t.getAttribute("data-resend");
      var form = views[state.view].querySelector("form");
      t.disabled = true;
      api("/api/auth/resend", { email: state.email, purpose: purpose }).then(function (r) {
        if (r.ok) {
          startCountdown(r.data.wait || 60);
          say(form, "A new code is on its way.", "ok");
        } else {
          t.disabled = false;
          say(form, r.data.error || "Couldn't resend the code.", "err");
        }
      });
    }
  });

  /* ── start ────────────────────────────────────────────────────── */
  if (params.get("mode") === "signup") show("signup");
  else show("login");
})();
