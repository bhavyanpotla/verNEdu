(function () {
  "use strict";

  var esc = VEdu.esc;
  var $ = function (id) { return document.getElementById(id); };
  var user = null;
  var pendingDelete = null;

  function api(path, body) {
    var opts = { credentials: "same-origin" };
    if (body !== undefined) {
      opts.method = "POST";
      opts.headers = { "Content-Type": "application/json" };
      opts.body = JSON.stringify(body);
    }
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) { location.href = "/login?next=/classes"; throw new Error("login"); }
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  function say(el, text, kind) {
    el.textContent = text || "";
    el.className = "ac-msg" + (kind ? " " + kind : "");
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /* ── rendering ───────────────────────────────────────────────────── */
  function ownedCard(c) {
    var confirming = pendingDelete === c.code;
    return (
      '<div class="ac-class" data-code="' + esc(c.code) + '">' +
        "<div>" +
          "<h3>" + esc(c.name) + "</h3>" +
          '<div class="meta">' +
            "<span><b>" + plural(c.students, "student", "students") + "</b> enrolled</span>" +
            (c.online ? '<span class="live">● ' + c.online + " online now</span>" : "") +
          "</div>" +
          '<div class="ac-codechip"><code>' + esc(c.code) + '</code>' +
            '<button type="button" data-act="copy" data-code="' + esc(c.code) + '">Copy code</button>' +
            '<button type="button" data-act="copylink" data-code="' + esc(c.code) + '">Copy link</button>' +
          "</div>" +
        "</div>" +
        '<div class="ac-actions">' +
          '<a class="ac-primary" href="/classroom/teacher?code=' + encodeURIComponent(c.code) + '">Open console</a>' +
          '<button type="button" class="ac-ghost ac-danger' + (confirming ? " confirm" : "") + '" data-act="delete" data-code="' + esc(c.code) + '">' +
            (confirming ? "Tap again to delete" : "Delete") + "</button>" +
        "</div>" +
      "</div>"
    );
  }

  function joinedCard(c) {
    return (
      '<div class="ac-class">' +
        "<div>" +
          "<h3>" + esc(c.name) + "</h3>" +
          '<div class="meta"><span>Teacher <b>' + esc(c.teacherName) + "</b></span><span>Code <b>" + esc(c.code) + "</b></span></div>" +
        "</div>" +
        '<div class="ac-actions">' +
          '<a class="ac-primary" href="/classroom/display?code=' + encodeURIComponent(c.code) + '">Open class</a>' +
          '<button type="button" class="ac-ghost" data-act="leave" data-code="' + esc(c.code) + '">Leave</button>' +
        "</div>" +
      "</div>"
    );
  }

  function render(data) {
    if (user.role === "teacher") {
      $("ownedList").innerHTML = data.owned.length
        ? data.owned.map(ownedCard).join("")
        : '<div class="ac-empty">No classes yet — create your first one above.</div>';
    }
    $("joinedList").innerHTML = data.joined.length ? data.joined.map(joinedCard).join("") : "";
  }

  function load() {
    return api("/api/classes").then(function (r) { if (r.ok) render(r.data); });
  }

  /* ── actions ─────────────────────────────────────────────────────── */
  function copy(text, btn, label) {
    function done() {
      btn.textContent = "Copied ✓";
      setTimeout(function () { btn.textContent = label; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!b) return;
    var act = b.getAttribute("data-act");
    var code = b.getAttribute("data-code");

    if (act === "copy") return copy(code, b, "Copy code");
    if (act === "copylink") return copy(location.origin + "/join/" + code, b, "Copy link");

    if (act === "delete") {
      if (pendingDelete !== code) {
        pendingDelete = code;
        load();
        setTimeout(function () { if (pendingDelete === code) { pendingDelete = null; load(); } }, 4000);
        return;
      }
      pendingDelete = null;
      api("/api/classes/delete", { code: code }).then(load);
    }

    if (act === "leave") api("/api/classes/leave", { code: code }).then(load);
  });

  $("createForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("className");
    var btn = e.target.querySelector(".ac-btn");
    btn.disabled = true;
    say($("createMsg"), "");
    api("/api/classes", { name: input.value }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) return say($("createMsg"), r.data.error || "Could not create the class.", "err");
      input.value = "";
      say($("createMsg"), "Created “" + r.data.class.name + "” — your code is " + r.data.class.code + ".", "ok");
      load();
    }).catch(function () { btn.disabled = false; });
  });

  $("joinCode").addEventListener("input", function (e) {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  });

  $("joinForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector(".ac-btn");
    var code = $("joinCode").value;
    if (code.replace(/[^A-Z0-9]/gi, "").length < 6) return say($("joinMsg"), "Class codes are 6 characters long.", "err");
    btn.disabled = true;
    say($("joinMsg"), "");
    api("/api/classes/join", { code: code }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) return say($("joinMsg"), r.data.error || "Could not join.", "err");
      location.href = "/classroom/display?code=" + encodeURIComponent(r.data.class.code);
    }).catch(function () { btn.disabled = false; });
  });

  /* ── start ───────────────────────────────────────────────────────── */
  VEdu.me().then(function (u) {
    if (!u) { location.href = "/login?next=/classes"; return; }
    user = u;

    var teacher = u.role === "teacher";
    $("title").innerHTML = (teacher ? "Your <em>classes</em>" : "Join your <em>class</em>");
    $("sub").textContent = teacher
      ? "Create a class, share its code, and start teaching — students on any device see your words live in their own language."
      : "Type the code your teacher shared. You'll see the lesson live, translated into the language you choose.";
    $("who").innerHTML =
      '<span class="ac-badge"><i></i>' + esc(u.name) + " · " + (teacher ? "Teacher" : "Student") + "</span>" +
      '<button type="button" class="ac-ghost" id="logoutBtn">Log out</button>';
    $("logoutBtn").addEventListener("click", function () { VEdu.logout(); });

    $("teacherPanel").hidden = !teacher;
    if (teacher) $("joinPanel").querySelector("h2").textContent = "Join another teacher's class";

    if (new URLSearchParams(location.search).get("closed")) {
      var n = $("notice");
      n.hidden = false;
      n.textContent = "That class has ended or no longer exists.";
      history.replaceState(null, "", "/classes");
    }

    load();
    setInterval(function () { if (!document.hidden && !pendingDelete) load(); }, 10000);
  });
})();
