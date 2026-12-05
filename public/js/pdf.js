/**
 * VEdu — /pdf page.
 * Plain-JS port of app/pdf/page.tsx + components/PdfPreview.tsx.
 *
 * Design, copy and class strings are preserved verbatim from the original.
 * Dynamic text is escaped with VEdu.esc() before it reaches innerHTML.
 */
(function () {
  "use strict";

  var MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
  var MAX_CONCURRENCY = 3; // parallel requests, shared across ALL pages
  var CHUNK_SIZE = 1500;
  var MAX_ATTEMPTS = 3;
  var LANG_STORE_KEY = "pdf-translator:langs";

  var BADGE = {
    queued: ["Queued", "bg-slate-100 text-slate-600"],
    translating: ["Translating…", "bg-indigo-50 text-indigo-700"],
    done: ["Translated", "bg-emerald-50 text-emerald-700"],
    empty: ["No text", "bg-slate-100 text-slate-500"],
    error: ["Failed", "bg-red-50 text-red-700"],
  };

  var SELECT_CLS =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50";

  var UPLOAD_ICON =
    '<svg viewBox="0 0 24 24" class="h-7 w-7 text-indigo-600" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5M12 17v-6M9.5 13.5 12 11l2.5 2.5" />' +
    "</svg>";

  var SWAP_ICON =
    '<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />' +
    "</svg>";

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */
  var esc = function (v) {
    return window.VEdu.esc(v);
  };

  function wordCount(t) {
    return t.trim() ? t.trim().split(/\s+/).length : 0;
  }

  function fmtTime(s) {
    return s < 60
      ? Math.max(1, Math.round(s)) + "s"
      : Math.floor(s / 60) + "m " + Math.round(s % 60) + "s";
  }

  function sleep(ms) {
    return new Promise(function (r) {
      setTimeout(r, ms);
    });
  }

  function getLangDisplay(code) {
    var found = null;
    window.VEdu.LANGUAGES.forEach(function (l) {
      if (l.code === code) found = l;
    });
    return found ? found.name + " (" + found.native + ")" : code;
  }

  /* ------------------------------------------------------------------ *
   * State (was: React hook state + refs)
   * ------------------------------------------------------------------ */
  var state = {
    file: null,
    sourceLang: "en",
    targetLang: "hi",
    pages: [],
    phase: "idle",
    errorMsg: null,
    scannedWarning: null,
    copiedAll: false,
    copiedPage: null,
    dragging: false,
    /* PdfPreview's own per-instance state, keyed by page number. */
    copiedSide: {},
  };

  var runId = 0; // runIdRef
  var abortCtrl = null; // abortRef
  var startTs = 0; // startRef
  var tickTimer = null;
  var mainEl = null;
  var refs = { progressLabel: null, elapsed: null };
  var copiedAllTimer = null;
  var copiedPageTimer = null;
  var sideTimers = {};

  function busy() {
    return state.phase !== "idle";
  }

  function countFinished() {
    var n = 0;
    state.pages.forEach(function (p) {
      if (p.status === "done" || p.status === "empty" || p.status === "error") n++;
    });
    return n;
  }

  function failedIndexes() {
    var out = [];
    state.pages.forEach(function (p, i) {
      if (p.status === "error") out.push(i);
    });
    return out;
  }

  function elapsedSeconds() {
    return busy() ? (Date.now() - startTs) / 1000 : 0;
  }

  function computeEta(finished, total) {
    if (state.phase === "translating" && finished > 0 && finished < total) {
      return (elapsedSeconds() / finished) * (total - finished);
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * Markup builders
   * ------------------------------------------------------------------ */
  function langOptions(selectedCode) {
    return window.VEdu.LANGUAGES.map(function (lang) {
      return (
        '<option value="' +
        esc(lang.code) +
        '"' +
        (lang.code === selectedCode ? " selected" : "") +
        ">" +
        esc(lang.name) +
        " (" +
        esc(lang.native) +
        ")</option>"
      );
    }).join("");
  }

  function progressLabelHtml() {
    var total = state.pages.length;
    var finished = countFinished();
    var failedIdx = failedIndexes();
    var eta = computeEta(finished, total);

    var label = busy()
      ? "Translating: " + finished + " of " + total + " pages done"
      : failedIdx.length > 0
      ? "Finished with " +
        failedIdx.length +
        " failed " +
        (failedIdx.length === 1 ? "page" : "pages")
      : "Completed: " + finished + " of " + total + " pages";

    return (
      esc(label) +
      (busy() && eta !== null
        ? '<span class="ml-2 font-normal text-slate-500">· about ' +
          esc(fmtTime(eta)) +
          " left</span>"
        : "")
    );
  }

  function dropZoneClass() {
    return (
      "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-60 " +
      (state.dragging
        ? "border-indigo-500 bg-indigo-50"
        : "border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40")
    );
  }

  function controlsHtml() {
    var b = busy();
    var disabledAttr = b ? " disabled" : "";

    var html = "";
    html +=
      '<section class="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">';

    /* Drop zone */
    html += "<div>";
    html +=
      '<input id="pdf-upload" type="file" accept="application/pdf,.pdf" class="peer sr-only"' +
      disabledAttr +
      " />";
    html += '<label for="pdf-upload" class="' + dropZoneClass() + '">';
    html += UPLOAD_ICON;
    if (state.file) {
      html +=
        '<span class="text-sm font-semibold text-slate-800">' +
        esc(state.file.name) +
        "</span>";
      html +=
        '<span class="text-xs text-slate-500">' +
        esc((state.file.size / (1024 * 1024)).toFixed(2)) +
        " MB · click or drop to replace</span>";
    } else {
      html +=
        '<span class="text-sm font-semibold text-slate-800">Drop your PDF here, or click to browse</span>';
      html += '<span class="text-xs text-slate-500">PDF only · max 10 MB</span>';
    }
    html += "</label>";
    html += "</div>";

    /* Language + action row */
    html +=
      '<div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr_auto] md:items-end">';

    html += "<div>";
    html +=
      '<label for="source-lang" class="mb-1.5 block text-sm font-medium text-slate-700">From</label>';
    html +=
      '<select id="source-lang" class="' +
      SELECT_CLS +
      '"' +
      disabledAttr +
      ">" +
      langOptions(state.sourceLang) +
      "</select>";
    html += "</div>";

    html +=
      '<button type="button" data-act="swap" aria-label="Swap languages" title="Swap languages" class="grid h-[42px] w-[42px] place-items-center self-end justify-self-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-600 disabled:opacity-40"' +
      disabledAttr +
      ">" +
      SWAP_ICON +
      "</button>";

    html += "<div>";
    html +=
      '<label for="target-lang" class="mb-1.5 block text-sm font-medium text-slate-700">Translate To</label>';
    html +=
      '<select id="target-lang" class="' +
      SELECT_CLS +
      '"' +
      disabledAttr +
      ">" +
      langOptions(state.targetLang) +
      "</select>";
    html += "</div>";

    html += '<div class="flex gap-2">';
    if (b) {
      html +=
        '<button type="button" data-act="cancel" class="w-full rounded-lg border border-red-300 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 md:w-auto">Cancel</button>';
    } else {
      html +=
        '<button type="button" data-act="translate" class="w-full rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 md:w-auto"' +
        (state.file ? "" : " disabled") +
        ">Translate</button>";
    }
    if ((state.file || state.pages.length > 0) && !b) {
      html +=
        '<button type="button" data-act="clear" class="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Clear</button>';
    }
    html += "</div>";

    html += "</div>";

    if (state.sourceLang === state.targetLang) {
      html +=
        '<p class="mt-2 text-xs text-amber-700">Source and target language are the same, so the text will be copied without translating.</p>';
    }

    /* Progress */
    if (state.phase === "reading") {
      html += '<div class="mt-4" role="status" aria-live="polite">';
      html += '<p class="mb-1.5 text-xs font-medium text-slate-700">Reading PDF…</p>';
      html +=
        '<div class="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">';
      html +=
        '<div class="h-full w-1/3 animate-pulse rounded-full bg-indigo-400"></div>';
      html += "</div>";
      html += "</div>";
    }

    var total = state.pages.length;
    if (total > 0 && state.phase !== "reading") {
      var finished = countFinished();
      var failedIdx = failedIndexes();
      var progressPercent = total > 0 ? Math.round((finished / total) * 100) : 0;
      var barClass =
        !b && failedIdx.length > 0 ? "bg-amber-500" : "bg-indigo-600";

      html += '<div class="mt-4">';
      html +=
        '<div class="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-xs font-medium text-slate-700" aria-live="polite">';
      html += '<span data-ref="progress-label">' + progressLabelHtml() + "</span>";
      html += "<span>" + esc(progressPercent) + "%</span>";
      html += "</div>";
      html +=
        '<div class="h-2.5 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
        esc(progressPercent) +
        '">';
      html +=
        '<div class="h-full rounded-full transition-all duration-300 ' +
        barClass +
        '" style="width:' +
        esc(progressPercent) +
        '%"></div>';
      html += "</div>";
      html += "</div>";
    }

    html += "</section>";
    return html;
  }

  function errorHtml() {
    if (!state.errorMsg) return "";
    return (
      '<div role="alert" class="mb-6 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 print:hidden">' +
      "<span>" +
      esc(state.errorMsg) +
      "</span>" +
      '<button type="button" data-act="dismiss-error" aria-label="Dismiss error" class="text-red-700 hover:text-red-900">×</button>' +
      "</div>"
    );
  }

  function scannedWarningHtml() {
    if (!state.scannedWarning) return "";
    return (
      '<div role="status" class="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900 print:hidden">' +
      esc(state.scannedWarning) +
      '<span class="mt-1 block text-xs font-normal">Tip: run the file through an OCR tool first, then upload the searchable PDF.</span>' +
      "</div>"
    );
  }

  function dotClass(status) {
    if (status === "done") return "bg-emerald-500";
    if (status === "error") return "bg-red-500";
    if (status === "empty") return "bg-slate-300";
    if (status === "translating") return "animate-pulse bg-indigo-500";
    return "bg-slate-300";
  }

  function toolbarHtml() {
    var pages = state.pages;
    if (pages.length === 0) return "";

    var b = busy();
    var failedIdx = failedIndexes();
    var hasTranslations = pages.some(function (p) {
      return p.translated.trim().length > 0;
    });
    var totalWords = pages.reduce(function (n, p) {
      return n + wordCount(p.original);
    }, 0);

    var html = "";
    html +=
      '<div class="sticky top-16 z-20 mb-4 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur print:hidden">';
    html += '<div class="flex flex-wrap items-center justify-between gap-3">';

    html += '<div class="text-sm font-medium text-slate-700">';
    html +=
      esc(pages.length) +
      " " +
      (pages.length === 1 ? "page" : "pages") +
      " · " +
      esc(totalWords.toLocaleString()) +
      " words";
    if (b) {
      html +=
        '<span class="ml-2 text-xs font-normal text-slate-500" data-ref="elapsed">' +
        esc(fmtTime(elapsedSeconds())) +
        " elapsed</span>";
    }
    html += "</div>";

    html += '<div class="flex flex-wrap items-center gap-2">';

    if (failedIdx.length > 0 && !b) {
      html +=
        '<button type="button" data-act="retry-failed" class="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100">Retry ' +
        esc(failedIdx.length) +
        " failed</button>";
    }

    html +=
      '<button type="button" data-act="copy-all" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"' +
      (hasTranslations ? "" : " disabled") +
      ">" +
      (state.copiedAll ? "Copied All!" : "Copy all") +
      "</button>";

    html +=
      '<button type="button" data-act="download" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"' +
      (hasTranslations ? "" : " disabled") +
      ">Download .txt</button>";

    html +=
      '<button type="button" data-act="print" class="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"' +
      (hasTranslations ? "" : " disabled") +
      ">Print / Save as PDF</button>";

    html += "</div>";
    html += "</div>";

    if (pages.length > 1) {
      html +=
        '<div class="mt-3 flex gap-1.5 overflow-x-auto pb-0.5" aria-label="Jump to page">';
      pages.forEach(function (p) {
        html +=
          '<button type="button" data-act="jump" data-page="' +
          esc(p.pageNumber) +
          '" title="Page ' +
          esc(p.pageNumber) +
          " · " +
          esc(BADGE[p.status][0]) +
          '" class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50">';
        html +=
          '<span class="h-1.5 w-1.5 rounded-full ' +
          dotClass(p.status) +
          '"></span>';
        html += esc(p.pageNumber);
        html += "</button>";
      });
      html += "</div>";
    }

    html += "</div>";
    return html;
  }

  function printHeaderHtml() {
    if (!(state.pages.length > 0 && state.file)) return "";
    return (
      '<div class="hidden print:mb-4 print:block">' +
      '<h2 class="text-lg font-bold text-slate-900">' +
      esc(state.file.name) +
      "</h2>" +
      '<p class="text-xs text-slate-600">' +
      esc(getLangDisplay(state.sourceLang)) +
      " → " +
      esc(getLangDisplay(state.targetLang)) +
      "</p>" +
      "</div>"
    );
  }

  /* components/PdfPreview.tsx, inlined at its single call site. */
  function previewHtml(page, isTranslating) {
    var side = state.copiedSide[page.pageNumber] || null;
    var original = page.original || "";
    var translated = page.translated || "";

    var html = "";
    html +=
      '<article class="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden break-inside-avoid print:border-slate-300 print:shadow-none print:mb-6">';

    html +=
      '<header class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 print:bg-white">';
    html +=
      '<span class="text-sm font-semibold text-slate-800">Page ' +
      esc(page.pageNumber) +
      "</span>";
    if (isTranslating) {
      html +=
        '<span class="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 print:hidden">';
      html +=
        '<span class="h-2 w-2 animate-pulse rounded-full bg-indigo-600"></span>';
      html += "Translating...";
      html += "</span>";
    }
    html += "</header>";

    html +=
      '<div class="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0">';

    /* Original column */
    html += '<section class="flex flex-col p-4">';
    html += '<div class="mb-2 flex items-center justify-between">';
    html +=
      '<span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Original (' +
      esc(getLangDisplay(state.sourceLang)) +
      ")</span>";
    html +=
      '<button type="button" data-act="copy-side" data-page="' +
      esc(page.pageNumber) +
      '" data-side="original" class="rounded px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40 print:hidden"' +
      (original ? "" : " disabled") +
      ">" +
      (side === "original" ? "Copied" : "Copy") +
      "</button>";
    html += "</div>";
    html +=
      '<div class="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">';
    html += original.trim()
      ? esc(original)
      : '<span class="italic text-slate-400">No text on this page.</span>';
    html += "</div>";
    html += "</section>";

    /* Translated column */
    html += '<section class="flex flex-col bg-indigo-50/20 p-4 print:bg-white">';
    html += '<div class="mb-2 flex items-center justify-between">';
    html +=
      '<span class="text-xs font-semibold uppercase tracking-wider text-indigo-700">Translation (' +
      esc(getLangDisplay(state.targetLang)) +
      ")</span>";
    html +=
      '<button type="button" data-act="copy-side" data-page="' +
      esc(page.pageNumber) +
      '" data-side="translated" class="rounded px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 disabled:opacity-40 print:hidden"' +
      (translated ? "" : " disabled") +
      ">" +
      (side === "translated" ? "Copied" : "Copy") +
      "</button>";
    html += "</div>";
    html +=
      '<div class="whitespace-pre-wrap text-sm leading-relaxed text-slate-900">';
    if (translated.trim()) {
      html += esc(translated);
    } else if (isTranslating) {
      html +=
        '<span class="italic text-slate-400">Translating page ' +
        esc(page.pageNumber) +
        "...</span>";
    } else if (!original.trim()) {
      html += '<span class="italic text-slate-400">—</span>';
    } else {
      html += '<span class="italic text-slate-400">Pending translation</span>';
    }
    html += "</div>";
    html += "</section>";

    html += "</div>";
    html += "</article>";
    return html;
  }

  function pagesHtml() {
    if (state.pages.length === 0) return "";

    var html = '<div class="space-y-6">';
    state.pages.forEach(function (page, i) {
      var badge = BADGE[page.status] || BADGE.queued;
      var label = badge[0];
      var cls = badge[1];
      var isTranslating =
        page.status === "queued" || page.status === "translating";

      html +=
        '<div id="pdf-page-' +
        esc(page.pageNumber) +
        '" class="scroll-mt-40">';

      html +=
        '<div class="mb-1.5 flex items-center justify-end gap-2 print:hidden">';
      html +=
        '<span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold ' +
        cls +
        '">' +
        esc(label) +
        "</span>";

      if (page.translated.trim()) {
        html +=
          '<button type="button" data-act="copy-page" data-page="' +
          esc(page.pageNumber) +
          '" class="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">' +
          (state.copiedPage === page.pageNumber ? "Copied!" : "Copy page") +
          "</button>";
      }

      if (page.status === "error") {
        html +=
          '<button type="button" data-act="retry-page" data-idx="' +
          esc(i) +
          '" class="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40"' +
          (busy() ? " disabled" : "") +
          ">Retry page</button>";
      }

      html += "</div>";

      html += previewHtml(page, isTranslating);

      if (page.status === "error" && page.error) {
        html +=
          '<p class="mt-1.5 text-xs text-red-700 print:hidden">' +
          esc(page.error) +
          "</p>";
      }

      html += "</div>";
    });
    html += "</div>";
    return html;
  }

  /* ------------------------------------------------------------------ *
   * Render
   * ------------------------------------------------------------------ */
  function render() {
    if (!mainEl) return;

    var html = "";

    /* Header */
    html += '<div class="mb-6 print:hidden">';
    html +=
      '<h1 class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">PDF Document Translator</h1>';
    html +=
      '<p class="mt-1 text-sm text-slate-600">Upload a textbook chapter, worksheet, or notes PDF (up to 10 MB) to read it side-by-side in your mother tongue.</p>';
    html += "</div>";

    html += controlsHtml();
    html += errorHtml();
    html += scannedWarningHtml();
    html += toolbarHtml();
    html += printHeaderHtml();
    html += pagesHtml();

    mainEl.innerHTML = html;

    refs.progressLabel = mainEl.querySelector('[data-ref="progress-label"]');
    refs.elapsed = mainEl.querySelector('[data-ref="elapsed"]');

    syncBusyEffects();
  }

  /* Targeted update of the only two text nodes that change with the 1s tick
     (the original re-rendered the component via setTick). */
  function hotUpdate() {
    if (!busy()) return;
    if (refs.progressLabel) refs.progressLabel.innerHTML = progressLabelHtml();
    if (refs.elapsed) refs.elapsed.textContent = fmtTime(elapsedSeconds()) + " elapsed";
  }

  /* Busy ticker + unload guard (the original's [busy] effect) */
  function warnBeforeUnload(e) {
    e.preventDefault();
    e.returnValue = "";
  }

  function syncBusyEffects() {
    if (busy()) {
      if (!tickTimer) {
        tickTimer = setInterval(hotUpdate, 1000);
        window.addEventListener("beforeunload", warnBeforeUnload);
      }
    } else if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
      window.removeEventListener("beforeunload", warnBeforeUnload);
    }
  }

  /* ------------------------------------------------------------------ *
   * Page state helpers
   * ------------------------------------------------------------------ */
  function patchPage(i, patch) {
    state.pages = state.pages.map(function (p, idx) {
      if (idx !== i) return p;
      var next = {};
      for (var k in p) next[k] = p[k];
      for (var k2 in patch) next[k2] = patch[k2];
      return next;
    });
    render();
  }

  function resetResults() {
    state.errorMsg = null;
    state.scannedWarning = null;
    state.pages = [];
  }

  function acceptFile(selected) {
    if (busy()) return;
    resetResults();
    if (!selected) {
      state.file = null;
      render();
      return;
    }
    var isPdf =
      selected.type === "application/pdf" ||
      selected.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      state.file = null;
      state.errorMsg = "Please select a valid PDF file (.pdf).";
      render();
      return;
    }
    if (selected.size > MAX_FILE_SIZE_BYTES) {
      state.file = null;
      state.errorMsg =
        "File exceeds the 10 MB limit. Please upload a smaller PDF.";
      render();
      return;
    }
    state.file = selected;
    render();
  }

  /* ------------------------------------------------------------------ *
   * Translation engine
   * ------------------------------------------------------------------ */
  async function translateChunk(text, from, to, signal) {
    var lastErr = null;
    for (var attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        var res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text, from: from, to: to }),
          signal: signal,
        });
        var data = await res.json().catch(function () {
          return {};
        });
        if (!res.ok) {
          var err = new Error(
            (data && data.error) || "Translation failed (" + res.status + ")."
          );
          err.retryable = res.status === 429 || res.status >= 500;
          throw err;
        }
        if (typeof data.translated !== "string") {
          throw new Error("Invalid response from translator.");
        }
        return data.translated;
      } catch (e) {
        if (e && e.name === "AbortError") throw e;
        lastErr = e;
        if (e && e.retryable === false) break;
        if (attempt < MAX_ATTEMPTS - 1) await sleep(700 * Math.pow(2, attempt));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error("Translation failed.");
  }

  /* ONE shared worker pool across all pages */
  async function runJob(texts, indices, id, signal) {
    var stale = function () {
      return runId !== id || signal.aborted;
    };
    var chunksOf = new Map();
    var out = new Map();
    var left = new Map();
    var failed = new Map();
    var started = new Set();
    var tasks = [];

    indices.forEach(function (i) {
      var t = texts[i];
      if (!t.trim()) {
        patchPage(i, { status: "empty", translated: "", error: undefined });
        return;
      }
      if (state.sourceLang === state.targetLang) {
        patchPage(i, { status: "done", translated: t, error: undefined });
        return;
      }
      var chunks = window.VEdu.chunkText(t, CHUNK_SIZE);
      if (chunks.length === 0) {
        patchPage(i, { status: "done", translated: t, error: undefined });
        return;
      }
      chunksOf.set(i, chunks);
      out.set(i, new Array(chunks.length).fill(""));
      left.set(i, chunks.length);
      patchPage(i, { status: "queued", translated: "", error: undefined });
      chunks.forEach(function (_, c) {
        tasks.push({ page: i, chunk: c });
      });
    });

    function finalize(page) {
      var joined = out
        .get(page)
        .filter(Boolean)
        .join("\n\n");
      var err = failed.get(page);
      patchPage(
        page,
        err
          ? { status: "error", translated: joined, error: err }
          : { status: "done", translated: joined, error: undefined }
      );
    }

    var next = 0;
    async function worker() {
      while (next < tasks.length) {
        if (stale()) return;
        var task = tasks[next++];
        var page = task.page;
        var chunk = task.chunk;
        if (!started.has(page)) {
          started.add(page);
          patchPage(page, { status: "translating" });
        }
        try {
          out.get(page)[chunk] = await translateChunk(
            chunksOf.get(page)[chunk],
            state.sourceLang,
            state.targetLang,
            signal
          );
        } catch (e) {
          if (stale()) return;
          failed.set(
            page,
            e instanceof Error ? e.message : "Translation failed."
          );
        }
        var remaining = (left.get(page) === undefined ? 1 : left.get(page)) - 1;
        left.set(page, remaining);
        if (remaining === 0 && !stale()) finalize(page);
      }
    }

    var workers = [];
    var count = Math.min(MAX_CONCURRENCY, tasks.length);
    for (var w = 0; w < count; w++) workers.push(worker());
    await Promise.all(workers);

    return { failedCount: failed.size, stale: stale() };
  }

  async function handleTranslate() {
    if (!state.file) {
      state.errorMsg = "Please upload a PDF file first.";
      render();
      return;
    }
    if (abortCtrl) abortCtrl.abort();
    var ctrl = new AbortController();
    abortCtrl = ctrl;
    var id = ++runId;
    startTs = Date.now();
    resetResults();
    state.phase = "reading";
    render();

    try {
      var extracted = await window.VEdu.extractPages(state.file);
      if (runId !== id) return;

      var hasText = extracted.some(function (p) {
        return p.trim().length > 0;
      });
      if (extracted.length === 0 || !hasText) {
        state.scannedWarning =
          "This looks like a scanned PDF; text can't be extracted.";
        return;
      }

      state.pages = extracted.map(function (text, idx) {
        return {
          pageNumber: idx + 1,
          original: text,
          translated: "",
          status: text.trim() ? "queued" : "empty",
        };
      });
      state.phase = "translating";
      render();

      var res = await runJob(
        extracted,
        extracted.map(function (_, i) {
          return i;
        }),
        id,
        ctrl.signal
      );

      if (!res.stale && res.failedCount === 0) {
        try {
          window.VEdu.trackEvent({
            type: "pdf",
            language: state.targetLang,
            topic: state.file.name,
            total: extracted.length,
            ts: Date.now(),
          });
        } catch (e) {}
      }
    } catch (err) {
      if (runId === id) {
        state.errorMsg =
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while processing the PDF.";
        state.pages = state.pages.map(function (p) {
          return p.status === "queued" || p.status === "translating"
            ? Object.assign({}, p, {
                status: "error",
                error: "Stopped by an error.",
              })
            : p;
        });
      }
    } finally {
      if (runId === id) {
        state.phase = "idle";
        render();
      }
    }
  }

  function handleCancel() {
    if (abortCtrl) abortCtrl.abort();
    runId++;
    state.phase = "idle";
    state.pages = state.pages.map(function (p) {
      return p.status === "queued" || p.status === "translating"
        ? Object.assign({}, p, { status: "error", error: "Cancelled" })
        : p;
    });
    render();
  }

  async function retryPages(indices) {
    if (busy() || indices.length === 0) return;
    if (abortCtrl) abortCtrl.abort();
    var ctrl = new AbortController();
    abortCtrl = ctrl;
    var id = ++runId;
    startTs = Date.now();
    state.errorMsg = null;
    state.phase = "translating";
    render();
    try {
      await runJob(
        state.pages.map(function (p) {
          return p.original;
        }),
        indices,
        id,
        ctrl.signal
      );
    } finally {
      if (runId === id) {
        state.phase = "idle";
        render();
      }
    }
  }

  function handleClear() {
    if (abortCtrl) abortCtrl.abort();
    runId++;
    state.phase = "idle";
    state.file = null;
    resetResults();
    render();
  }

  function swapLanguages() {
    var s = state.sourceLang;
    state.sourceLang = state.targetLang;
    state.targetLang = s;
    saveLangs();
    render();
  }

  /* ------------------------------------------------------------------ *
   * Export / clipboard
   * ------------------------------------------------------------------ */
  function buildCombinedTranslation() {
    return state.pages
      .map(function (p) {
        return (
          "--- Page " +
          p.pageNumber +
          " ---\n" +
          (p.translated.trim() ||
            (p.status === "error"
              ? "(Translation failed for this page)"
              : "(No text on this page)"))
        );
      })
      .join("\n\n");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      state.errorMsg = "Unable to copy to clipboard. Please copy manually.";
      render();
      return false;
    }
  }

  async function handleCopyAll() {
    if (await copyText(buildCombinedTranslation())) {
      state.copiedAll = true;
      render();
      if (copiedAllTimer) clearTimeout(copiedAllTimer);
      copiedAllTimer = setTimeout(function () {
        state.copiedAll = false;
        render();
      }, 2000);
    }
  }

  async function handleCopyPage(page) {
    if (await copyText(page.translated)) {
      state.copiedPage = page.pageNumber;
      render();
      if (copiedPageTimer) clearTimeout(copiedPageTimer);
      copiedPageTimer = setTimeout(function () {
        if (state.copiedPage === page.pageNumber) {
          state.copiedPage = null;
          render();
        }
      }, 1800);
    }
  }

  async function handleCopySide(pageNumber, side) {
    var page = null;
    state.pages.forEach(function (p) {
      if (p.pageNumber === pageNumber) page = p;
    });
    if (!page) return;
    var text = side === "original" ? page.original : page.translated;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      state.copiedSide[pageNumber] = side;
      render();
      if (sideTimers[pageNumber]) clearTimeout(sideTimers[pageNumber]);
      sideTimers[pageNumber] = setTimeout(function () {
        if (state.copiedSide[pageNumber] === side) {
          state.copiedSide[pageNumber] = null;
          render();
        }
      }, 1800);
    } catch (e) {
      /* Clipboard API fallback ignored if denied */
    }
  }

  function handleDownloadTxt() {
    var combined = buildCombinedTranslation();
    if (!combined) return;
    var baseName = state.file
      ? state.file.name.replace(/\.pdf$/i, "")
      : "translated-document";
    var url = URL.createObjectURL(
      new Blob([combined], { type: "text/plain;charset=utf-8" })
    );
    var link = document.createElement("a");
    link.href = url;
    link.download = baseName + "_" + state.targetLang + ".txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function jumpToPage(n) {
    var target = document.getElementById("pdf-page-" + n);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ------------------------------------------------------------------ *
   * Language memory (persisted whenever either language changes)
   * ------------------------------------------------------------------ */
  function isLangCode(c) {
    return window.VEdu.LANGUAGES.some(function (l) {
      return l.code === c;
    });
  }

  function loadLangs() {
    try {
      var saved = JSON.parse(localStorage.getItem(LANG_STORE_KEY) || "null");
      if (saved && isLangCode(saved.s) && isLangCode(saved.t)) {
        state.sourceLang = saved.s;
        state.targetLang = saved.t;
      }
    } catch (e) {}
  }

  function saveLangs() {
    try {
      localStorage.setItem(
        LANG_STORE_KEY,
        JSON.stringify({ s: state.sourceLang, t: state.targetLang })
      );
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */
  function dropWrapper() {
    var input = mainEl.querySelector("input.peer");
    return input ? input.parentElement : null;
  }

  /* Targeted class swap on the drop label — the original only re-rendered that
     one element's class attribute, and swapping the node mid-drag would break the
     native drag sequence. */
  function setDragging(value) {
    if (state.dragging === value) return;
    state.dragging = value;
    var label = mainEl.querySelector('label[for="pdf-upload"]');
    if (label) label.setAttribute("class", dropZoneClass());
  }

  function onClick(e) {
    var node = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!node || node.disabled) return;
    var act = node.getAttribute("data-act");

    if (act === "dismiss-error") {
      state.errorMsg = null;
      render();
    } else if (act === "swap") {
      swapLanguages();
    } else if (act === "translate") {
      handleTranslate();
    } else if (act === "cancel") {
      handleCancel();
    } else if (act === "clear") {
      handleClear();
    } else if (act === "retry-failed") {
      retryPages(failedIndexes());
    } else if (act === "copy-all") {
      handleCopyAll();
    } else if (act === "download") {
      handleDownloadTxt();
    } else if (act === "print") {
      window.print();
    } else if (act === "jump") {
      jumpToPage(Number(node.getAttribute("data-page")));
    } else if (act === "copy-page") {
      var pn = Number(node.getAttribute("data-page"));
      var page = null;
      state.pages.forEach(function (p) {
        if (p.pageNumber === pn) page = p;
      });
      if (page) handleCopyPage(page);
    } else if (act === "retry-page") {
      retryPages([Number(node.getAttribute("data-idx"))]);
    } else if (act === "copy-side") {
      handleCopySide(
        Number(node.getAttribute("data-page")),
        node.getAttribute("data-side")
      );
    }
  }

  function onChange(e) {
    var t = e.target;
    if (t.id === "pdf-upload") {
      var files = t.files;
      acceptFile(files && files[0] ? files[0] : null);
      t.value = ""; // allow re-selecting the same file
    } else if (t.id === "source-lang") {
      state.sourceLang = t.value;
      saveLangs();
      render();
    } else if (t.id === "target-lang") {
      state.targetLang = t.value;
      saveLangs();
      render();
    }
  }

  function onDragOver(e) {
    var w = dropWrapper();
    if (!w || !w.contains(e.target)) return;
    e.preventDefault();
    if (!busy()) setDragging(true);
  }

  function onDragLeave(e) {
    var w = dropWrapper();
    if (!w || !w.contains(e.target)) return;
    setDragging(false);
  }

  function onDrop(e) {
    var w = dropWrapper();
    if (!w || !w.contains(e.target)) return;
    e.preventDefault();
    setDragging(false);
    var files = e.dataTransfer && e.dataTransfer.files;
    acceptFile(files && files[0] ? files[0] : null);
  }

  /* ------------------------------------------------------------------ *
   * Init
   * ------------------------------------------------------------------ */
  function init() {
    mainEl = document.querySelector("main");
    if (!mainEl) return;

    loadLangs();
    saveLangs();

    mainEl.addEventListener("click", onClick);
    mainEl.addEventListener("change", onChange);
    mainEl.addEventListener("dragover", onDragOver);
    mainEl.addEventListener("dragleave", onDragLeave);
    mainEl.addEventListener("drop", onDrop);

    /* Abort any in-flight run when the page goes away (unmount cleanup) */
    window.addEventListener("pagehide", function () {
      if (abortCtrl) abortCtrl.abort();
    });

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
