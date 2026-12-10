(() => {
  if (globalThis.__fontakContentLoaded) return;
  globalThis.__fontakContentLoaded = true;

  const STYLE_MARKER = "data-persian-font-everywhere";
  const SHADOW_EVENT = "__persian_font_everywhere_shadow_root__";
  const SHADOW_BRIDGE_ENABLE = "__fontak_enable_shadow_bridge__";
  const SHADOW_BRIDGE_DISABLE = "__fontak_disable_shadow_bridge__";
  const FONT_FAMILY = "__PersianFontEverywhere__";
  const LATIN_FAMILY = "__FontakLatin__";
  // Latin letters and digits only: punctuation and spaces keep the Persian font.
  const LATIN_RANGE = "U+0030-0039, U+0041-005A, U+0061-007A, U+00C0-024F, U+1E00-1EFF";
  const ORIGINAL_FONT_PROPERTY = "--pfe-original-font-family";
  const READY_ATTRIBUTE = "data-pfe-font-ready";
  const SCOPE_ATTRIBUTE = "data-fontak-scope";
  const ARABIC_SCRIPT_RE = /[\u0600-\u06ff\u0750-\u077f\u0870-\u089f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff\u{10e60}-\u{10e7f}\u{10ec0}-\u{10eff}\u{1ee00}-\u{1eeff}]/u;
  // Visible text that the page hides from screen readers (it ships a separate
  // accessible label). Google Calendar renders every event-chip title like
  // this, so it is only excluded in full mode, where it protects icon fonts.
  // Selective mode can't hurt icons: the font only covers Arabic-script code
  // points (unicode-range) and icon ligatures are Latin.
  const ARIA_HIDDEN_SELECTOR = "[aria-hidden='true']";
  const BASE_EXCLUDED_SELECTOR = [
    "script",
    "style",
    "noscript",
    "template",
    "svg",
    "math",
    "canvas",
    "video",
    "audio",
    "iframe",
    "object",
    "embed",
    "[role='img']"
  ].join(",");
  const ALWAYS_EXCLUDED_SELECTOR = `${BASE_EXCLUDED_SELECTOR},${ARIA_HIDDEN_SELECTOR}`;
  const CODE_EXCLUSIONS = ["code", "pre", "kbd", "samp"];
  const ICON_EXCLUSIONS = [
    ".material-icons",
    ".material-icons-outlined",
    ".material-icons-round",
    ".material-icons-sharp",
    ".material-symbols",
    ".material-symbols-outlined",
    ".material-symbols-rounded",
    ".material-symbols-sharp",
    "[class^='fa-']",
    "[class*=' fa-']",
    "[class^='icon-']",
    "[class*=' icon-']",
    "[data-icon]"
  ];
  const HIGH_CHURN_HOSTS = new Set([
    "mail.google.com",
    "docs.google.com",
    "www.youtube.com",
    "youtube.com",
    "chatgpt.com",
    "gemini.google.com",
    "app.slack.com",
    "web.whatsapp.com",
    "web.telegram.org",
    "x.com",
    "www.linkedin.com",
    "discord.com"
  ]);
  const SITE_TEXT_TARGETS = {
    "mail.google.com": [".a3s", "input", "textarea", "[contenteditable]"],
    "docs.google.com": [".kix-lineview-content", ".docs-title-input", "[contenteditable]"],
    "www.youtube.com": ["#video-title", "#description", "#content-text", "input", "textarea"],
    "youtube.com": ["#video-title", "#description", "#content-text", "input", "textarea"],
    "chatgpt.com": ["[data-message-author-role]", "textarea", "[contenteditable]"],
    "gemini.google.com": ["message-content", ".message-content", "textarea", "[contenteditable]"],
    "app.slack.com": ["[data-qa='message_content']", "[contenteditable]"],
    "web.whatsapp.com": ["[data-testid='msg-container']", "[contenteditable]"],
    "web.telegram.org": [".message", "[contenteditable]"],
    "x.com": ["[data-testid='tweetText']", "[contenteditable]"],
    "www.linkedin.com": [".feed-shared-update-v2__description", ".comments-comment-item__main-content", "[contenteditable]"],
    "discord.com": ["[class*='messageContent']", "[contenteditable]"]
  };

  const rootObservers = new Map();
  const styledRoots = new Set();
  const rootSheets = new WeakMap();
  let pendingScanRoots = new WeakSet();
  const pendingElementSync = new Set();
  let preparedElements = new WeakSet();
  // Elements whose host app strips foreign attributes (e.g. Notion editor
  // leaves). They get an inline !important font instead of the marker.
  const inlineElements = new Map();
  let inspectedElements = new WeakSet();
  let scanJobs = [];
  let scheduledWork = null;
  let scheduledWorkKind = null;
  let activeCss = "";
  let activeSelective = false;
  let activeSettings = null;
  let activeExclusionSelector = ALWAYS_EXCLUDED_SELECTOR;
  let refreshSequence = 0;
  let workGeneration = 0;

  function escapeCssUrl(value) {
    return value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
  }

  function buildExclusionSelector(settings) {
    const selectors = [BASE_EXCLUDED_SELECTOR];
    // A Latin font can break icon ligatures, which are usually aria-hidden.
    if (!settings?.arabicScriptOnly || settings?.hasLatinFont) selectors.push(ARIA_HIDDEN_SELECTOR);
    if (settings?.protectCode) selectors.push(...CODE_EXCLUSIONS);
    if (settings?.protectIcons) selectors.push(...ICON_EXCLUSIONS);
    return selectors.join(",");
  }

  function getExclusionSelector(settings = activeSettings) {
    return settings === activeSettings
      ? activeExclusionSelector
      : buildExclusionSelector(settings);
  }

  function exclusionNotSelectors(settings) {
    return getExclusionSelector(settings)
      .split(",")
      .map((selector) => selector.trim())
      .filter(Boolean)
      .map((selector) => `:not(${selector}):not(${selector} *)`)
      .join("");
  }

  function scopedSelector(selector) {
    return `body[${SCOPE_ATTRIBUTE}][${SCOPE_ATTRIBUTE}][${SCOPE_ATTRIBUTE}][${SCOPE_ATTRIBUTE}] ${selector}`;
  }

  function fontFormat(font) {
    return ["woff2", "woff", "truetype", "opentype"].includes(font.format)
      ? ` format("${font.format}")`
      : "";
  }

  function buildCss(font, settings, latinFont = null, faScale = 100) {
    const css = [];
    const exclusions = exclusionNotSelectors(settings);
    const popularTargets = SITE_TEXT_TARGETS[location.hostname] || [];

    if (font) {
      // With a separate Latin font every element is styled (full mode); the
      // Persian face still keeps its Arabic-only range when asked to.
      const selective = Boolean(settings.arabicScriptOnly) && !latinFont;
      const arabicOnlyFace = Boolean(settings.arabicScriptOnly);
      const fallback = selective
        ? `var(${ORIGINAL_FONT_PROPERTY}, sans-serif)`
        : "sans-serif";
      const format = fontFormat(font);
      const sizeAdjust = faScale !== 100 ? `size-adjust: ${faScale}%;` : "";
      const families = latinFont
        ? `"${LATIN_FAMILY}", "${FONT_FAMILY}"`
        : `"${FONT_FAMILY}"`;
      const unicodeRange = arabicOnlyFace
        ? "unicode-range: U+0600-06FF, U+0750-077F, U+0870-089F, U+08A0-08FF, U+200C-200F, U+FB50-FDFF, U+FE70-FEFF, U+10E60-10E7F, U+10EC0-10EFF, U+1EE00-1EEFF;"
        : "";

      css.push(`
@font-face {
  font-family: "${FONT_FAMILY}";
  src: url("${escapeCssUrl(font.dataUrl)}")${format};
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
  ${sizeAdjust}
  ${unicodeRange}
}`);
      if (latinFont) {
        css.push(`
@font-face {
  font-family: "${LATIN_FAMILY}";
  src: url("${escapeCssUrl(latinFont.dataUrl)}")${fontFormat(latinFont)};
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
  unicode-range: ${LATIN_RANGE};
}`);
      }

      if (selective) {
        const marker = `[${READY_ATTRIBUTE}][${READY_ATTRIBUTE}][${READY_ATTRIBUTE}][${READY_ATTRIBUTE}]`;
        css.push(`
${marker} {
  font-family: ${families}, ${fallback} !important;
}

${marker} :is([contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]),
${marker} :is([contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]) *${exclusions} {
  font-family: ${families}, ${fallback} !important;
}

${marker}::before,
${marker}::after,
input${marker}::placeholder,
textarea${marker}::placeholder {
  font-family: ${families}, ${fallback} !important;
}`);
      } else {
        const documentElements = scopedSelector(`*${exclusions}`);
        const shadowElements = `:host([${SCOPE_ATTRIBUTE}]) *${exclusions}`;
        const targetSelectors = popularTargets
          .map((selector) => scopedSelector(selector))
          .join(",\n");
        css.push(`
html[${SCOPE_ATTRIBUTE}],
body[${SCOPE_ATTRIBUTE}],
:host([${SCOPE_ATTRIBUTE}]),
${documentElements},
${shadowElements}${targetSelectors ? `,\n${targetSelectors}` : ""} {
  font-family: ${families}, ${fallback} !important;
}

${documentElements}::before,
${documentElements}::after,
${shadowElements}::before,
${shadowElements}::after,
${scopedSelector("input")}::placeholder,
${scopedSelector("textarea")}::placeholder {
  font-family: ${families}, ${fallback} !important;
}`);
      }
    }

    return css.join("\n");
  }

  function cleanOriginalFontFamily(value) {
    return value
      .replaceAll(`"${FONT_FAMILY}"`, "")
      .replaceAll(FONT_FAMILY, "")
      .replace(/^\s*,|,\s*$/g, "")
      .replace(/,\s*,/g, ",")
      .trim() || "sans-serif";
  }

  function isHTMLElement(value) {
    return value instanceof HTMLElement;
  }

  function isExcludedElement(element) {
    if (!isHTMLElement(element)) return true;
    const selector = getExclusionSelector();
    return element.matches(selector) || Boolean(element.closest(selector));
  }

  function hasArabicText(value) {
    return Boolean(value && ARABIC_SCRIPT_RE.test(value));
  }

  function directText(element) {
    let value = "";
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) value += child.textContent || "";
    }
    return value;
  }

  function elementArabicContent(element) {
    // Password fields are never read; only their placeholder decides the font.
    if (element.matches("input[type='password' i]")) return element.placeholder || "";
    if (element.matches("input, textarea")) {
      return `${element.value || ""} ${element.placeholder || ""}`;
    }
    if (element.matches("select")) {
      return `${element.value || ""} ${directText(element)}`;
    }
    if (element.matches("option")) return element.textContent || "";
    return directText(element);
  }

  function selectiveFontValue(originalFont) {
    return `"${FONT_FAMILY}", ${originalFont}`;
  }

  function applyInlineFont(element) {
    const originalFont = element.style.getPropertyValue(ORIGINAL_FONT_PROPERTY)
      || cleanOriginalFontFamily(getComputedStyle(element).fontFamily);
    if (!inlineElements.has(element)) {
      inlineElements.set(element, {
        value: element.style.getPropertyValue("font-family"),
        priority: element.style.getPropertyPriority("font-family")
      });
    }
    const wanted = selectiveFontValue(originalFont);
    if (
      element.style.getPropertyValue("font-family") !== wanted ||
      element.style.getPropertyPriority("font-family") !== "important"
    ) {
      element.style.setProperty("font-family", wanted, "important");
    }
  }

  function restoreInlineFont(element) {
    const backup = inlineElements.get(element);
    if (!backup) return;
    inlineElements.delete(element);
    if (backup.value) {
      element.style.setProperty("font-family", backup.value, backup.priority);
    } else {
      element.style.removeProperty("font-family");
    }
  }

  function cleanPreparedElement(element) {
    if (!isHTMLElement(element)) return;
    preparedElements.delete(element);
    if (inlineElements.has(element)) {
      restoreInlineFont(element);
      element.style.removeProperty(ORIGINAL_FONT_PROPERTY);
      element.removeAttribute(READY_ATTRIBUTE);
      return;
    }
    if (!element.hasAttribute(READY_ATTRIBUTE)) return;
    element.style.removeProperty(ORIGINAL_FONT_PROPERTY);
    element.removeAttribute(READY_ATTRIBUTE);
  }

  // Topmost element of a rich-text editor (contenteditable host).
  function editingHost(element) {
    if (!element.isContentEditable) return null;
    let host = element;
    while (host.parentElement?.isContentEditable) host = host.parentElement;
    return host;
  }

  // Rich editors (ProseMirror in Google Flow, Slate, Lexical, ...) own every
  // node inside the editable area and revert foreign attribute/style changes,
  // which re-renders the node and loses the font. Never touch nodes inside an
  // editor: mark the editor's non-editable parent instead; CSS then styles
  // the whole editable subtree and the original font is inherited through the
  // custom property.
  function syncEditor(host) {
    const anchor = host.parentElement;
    if (!isHTMLElement(anchor) || isExcludedElement(host)) return;
    // Cheap path for every keystroke/node: once the editor is marked, keep it.
    // The font only covers Arabic-script code points (unicode-range), so a
    // stale marker on an editor without Persian text changes nothing.
    if (
      preparedElements.has(anchor) &&
      (anchor.hasAttribute(READY_ATTRIBUTE) || inlineElements.has(anchor))
    ) {
      return;
    }
    if (!hasArabicText(host.textContent)) {
      cleanPreparedElement(anchor);
      return;
    }
    if (inlineElements.has(anchor)) {
      applyInlineFont(anchor);
      preparedElements.add(anchor);
      return;
    }
    if (preparedElements.has(anchor) && anchor.hasAttribute(READY_ATTRIBUTE)) return;
    const originalFont = cleanOriginalFontFamily(getComputedStyle(host).fontFamily);
    anchor.style.setProperty(ORIGINAL_FONT_PROPERTY, originalFont);
    anchor.setAttribute(READY_ATTRIBUTE, "");
    preparedElements.add(anchor);
  }

  function syncElement(element) {
    if (!activeSelective || !isHTMLElement(element)) {
      cleanPreparedElement(element);
      return;
    }

    const host = editingHost(element);
    if (host) {
      syncEditor(host);
      return;
    }

    if (!hasArabicText(elementArabicContent(element))) {
      cleanPreparedElement(element);
      return;
    }

    if (isExcludedElement(element)) {
      cleanPreparedElement(element);
      return;
    }

    if (inlineElements.has(element)) {
      applyInlineFont(element);
      preparedElements.add(element);
      return;
    }
    if (preparedElements.has(element)) return;
    const originalFont = cleanOriginalFontFamily(getComputedStyle(element).fontFamily);
    element.style.setProperty(ORIGINAL_FONT_PROPERTY, originalFont);
    element.setAttribute(READY_ATTRIBUTE, "");
    preparedElements.add(element);
  }

  function queueElementForSync(element) {
    if (!activeSelective || !isHTMLElement(element)) return;
    pendingElementSync.add(element);
    scheduleWork();
  }

  function setScope(root, enabled) {
    if (root.nodeType === Node.DOCUMENT_NODE) {
      root.documentElement?.toggleAttribute(SCOPE_ATTRIBUTE, enabled);
      root.body?.toggleAttribute(SCOPE_ATTRIBUTE, enabled);
      return;
    }
    root.host?.toggleAttribute?.(SCOPE_ATTRIBUTE, enabled);
  }

  function cleanupPreparedRoot(root) {
    const elements = root.querySelectorAll?.(`[${READY_ATTRIBUTE}]`) || [];
    for (const element of elements) cleanPreparedElement(element);
    if (root.nodeType === Node.ELEMENT_NODE) cleanPreparedElement(root);
  }

  function cleanupInlineElements() {
    for (const element of [...inlineElements.keys()]) {
      try {
        cleanPreparedElement(element);
      } catch (_) {
        inlineElements.delete(element);
      }
    }
  }

  function cancelScheduledWork() {
    if (scheduledWork === null) return;
    if (scheduledWorkKind === "idle" && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(scheduledWork);
    } else {
      clearTimeout(scheduledWork);
    }
    scheduledWork = null;
    scheduledWorkKind = null;
  }

  function clearWorkQueue() {
    cancelScheduledWork();
    scanJobs = [];
    pendingScanRoots = new WeakSet();
    pendingElementSync.clear();
    workGeneration += 1;
    inspectedElements = new WeakSet();
  }

  function removeStyles() {
    document.dispatchEvent(new CustomEvent(SHADOW_BRIDGE_DISABLE));
    clearWorkQueue();

    for (const observer of rootObservers.values()) observer.disconnect();
    rootObservers.clear();

    for (const root of styledRoots) {
      try {
        cleanupPreparedRoot(root);
        setScope(root, false);
        const sheet = rootSheets.get(root);
        if (sheet && "adoptedStyleSheets" in root) {
          root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
            (candidate) => candidate !== sheet
          );
          rootSheets.delete(root);
        } else {
          const container = root.nodeType === Node.DOCUMENT_NODE
            ? root.documentElement
            : root;
          container?.querySelector?.(`style[${STYLE_MARKER}]`)?.remove();
        }
      } catch (_) {
        // A detached document or shadow root no longer needs cleanup.
      }
    }

    cleanupInlineElements();
    styledRoots.clear();
    preparedElements = new WeakSet();
    activeCss = "";
    activeSelective = false;
    activeSettings = null;
    activeExclusionSelector = ALWAYS_EXCLUDED_SELECTOR;
  }

  function isHighChurnPage() {
    return HIGH_CHURN_HOSTS.has(location.hostname);
  }

  function createWalker(startNode) {
    if (startNode.nodeType === Node.TEXT_NODE) return null;
    return document.createTreeWalker(
      startNode,
      NodeFilter.SHOW_ELEMENT,
      {
        acceptNode(node) {
          if (!isHTMLElement(node)) return NodeFilter.FILTER_SKIP;
          return node.matches(getExclusionSelector())
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        }
      }
    );
  }

  function enqueueScan(startNode) {
    if (!activeCss || !startNode || pendingScanRoots.has(startNode)) return;
    if (startNode.nodeType === Node.ELEMENT_NODE && startNode.matches(getExclusionSelector())) {
      return;
    }

    pendingScanRoots.add(startNode);
    scanJobs.push({
      generation: workGeneration,
      pendingRoot: true,
      startNode,
      walker: createWalker(startNode)
    });
    scheduleWork();
  }

  function shouldContinue(deadline, processed) {
    const limit = isHighChurnPage() ? 120 : 280;
    if (processed >= limit) return false;
    if (!deadline) return true;
    return deadline.timeRemaining() > 3 || processed === 0;
  }

  function processElement(element) {
    if (!isHTMLElement(element) || element.matches(getExclusionSelector())) return;

    if (element === document.documentElement || element === document.body) {
      element.toggleAttribute(SCOPE_ATTRIBUTE, true);
    }

    if (element.shadowRoot) styleRoot(element.shadowRoot);
    if (activeSelective && !inspectedElements.has(element)) {
      inspectedElements.add(element);
      syncElement(element);
    }
  }

  function processNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent) return;
      syncElement(parent);
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) processElement(node);
  }

  function nextJobNode(job) {
    if (job.pendingRoot) {
      job.pendingRoot = false;
      return job.startNode;
    }
    return job.walker?.nextNode() || null;
  }

  function pruneDisconnectedInline() {
    for (const element of inlineElements.keys()) {
      if (!element.isConnected) inlineElements.delete(element);
    }
  }

  function processWork(deadline) {
    scheduledWork = null;
    scheduledWorkKind = null;
    let processed = 0;
    if (inlineElements.size > 500) pruneDisconnectedInline();

    while (pendingElementSync.size && shouldContinue(deadline, processed)) {
      const element = pendingElementSync.values().next().value;
      pendingElementSync.delete(element);
      if (element.isConnected) syncElement(element);
      processed += 1;
    }

    while (scanJobs.length && shouldContinue(deadline, processed)) {
      const job = scanJobs[0];
      if (job.generation !== workGeneration) {
        pendingScanRoots.delete(job.startNode);
        scanJobs.shift();
        continue;
      }

      const node = nextJobNode(job);
      if (!node) {
        pendingScanRoots.delete(job.startNode);
        scanJobs.shift();
        continue;
      }

      processNode(node);
      processed += 1;
    }

    if (pendingElementSync.size || scanJobs.length) scheduleWork();
  }

  function scheduleWork() {
    if (scheduledWork !== null || (!pendingElementSync.size && !scanJobs.length)) {
      return;
    }

    if (typeof requestIdleCallback === "function") {
      scheduledWorkKind = "idle";
      scheduledWork = requestIdleCallback(processWork, {
        timeout: isHighChurnPage() ? 120 : 220
      });
      return;
    }

    scheduledWorkKind = "timeout";
    scheduledWork = setTimeout(() => processWork(null), 16);
  }

  function observeRoot(root) {
    if (rootObservers.has(root)) return;

    const observer = new MutationObserver((mutations) => {
      if (!activeCss) return;

      for (const mutation of mutations) {
        if (mutation.type === "attributes") {
          // The host app removed Fontak's marker: switch this element to the
          // inline fallback once instead of re-adding the attribute (which
          // would fight the app's own DOM reconciliation forever).
          const target = mutation.target;
          if (
            activeSelective &&
            preparedElements.has(target) &&
            !inlineElements.has(target) &&
            !target.hasAttribute(READY_ATTRIBUTE)
          ) {
            applyInlineFont(target);
          }
          continue;
        }

        if (mutation.type === "characterData") {
          queueElementForSync(mutation.target.parentElement);
          continue;
        }

        if (mutation.type !== "childList") continue;
        if (activeSelective && mutation.target instanceof HTMLElement) {
          queueElementForSync(mutation.target);
        }
        for (const node of mutation.addedNodes) {
          enqueueScan(node);
          if (IS_TOP_FRAME && mayContainFrame(node)) scheduleFrameReport();
        }
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: activeSelective,
      ...(activeSelective
        ? { attributes: true, attributeFilter: [READY_ATTRIBUTE], attributeOldValue: false }
        : {})
    });
    rootObservers.set(root, observer);
  }

  function styleRoot(root) {
    if (!activeCss || !root || styledRoots.has(root)) return;
    setScope(root, true);

    if ("adoptedStyleSheets" in root && typeof CSSStyleSheet !== "undefined") {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(activeCss);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      rootSheets.set(root, sheet);
    } else {
      const container = root.nodeType === Node.DOCUMENT_NODE
        ? root.documentElement
        : root;
      if (!container?.appendChild) return;
      const style = document.createElement("style");
      style.setAttribute(STYLE_MARKER, "");
      style.textContent = activeCss;
      container.appendChild(style);
    }

    styledRoots.add(root);
    observeRoot(root);
    enqueueScan(root.nodeType === Node.DOCUMENT_NODE ? root.documentElement : root);
  }

  // Cross-origin iframes (e.g. muse.ai chat "pages") need their own access
  // and scripts. Only the top frame reports them; the background decides.
  const IS_TOP_FRAME = (() => {
    try {
      return window.top === window;
    } catch (_) {
      return false;
    }
  })();
  const reportedFrameOrigins = new Set();
  let frameReportTimer = null;

  function collectFrameOrigins() {
    const origins = new Set();
    for (const frame of document.querySelectorAll("iframe[src], frame[src]")) {
      try {
        const url = new URL(frame.src, location.href);
        if (!["http:", "https:"].includes(url.protocol)) continue;
        if (url.origin !== location.origin) origins.add(url.origin);
      } catch (_) {
        // Ignore malformed frame URLs.
      }
    }
    return origins;
  }

  function reportFrameOrigins() {
    frameReportTimer = null;
    if (!IS_TOP_FRAME || !activeCss) return;
    const fresh = [...collectFrameOrigins()].filter(
      (origin) => !reportedFrameOrigins.has(origin)
    );
    if (!fresh.length) return;
    for (const origin of fresh) reportedFrameOrigins.add(origin);
    chrome.runtime.sendMessage({ type: "FONTAK_FRAME_ORIGINS", origins: fresh })
      .catch(() => {});
  }

  function scheduleFrameReport() {
    if (!IS_TOP_FRAME || frameReportTimer !== null) return;
    frameReportTimer = setTimeout(reportFrameOrigins, 400);
  }

  function mayContainFrame(node) {
    return node.nodeType === Node.ELEMENT_NODE &&
      (node.tagName === "IFRAME" || node.tagName === "FRAME" ||
        Boolean(node.firstElementChild && node.querySelector("iframe, frame")));
  }

  function handleEditableInput(event) {
    if (!activeSelective) return;
    const target = event.target;
    if (isHTMLElement(target)) queueElementForSync(target);
  }

  // ───────── Smart direction (Option+R) ─────────
  // Only the nearest text block around Persian/Arabic text turns RTL; layout
  // containers, code and English-only blocks keep their direction. Even one
  // Persian word is enough. `unicode-bidi: plaintext` keeps English word order
  // in mixed blocks while the block itself is right aligned.
  const DIR_ATTR = "data-fontak-dir";
  const KEEP_ATTR = "data-fontak-keep";
  const FX_ATTR = "data-fontak-fx";
  const DIR_ROOT_ATTR = "data-fontak-rtl";
  const KEEP_DIR_PROP = "--fontak-keep-dir";
  const KEEP_ALIGN_PROP = "--fontak-keep-align";
  const DIR_SKIP_SELECTOR = [
    "script", "style", "noscript", "template", "textarea", "input", "select", "option",
    "pre", "code", "kbd", "samp", "svg", "math", "canvas", "fontak-fx",
    "[contenteditable]:not([contenteditable='false'])"
  ].join(",");
  const TEXT_BLOCK_DISPLAYS = new Set([
    "block", "list-item", "table-cell", "table-caption", "flow-root", "inline-block"
  ]);
  const PASS_THROUGH_DISPLAYS = new Set(["inline", "contents"]);
  const MAX_BLOCK_ELEMENTS = 400;
  const MATRIX_MAX_BLOCKS = 40;
  const MATRIX_MAX_CHARS = 1600;
  const MAX_SCAN_TEXT_NODES = 6000;
  const DIR_CSS = `
[${DIR_ATTR}][${DIR_ATTR}][${DIR_ATTR}] {
  direction: rtl !important;
  unicode-bidi: plaintext !important;
}
[${DIR_ATTR}="r"][${DIR_ATTR}="r"][${DIR_ATTR}="r"] {
  text-align: right !important;
}
[${KEEP_ATTR}][${KEEP_ATTR}][${KEEP_ATTR}] {
  direction: var(${KEEP_DIR_PROP}) !important;
  text-align: var(${KEEP_ALIGN_PROP}) !important;
}
html[${DIR_ROOT_ATTR}] :is(textarea, input:not([type]), input[type="text" i], input[type="search" i]),
html[${DIR_ROOT_ATTR}] [contenteditable]:not([contenteditable="false"]),
html[${DIR_ROOT_ATTR}] [contenteditable]:not([contenteditable="false"]) :is(p, div, li, blockquote, h1, h2, h3, h4, h5, h6) {
  unicode-bidi: plaintext !important;
  text-align: start !important;
}
[${FX_ATTR}], [${FX_ATTR}] * {
  transition: color .45s ease, text-shadow .45s ease !important;
}
[${FX_ATTR}="matrix"], [${FX_ATTR}="matrix"] * {
  color: #19c463 !important;
  text-shadow: 0 0 10px rgb(25 196 99 / .55) !important;
}`;

  let dirSheet = null;
  let dirBaseDirection = "original";
  let dirOverride = null;
  let appliedDirection = "original";
  let dirBusy = false;
  let queuedDirection = null;
  const markedBlocks = new Set();
  const keptElements = new Set();
  let dirObserver = null;
  let dirPendingNodes = new Set();
  let dirFlushTimer = null;

  function ensureDirSheet() {
    if (dirSheet) return;
    try {
      dirSheet = new CSSStyleSheet();
      dirSheet.replaceSync(DIR_CSS);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, dirSheet];
    } catch (_) {
      const style = document.createElement("style");
      style.setAttribute("data-fontak-direction", "");
      style.textContent = DIR_CSS;
      (document.head || document.documentElement).appendChild(style);
      dirSheet = style;
    }
  }

  function whenBodyReady() {
    if (document.body && document.readyState !== "loading") return Promise.resolve();
    return new Promise((resolve) => {
      document.addEventListener("DOMContentLoaded", () => resolve(), { once: true });
    });
  }

  function textBlockFor(node, displays) {
    let element = node.parentElement;
    while (element && element !== document.body && element !== document.documentElement) {
      let display = displays.get(element);
      if (display === undefined) {
        display = getComputedStyle(element).display;
        displays.set(element, display);
      }
      if (TEXT_BLOCK_DISPLAYS.has(display)) return element;
      // Flex/grid/table containers would reorder their items: leave them.
      if (!PASS_THROUGH_DISPLAYS.has(display) && !display.startsWith("ruby")) return null;
      element = element.parentElement;
    }
    return null;
  }

  function collectDirectionTargets(root, limit = MAX_SCAN_TEXT_NODES) {
    const blocks = new Set();
    if (!root) return blocks;
    const displays = new Map();
    const skipped = new Map();
    const isSkipped = (element) => {
      let value = skipped.get(element);
      if (value === undefined) {
        value = Boolean(element.closest(DIR_SKIP_SELECTOR));
        skipped.set(element, value);
      }
      return value;
    };
    const consider = (textNode) => {
      const parent = textNode.parentElement;
      if (!parent || isSkipped(parent)) return;
      const block = textBlockFor(textNode, displays);
      if (!block || blocks.has(block) || isSkipped(block)) return;
      if (block.getElementsByTagName("*").length > MAX_BLOCK_ELEMENTS) return;
      blocks.add(block);
    };
    if (root.nodeType === Node.TEXT_NODE) {
      if (hasArabicText(root.data)) consider(root);
      return blocks;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => hasArabicText(node.data)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP
    });
    let node;
    let seen = 0;
    while ((node = walker.nextNode()) && seen < limit) {
      seen += 1;
      consider(node);
    }
    return blocks;
  }

  // Read phase: decide everything before any write so the page lays out once.
  function planBlocks(blocks) {
    const plans = [];
    for (const block of blocks) {
      if (block.hasAttribute(DIR_ATTR)) continue;
      const style = getComputedStyle(block);
      const keeps = [];
      // Nested non-inline boxes inherit direction/alignment: pin their own.
      for (const child of block.getElementsByTagName("*")) {
        if (blocks.has(child) || child.hasAttribute(DIR_ATTR) || child.hasAttribute(KEEP_ATTR)) continue;
        const childStyle = getComputedStyle(child);
        if (PASS_THROUGH_DISPLAYS.has(childStyle.display) || childStyle.display === "none") continue;
        keeps.push([child, childStyle.direction, childStyle.textAlign]);
      }
      plans.push({
        block,
        align: /center/.test(style.textAlign) ? "c" : "r",
        keeps
      });
    }
    return plans;
  }

  function applyPlan(plan) {
    if (!plan.block.isConnected) return;
    for (const [child, direction, align] of plan.keeps) {
      child.style.setProperty(KEEP_DIR_PROP, direction);
      child.style.setProperty(KEEP_ALIGN_PROP, align);
      child.setAttribute(KEEP_ATTR, "");
      keptElements.add(child);
    }
    plan.block.setAttribute(DIR_ATTR, plan.align);
    markedBlocks.add(plan.block);
  }

  function restoreBlock(block) {
    block.removeAttribute(DIR_ATTR);
    markedBlocks.delete(block);
    for (const child of block.querySelectorAll(`[${KEEP_ATTR}]`)) {
      child.removeAttribute(KEEP_ATTR);
      child.style.removeProperty(KEEP_DIR_PROP);
      child.style.removeProperty(KEEP_ALIGN_PROP);
      keptElements.delete(child);
    }
  }

  function restoreAllBlocks() {
    for (const block of [...markedBlocks]) restoreBlock(block);
    for (const child of keptElements) {
      child.removeAttribute(KEEP_ATTR);
      child.style.removeProperty(KEEP_DIR_PROP);
      child.style.removeProperty(KEEP_ALIGN_PROP);
    }
    keptElements.clear();
  }

  function inViewport(rect) {
    return rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  }

  // ── on-page overlay (glass bar + toast), isolated in a closed shadow root
  let fxHost = null;
  let fxRoot = null;
  let toastTimer = null;

  // Fontak's own UI font for the toast. Shadow roots ignore @font-face, so
  // the face is registered on the page under a private family name.
  const UI_FONT_FAMILY = "__FontakUI__";
  let uiFontPromise = null;
  function loadUiFont() {
    if (!uiFontPromise) {
      uiFontPromise = (async () => {
        try {
          const face = new FontFace(
            UI_FONT_FAMILY,
            `url("${chrome.runtime.getURL("assets/DastkhatBar-Variable.woff2")}")`,
            { weight: "100 900", display: "block" }
          );
          await face.load();
          document.fonts.add(face);
        } catch (_) {
          // Fall back to system fonts.
        }
      })();
    }
    return uiFontPromise;
  }

  function ensureFxRoot() {
    if (fxRoot && fxHost?.isConnected) return fxRoot;
    fxHost = document.createElement("fontak-fx");
    fxHost.style.cssText = "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; contain: strict;";
    fxRoot = fxHost.attachShadow({ mode: "closed" });
    fxRoot.innerHTML = `<style>
.glass {
  position: fixed; left: 0; right: 0; top: 0; height: 140px;
  transform: translateY(-160px); will-change: transform;
  backdrop-filter: blur(7px) saturate(1.7) brightness(1.06);
  -webkit-backdrop-filter: blur(7px) saturate(1.7) brightness(1.06);
  background: linear-gradient(180deg, rgb(255 255 255 / 0), rgb(255 255 255 / .16) 70%, rgb(217 255 115 / .34));
  border-bottom: 2px solid #d9ff73;
  box-shadow: 0 14px 40px -6px rgb(217 255 115 / .85), inset 0 -18px 30px -18px rgb(255 255 255 / .85);
}
.toast {
  position: fixed; left: 50%; bottom: 26px; transform: translate(-50%, 18px);
  display: flex; align-items: center; gap: 10px; direction: rtl;
  padding: 10px 16px 10px 12px; border-radius: 99px;
  background: #17223b; color: #fff9ee; opacity: 0;
  font: 600 13px/1.4 "__FontakUI__", system-ui, -apple-system, "Geeza Pro", Tahoma, sans-serif;
  box-shadow: 0 10px 30px rgb(10 15 30 / 35%);
  transition: opacity .25s ease, transform .25s ease;
}
.toast.on { opacity: 1; transform: translate(-50%, 0); }
.toast b { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #d9ff73; color: #17223b; font-size: 12px; }
</style><div class="toast"><b>✓</b><span></span></div>`;
    document.documentElement.appendChild(fxHost);
    return fxRoot;
  }

  async function showToast(text) {
    await Promise.race([loadUiFont(), new Promise((resolve) => setTimeout(resolve, 400))]);
    const root = ensureFxRoot();
    const toast = root.querySelector(".toast");
    toast.querySelector("span").textContent = text;
    toast.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("on");
      toastTimer = setTimeout(() => {
        if (!root.querySelector(".glass")) fxHost?.remove();
        fxHost = null;
        fxRoot = null;
      }, 400);
    }, 1900);
  }

  function glassEffect(items, flip) {
    return new Promise((resolve) => {
      const root = ensureFxRoot();
      const bar = document.createElement("div");
      bar.className = "glass";
      root.appendChild(bar);
      const height = 140;
      const duration = 1100;
      const start = performance.now();
      const pending = [];
      for (const item of items) {
        const rect = item.block.getBoundingClientRect();
        if (rect.bottom < 0) flip(item);
        else pending.push({ item, at: rect.top + Math.min(rect.height, 28) / 2 });
      }
      pending.sort((a, b) => a.at - b.at);
      const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      const frame = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const y = -height + ease(progress) * (innerHeight + height * 2);
        bar.style.transform = `translateY(${y}px)`;
        const edge = y + height;
        while (pending.length && pending[0].at <= edge) flip(pending.shift().item);
        if (progress < 1) {
          requestAnimationFrame(frame);
          return;
        }
        for (const entry of pending) flip(entry.item);
        bar.remove();
        resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  const MATRIX_ARABIC = "ابپتثجچحخدسشصطعغفقکگلمنهی";
  const MATRIX_PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  const MATRIX_LATIN = "ABCDEFHKMNRSTXZabcdefhkmnrstxz";
  const MATRIX_DIGITS = "0123456789";
  const pickChar = (set) => set[(Math.random() * set.length) | 0];

  // Each character is replaced inside its own script, so the bidi order and
  // the RTL/LTR decision never jump while the text is scrambled.
  function scrambleChar(char) {
    if (/[۰-۹٠-٩]/.test(char)) return pickChar(MATRIX_PERSIAN_DIGITS);
    if (ARABIC_SCRIPT_RE.test(char)) return pickChar(MATRIX_ARABIC);
    if (/[A-Za-z]/.test(char)) return pickChar(MATRIX_LATIN);
    if (/[0-9]/.test(char)) return pickChar(MATRIX_DIGITS);
    return char;
  }

  function matrixTextNodes(block) {
    const nodes = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => !node.data.trim() || node.parentElement?.closest(DIR_SKIP_SELECTOR)
        ? NodeFilter.FILTER_SKIP
        : NodeFilter.FILTER_ACCEPT
    });
    let node;
    while ((node = walker.nextNode())) nodes.push(node);
    return nodes;
  }

  function matrixBlock(item, flip, delay) {
    return new Promise((resolve) => setTimeout(() => {
      const block = item.block;
      if (!block.isConnected) {
        flip(item);
        resolve();
        return;
      }
      const nodes = matrixTextNodes(block).map((node) => ({
        node,
        original: node.data,
        chars: [...node.data],
        written: node.data,
        live: true
      }));
      const total = nodes.reduce((sum, entry) => sum + entry.chars.length, 0);
      const previousMinHeight = block.style.getPropertyValue("min-height");
      const previousPriority = block.style.getPropertyPriority("min-height");
      block.style.setProperty("min-height", `${block.getBoundingClientRect().height}px`);
      block.setAttribute(FX_ATTR, "matrix");
      const scramble = 260;
      const resolveTime = Math.min(900, 280 + total * 6);
      const start = performance.now();
      let flipped = false;
      let lastPaint = 0;
      const frame = (now) => {
        const elapsed = now - start;
        if (!flipped && elapsed >= scramble) {
          flip(item);
          flipped = true;
        }
        const done = elapsed >= scramble + resolveTime;
        if (now - lastPaint > 45 || done) {
          lastPaint = now;
          const revealed = elapsed < scramble
            ? 0
            : Math.floor(((elapsed - scramble) / resolveTime) * total);
          let index = 0;
          for (const entry of nodes) {
            // The page changed this text itself (streaming, React): let go.
            if (!entry.live || entry.node.data !== entry.written) {
              entry.live = false;
              index += entry.chars.length;
              continue;
            }
            let text = "";
            for (const char of entry.chars) {
              text += done || index < revealed ? char : scrambleChar(char);
              index += 1;
            }
            if (done) text = entry.original;
            if (text !== entry.node.data) entry.node.data = text;
            entry.written = text;
          }
        }
        if (!done) {
          requestAnimationFrame(frame);
          return;
        }
        if (previousMinHeight) block.style.setProperty("min-height", previousMinHeight, previousPriority);
        else block.style.removeProperty("min-height");
        block.setAttribute(FX_ATTR, "out");
        setTimeout(() => {
          if (block.getAttribute(FX_ATTR) === "out") block.removeAttribute(FX_ATTR);
        }, 500);
        resolve();
      };
      requestAnimationFrame(frame);
    }, delay));
  }

  function matrixEffect(items, flip) {
    const visible = [];
    for (const item of items) {
      const rect = item.block.getBoundingClientRect();
      const length = item.block.textContent.length;
      if (visible.length < MATRIX_MAX_BLOCKS && inViewport(rect) && length <= MATRIX_MAX_CHARS) {
        visible.push({ item, top: rect.top });
      } else {
        flip(item);
      }
    }
    visible.sort((a, b) => a.top - b.top);
    const step = Math.min(110, 1200 / Math.max(visible.length, 1));
    return Promise.all(visible.map((entry, index) => matrixBlock(entry.item, flip, index * step)));
  }

  function prefersReducedMotion() {
    try {
      return matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_) {
      return false;
    }
  }

  function pruneDirectionMarks() {
    for (const block of markedBlocks) if (!block.isConnected) markedBlocks.delete(block);
    for (const child of keptElements) if (!child.isConnected) keptElements.delete(child);
  }

  async function applyDirection(direction, options = {}) {
    if (dirBusy) {
      queuedDirection = [direction, options];
      return;
    }
    if (direction === appliedDirection) {
      if (options.toast && IS_TOP_FRAME) {
        showToast(direction === "rtl" ? "راست چین هوشمند روشن است" : "حالت اصلی سایت");
      }
      return;
    }
    dirBusy = true;
    try {
      await whenBodyReady();
      ensureDirSheet();
      const toRtl = direction === "rtl";
      let items;
      if (toRtl) {
        stopDirectionObserver();
        items = planBlocks(collectDirectionTargets(document.body));
        document.documentElement.setAttribute(DIR_ROOT_ATTR, "");
      } else {
        pruneDirectionMarks();
        items = [...markedBlocks].map((block) => ({ block }));
      }
      const flip = toRtl ? applyPlan : (item) => restoreBlock(item.block);
      let effect = options.animate ? options.effect : "none";
      if (prefersReducedMotion()) effect = "none";
      if (effect === "glass" && !IS_TOP_FRAME) effect = "none";
      if (effect === "glass") await glassEffect(items, flip);
      else if (effect === "matrix") await matrixEffect(items, flip);
      else items.forEach(flip);

      appliedDirection = direction;
      if (toRtl) {
        startDirectionObserver();
      } else {
        restoreAllBlocks();
        document.documentElement.removeAttribute(DIR_ROOT_ATTR);
      }
      if (options.toast && IS_TOP_FRAME) {
        const count = toPersianDigits(items.length);
        showToast(toRtl
          ? items.length ? `راست چین شد · ${count} بلوک` : "متن فارسی در این صفحه پیدا نشد"
          : "برگشت به حالت اصلی سایت");
      }
    } finally {
      dirBusy = false;
      if (queuedDirection) {
        const [next, nextOptions] = queuedDirection;
        queuedDirection = null;
        applyDirection(next, nextOptions);
      }
    }
  }

  function toPersianDigits(value) {
    return String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[digit]);
  }

  function startDirectionObserver() {
    if (dirObserver || !document.documentElement) return;
    dirObserver = new MutationObserver((mutations) => {
      if (dirBusy || appliedDirection !== "rtl") return;
      for (const mutation of mutations) {
        if (mutation.type === "characterData") dirPendingNodes.add(mutation.target);
        else for (const node of mutation.addedNodes) dirPendingNodes.add(node);
      }
      if (dirPendingNodes.size && dirFlushTimer === null) {
        dirFlushTimer = setTimeout(flushDirectionPending, 300);
      }
    });
    dirObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function stopDirectionObserver() {
    dirObserver?.disconnect();
    dirObserver = null;
    clearTimeout(dirFlushTimer);
    dirFlushTimer = null;
    dirPendingNodes = new Set();
  }

  function flushDirectionPending() {
    dirFlushTimer = null;
    if (appliedDirection !== "rtl" || dirBusy) return;
    const nodes = [...dirPendingNodes];
    dirPendingNodes = new Set();
    const blocks = new Set();
    for (const node of nodes) {
      if (!node.isConnected) continue;
      if (node.nodeType !== Node.TEXT_NODE && node.nodeType !== Node.ELEMENT_NODE) continue;
      for (const block of collectDirectionTargets(node, 1500)) blocks.add(block);
    }
    pruneDirectionMarks();
    if (blocks.size) planBlocks(blocks).forEach(applyPlan);
  }

  function wantedDirection() {
    return dirOverride || dirBaseDirection;
  }

  function syncBaseDirection(direction) {
    dirBaseDirection = direction === "rtl" ? "rtl" : "original";
    if (wantedDirection() !== appliedDirection) {
      applyDirection(wantedDirection(), { animate: false });
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender?.id !== chrome.runtime.id) return false;
    if (message?.type === "FONTAK_PING") {
      if (!IS_TOP_FRAME) return false;
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === "FONTAK_GET_DIR") {
      if (!IS_TOP_FRAME) return false;
      sendResponse({ dir: wantedDirection() });
      return false;
    }
    if (message?.type === "FONTAK_SET_DIR") {
      dirOverride = message.dir === "rtl" ? "rtl" : "original";
      applyDirection(dirOverride, {
        animate: true,
        effect: ["glass", "matrix", "none"].includes(message.effect) ? message.effect : "glass",
        toast: message.toast !== false
      });
      if (IS_TOP_FRAME) sendResponse({ ok: true });
      return false;
    }
    return false;
  });

  async function refresh() {
    const sequence = ++refreshSequence;

    try {
      const payload = await chrome.runtime.sendMessage({ type: "PFE_GET_FONT" });
      if (sequence !== refreshSequence) return;

      syncBaseDirection(payload?.enabled ? payload.direction : "original");
      if (!payload?.enabled) {
        removeStyles();
        return;
      }

      removeStyles();
      activeSettings = { ...payload.settings, hasLatinFont: Boolean(payload.enFont) };
      activeExclusionSelector = buildExclusionSelector(activeSettings);
      activeSelective = Boolean(payload.font && payload.settings.arabicScriptOnly && !payload.enFont);
      activeCss = buildCss(
        payload.font || null,
        activeSettings,
        payload.enFont || null,
        Number(payload.faScale) || 100
      );
      if (!activeCss) return;

      document.dispatchEvent(new CustomEvent(SHADOW_BRIDGE_ENABLE));
      styleRoot(document);
      scheduleFrameReport();
    } catch (_) {
      removeStyles();
    }
  }

  document.addEventListener(
    SHADOW_EVENT,
    (event) => {
      if (activeCss && event.target?.shadowRoot) styleRoot(event.target.shadowRoot);
    },
    true
  );
  document.addEventListener("input", handleEditableInput, true);
  document.addEventListener("change", handleEditableInput, true);
  document.addEventListener("compositionend", handleEditableInput, true);

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (
      areaName === "local" &&
      [
        "enabled",
        "siteRules",
        "permissionRevision",
        "fontLibraryRevision",
        "protectIcons",
        "protectCode",
        "arabicScriptOnly"
      ].some((key) => key in changes)
    ) {
      refresh();
    }
  });

  refresh();
})();