/**
 * VEdu navbar — port of components/Navbar.tsx.
 *
 * The component rendered on every page in the original layout, so this script
 * injects the same markup into <div id="navbar"></div> on page load. Styles
 * live in css/navbar.css (copied verbatim from the component's <style> block).
 */
(function () {
  "use strict";

  var navigation = [
    { name: "Translate", href: "/translate" },
    { name: "Lesson", href: "/lesson" },
    { name: "Quiz", href: "/quiz" },
    { name: "Classroom", href: "/classroom" },
    { name: "PDF", href: "/pdf" },
    { name: "Dashboard", href: "/dashboard" },
  ];

  var GLYPH =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" ' +
    'stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 11 3M4.5 3H11v6.5"/></svg>';

  var MENU_ICON =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" ' +
    'stroke-linecap="round"><path d="M2 4h12M2 8h12M2 12h12"/></svg>';

  var CLOSE_ICON =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" ' +
    'stroke-linecap="round"><path d="M3 3l10 10M13 3 3 13"/></svg>';

  function isActive(pathname, href) {
    return (
      pathname === href ||
      (href !== "/" && pathname.indexOf(href + "/") === 0)
    );
  }

  function mount() {
    var host = document.getElementById("navbar");
    if (!host) {
      host = document.createElement("div");
      host.id = "navbar";
      document.body.insertBefore(host, document.body.firstChild);
    }

    var pathname = window.location.pathname.replace(/\/+$/, "") || "/";

    var links = navigation
      .map(function (item) {
        var active = isActive(pathname, item.href);
        return (
          '<a href="' + item.href + '" class="vn-link' + (active ? " vn-active" : "") + '">' +
          item.name +
          "</a>"
        );
      })
      .join("");

    var drawerLinks = navigation
      .map(function (item) {
        var active = isActive(pathname, item.href);
        return (
          '<a href="' + item.href + '" class="vn-drawer-link' + (active ? " vn-active" : "") + '">' +
          item.name +
          "</a>"
        );
      })
      .join("");

    host.innerHTML =
      '<header class="vn">' +
        '<div class="vn-inner">' +
          '<a href="/" class="vn-logo">VEdu</a>' +
          '<nav class="vn-links" aria-label="Main navigation">' + links + "</nav>" +
          '<a href="/translate" class="vn-cta">' +
            "<span>Open VEdu</span>" +
            '<span class="vn-arr" aria-hidden="true">' + GLYPH + GLYPH + "</span>" +
          "</a>" +
          '<button class="vn-menu" aria-label="Open menu" aria-expanded="false">' +
            MENU_ICON +
          "</button>" +
        "</div>" +
      "</header>" +
      '<div class="vn-drawer" aria-hidden="true">' +
        '<div class="vn-drawer-inner">' +
          drawerLinks +
          '<a href="/translate" class="vn-drawer-cta">Open VEdu →</a>' +
        "</div>" +
      "</div>";

    var header = host.querySelector(".vn");
    var drawer = host.querySelector(".vn-drawer");
    var menuBtn = host.querySelector(".vn-menu");

    /* Hide the bar once the page is scrolled past 80px — same threshold as
       the original component. */
    function onScroll() {
      var y = window.scrollY;
      header.classList.toggle("vn-hidden", !(y < 80));
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    /* Mobile drawer. */
    function setOpen(open) {
      drawer.classList.toggle("vn-open", open);
      drawer.setAttribute("aria-hidden", String(!open));
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      menuBtn.innerHTML = open ? CLOSE_ICON : MENU_ICON;
    }

    /* Account state: swap the CTA for "Log in" / "My classes" and add a
       log-out link once we know who is signed in. */
    if (window.VEdu && VEdu.me) {
      VEdu.me().then(function (user) {
        var cta = host.querySelector(".vn-cta");
        var dcta = host.querySelector(".vn-drawer-cta");
        var nav = host.querySelector(".vn-links");
        if (user) {
          if (cta) { cta.setAttribute("href", "/classes"); cta.firstChild.textContent = "My classes"; }
          if (dcta) { dcta.setAttribute("href", "/classes"); dcta.textContent = "My classes →"; }
          var out = document.createElement("a");
          out.href = "#";
          out.className = "vn-link";
          out.textContent = "Log out";
          out.addEventListener("click", function (e) { e.preventDefault(); VEdu.logout(); });
          if (nav) nav.appendChild(out);
          var dout = document.createElement("a");
          dout.href = "#";
          dout.className = "vn-drawer-link";
          dout.textContent = "Log out";
          dout.addEventListener("click", function (e) { e.preventDefault(); VEdu.logout(); });
          drawer.querySelector(".vn-drawer-inner").insertBefore(dout, dcta);
        } else {
          if (cta) { cta.setAttribute("href", "/login"); cta.firstChild.textContent = "Log in"; }
          if (dcta) { dcta.setAttribute("href", "/login"); dcta.textContent = "Log in →"; }
        }
      });
    }

    menuBtn.addEventListener("click", function () {
      setOpen(!drawer.classList.contains("vn-open"));
    });

    Array.prototype.forEach.call(
      drawer.querySelectorAll("a"),
      function (a) {
        a.addEventListener("click", function () {
          setOpen(false);
        });
      }
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
