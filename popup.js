const DB_NAME = "persian-font-everywhere";
const DB_VERSION = 1;
const STORE_NAME = "fonts";
const LEGACY_FONT_KEY = "active-font";
const MAX_FONT_SIZE = 10 * 1024 * 1024;
const ALL_SITE_PATTERNS = ["https://*/*", "http://*/*"];
const BUILTIN_FONT_ID = "fontak-vazirmatn";
const BUILTIN_FONTS = [
  {
    path: "assets/Vazirmatn-Regular.woff2",
    meta: {
      id: BUILTIN_FONT_ID,
      name: "وزیرمتن",
      fileName: "Vazirmatn-Regular.woff2",
      size: 50684,
      format: "woff2",
      updatedAt: 0,
      builtIn: true
    }
  },
  {
    path: "assets/DastkhatBar-Variable.woff2",
    meta: {
      id: "fontak-dastkhat-bar",
      name: "دستخط",
      fileName: "DastkhatBar-Variable.woff2",
      size: 150768,
      format: "woff2",
      updatedAt: 0,
      builtIn: true
    }
  }
];
const DIR_EFFECTS = ["glass", "matrix", "none"];
const THEMES = ["auto", "light", "dark"];
const THEME_CACHE_KEY = "fontak-theme";

const FONT_TYPES = {
  woff2: { mime: "font/woff2", format: "woff2" },
  woff: { mime: "font/woff", format: "woff" },
  ttf: { mime: "font/ttf", format: "truetype" },
  otf: { mime: "font/otf", format: "opentype" }
};

const $ = (selector) => document.querySelector(selector);
const elements = {
  themeButton: $("#themeButton"),
  settingsButton: $("#settingsButton"),
  pausedNote: $("#pausedNote"),
  resume: $("#resume"),
  restrictedSite: $("#restrictedSite"),
  siteContent: $("#siteContent"),
  siteInitial: $("#siteInitial"),
  siteHost: $("#siteHost"),
  scope: $("#scope"),
  sitePower: $("#sitePower"),
  siteHint: $("#siteHint"),
  faTiles: $("#faTiles"),
  faScale: $("#faScale"),
  faScaleOut: $("#faScaleOut"),
  enTiles: $("#enTiles"),
  dirState: $("#dirState"),
  dirSeg: $("#dirSeg"),
  fxPicker: $("#fxPicker"),
  reducedNote: $("#reducedNote"),
  shortcutKeys: $("#shortcutKeys"),
  changeKey: $("#changeKey"),
  status: $("#status"),
  statusText: $("#statusText"),
  undo: $("#undo"),
  openLibrary: $("#openLibrary"),
  openSites: $("#openSites"),
  openSettings: $("#openSettings"),
  fontCount: $("#fontCount"),
  ruleCount: $("#ruleCount"),
  scrim: $("#scrim"),
  settingsSheet: $("#settingsSheet"),
  librarySheet: $("#librarySheet"),
  sitesSheet: $("#sitesSheet"),
  themeSeg: $("#themeSeg"),
  enabled: $("#enabled"),
  showToast: $("#showToast"),
  arabicScriptOnly: $("#arabicScriptOnly"),
  protectIcons: $("#protectIcons"),
  protectCode: $("#protectCode"),
  allSitesAccess: $("#allSitesAccess"),
  pickFont: $("#pickFont"),
  fontFile: $("#fontFile"),
  fontList: $("#fontList"),
  ruleList: $("#ruleList"),
  emptyRules: $("#emptyRules")
};

let state = null;
let currentPage = null;
let allSitesAccess = false;
let tabDirection = "original";
let statusTimer = null;
let undoAction = null;
const selection = { fontId: null, enFontId: null, faScale: 100, scope: "site" };
const previewFamilies = new Map();
const previewObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const glyph = entry.target;
    previewObserver.unobserve(glyph);
    loadPreviewFont(glyph.dataset.previewFont)
      .then((family) => {
        if (family) glyph.style.fontFamily = `"${family}", "Dastkhat Bar", sans-serif`;
      })
      .catch(() => {});
  }
});

// Apply the cached theme before the first paint.
applyTheme(localStorage.getItem(THEME_CACHE_KEY) || "auto");

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getFontRecord(fontId) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(fontId);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
    transaction.onabort = () => database.close();
  });
}

async function putFontRecord(font) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(font);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => database.close();
  });
}

async function deleteFontRecord(fontId) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(fontId);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => database.close();
  });
}

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${toPersianNumber(Math.ceil(bytes / 1024))} کیلوبایت`;
  return `${toPersianNumber((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
}

function toPersianNumber(value) {
  return String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[digit]);
}

function setStatus(message, isError = false, undo = null) {
  clearTimeout(statusTimer);
  undoAction = undo;
  elements.statusText.textContent = message;
  elements.undo.hidden = !undo;
  elements.status.classList.toggle("error", isError);
  elements.status.hidden = !message;
  if (!message) return;
  statusTimer = setTimeout(() => {
    elements.status.hidden = true;
    undoAction = null;
  }, undo || isError ? 6000 : 3500);
}

function normalizePage(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return {
      origin: url.origin,
      hostname: url.hostname,
      path: url.pathname || "/",
      pageKey: `${url.origin}${url.pathname || "/"}`,
      siteKey: url.origin
    };
  } catch (_) {
    return null;
  }
}

function findMatchingRule() {
  if (!currentPage) return null;
  return state.siteRules.find(
    (rule) => rule.matchType === "page" && rule.value === currentPage.pageKey
  ) || state.siteRules.find(
    (rule) =>
      rule.matchType === "site" &&
      (rule.value === currentPage.siteKey || rule.value === currentPage.hostname)
  ) || null;
}

function siteReady() {
  return Boolean(findMatchingRule() && currentPage?.permissionGranted);
}

function ruleOrigin(rule) {
  try {
    if (rule.matchType === "page") return new URL(rule.value).origin;
    if (rule.value.startsWith("http://") || rule.value.startsWith("https://")) {
      return new URL(rule.value).origin;
    }
  } catch (_) {
    return null;
  }
  return null;
}

function hasRuleForOrigin(origin) {
  return state.siteRules.some((rule) => ruleOrigin(rule) === origin);
}

async function disableOriginIfUnused(origin) {
  if (!origin || hasRuleForOrigin(origin)) return;
  await chrome.runtime.sendMessage({ type: "FONTAK_DISABLE_ORIGIN", origin });
}

async function migrateLegacyFont() {
  const legacyState = await chrome.storage.local.get({
    fonts: [],
    fontMeta: null,
    defaultFontId: null
  });
  if (legacyState.fonts.length || !legacyState.fontMeta) return;

  const legacyFont = await getFontRecord(LEGACY_FONT_KEY);
  if (!legacyFont?.dataUrl) return;

  const id = `font-${crypto.randomUUID()}`;
  const meta = { ...legacyState.fontMeta, id };
  await putFontRecord({ ...legacyFont, ...meta, id });
  await deleteFontRecord(LEGACY_FONT_KEY);
  await chrome.storage.local.set({
    fonts: [meta],
    defaultFontId: id,
    fontLibraryRevision: Date.now()
  });
  await chrome.storage.local.remove(["fontMeta", "fontRevision"]);
}

async function ensureBuiltinFont() {
  const saved = await chrome.storage.local.get({
    fonts: [],
    defaultFontId: null,
    fontLibraryRevision: 0
  });
  let fonts = [...saved.fonts];
  let changed = false;

  for (const [index, builtin] of BUILTIN_FONTS.entries()) {
    const record = await getFontRecord(builtin.meta.id);
    if (!record?.dataUrl) {
      const response = await fetch(chrome.runtime.getURL(builtin.path));
      if (!response.ok) throw new Error(`Bundled font is unavailable: ${builtin.path}`);
      const blob = await response.blob();
      const dataUrl = await readAsDataUrl(blob);
      await putFontRecord({ ...builtin.meta, size: blob.size, dataUrl });
      changed = true;
    }
    const existing = fonts.find((font) => font.id === builtin.meta.id);
    if (!existing) {
      fonts.splice(Math.min(index, fonts.length), 0, builtin.meta);
      changed = true;
    } else if (!existing.builtIn || existing.size !== builtin.meta.size) {
      fonts = fonts.map((font) => font.id === builtin.meta.id ? { ...font, ...builtin.meta } : font);
      changed = true;
    }
  }

  const defaultFontId = saved.defaultFontId || BUILTIN_FONT_ID;
  if (changed || defaultFontId !== saved.defaultFontId) {
    await chrome.storage.local.set({
      fonts,
      defaultFontId,
      fontLibraryRevision: Date.now()
    });
  }
}

async function loadState() {
  state = await chrome.storage.local.get({
    enabled: true,
    fonts: [],
    defaultFontId: null,
    siteRules: [],
    fontLibraryRevision: 0,
    protectIcons: true,
    protectCode: true,
    arabicScriptOnly: false,
    dirEffect: "glass",
    showToast: true,
    theme: "auto"
  });
  if (!DIR_EFFECTS.includes(state.dirEffect)) state.dirEffect = "glass";
  if (!THEMES.includes(state.theme)) state.theme = "auto";
}

async function loadCurrentPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentPage = normalizePage(tab?.url || "");
  if (!currentPage) return;
  currentPage.tabId = tab.id;
  currentPage.permissionGranted = await chrome.permissions.contains({
    origins: [`${currentPage.origin}/*`]
  });
  currentPage.frameOrigins = await discoverFrameOrigins(tab.id, currentPage.origin);
}

async function loadTabDirection() {
  if (!currentPage) return;
  const response = await chrome.runtime.sendMessage({
    type: "FONTAK_GET_TAB_DIR",
    tabId: currentPage.tabId
  }).catch(() => null);
  tabDirection = response?.dir === "rtl" ? "rtl" : "original";
}

function frameOriginList(values, pageOrigin) {
  const origins = new Set();
  for (const value of values) {
    try {
      const url = new URL(value);
      if (["http:", "https:"].includes(url.protocol) && url.origin !== pageOrigin) {
        origins.add(url.origin);
      }
    } catch (_) {
      // Ignore malformed frame URLs.
    }
  }
  return [...origins].slice(0, 12);
}

// Cross-origin iframes on the page (e.g. muse.ai chat "pages"). Saving a rule
// asks for their access too, so they keep the font after a reload.
async function discoverFrameOrigins(tabId, pageOrigin) {
  const found = [];
  const { seenFrameOrigins } = await chrome.storage.local.get({ seenFrameOrigins: {} });
  found.push(...(seenFrameOrigins?.[pageOrigin] || []));
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => [
        location.href,
        ...[...document.querySelectorAll("iframe[src], frame[src]")].map((frame) => frame.src)
      ]
    });
    for (const result of results || []) found.push(...(result.result || []));
  } catch (_) {
    // No access to the tab yet; stored reports still count.
  }
  return frameOriginList(found, pageOrigin);
}

async function loadAllSitesAccess() {
  allSitesAccess = await chrome.permissions.contains({ origins: ALL_SITE_PATTERNS });
}

async function loadPreviewFont(fontId) {
  if (!fontId) return null;
  if (previewFamilies.has(fontId)) return previewFamilies.get(fontId);
  const record = await getFontRecord(fontId);
  if (!record?.dataUrl) return null;
  const family = `FontakPreview_${fontId.replace(/[^a-zA-Z0-9_]/g, "_")}`;
  const face = new FontFace(family, `url("${record.dataUrl}")`);
  await face.load();
  document.fonts.add(face);
  previewFamilies.set(fontId, family);
  return family;
}

function syncSelectionFromRule() {
  const rule = findMatchingRule();
  const fontIds = new Set(state.fonts.map((font) => font.id));
  const fallbackFont = fontIds.has(state.defaultFontId) ? state.defaultFontId : state.fonts[0]?.id || null;
  selection.fontId = rule && fontIds.has(rule.fontId) ? rule.fontId : fallbackFont;
  selection.enFontId = rule?.enFontId && fontIds.has(rule.enFontId) ? rule.enFontId : null;
  selection.faScale = clampScale(rule?.faScale);
  selection.scope = rule?.matchType === "page" ? "page" : "site";
}

function clampScale(value) {
  const number = Math.round(Number(value) || 100);
  return Math.min(130, Math.max(90, number));
}

// ───────── theme ─────────
function effectiveTheme(theme) {
  if (theme !== "auto") return theme;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme) {
  const safeTheme = THEMES.includes(theme) ? theme : "auto";
  if (safeTheme === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.dataset.theme = safeTheme;
  localStorage.setItem(THEME_CACHE_KEY, safeTheme);
  const dark = effectiveTheme(safeTheme) === "dark";
  elements.themeButton.textContent = dark ? "☀" : "☾";
  elements.themeSeg.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("on", button.dataset.theme === safeTheme);
  });
}

async function setTheme(theme) {
  state.theme = theme;
  applyTheme(theme);
  await chrome.storage.local.set({ theme });
}

// ───────── render ─────────
function tile(className, glyphText, label, { fontId = null, selected = false, latin = false } = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `tile${selected ? " on" : ""}${className ? ` ${className}` : ""}`;
  button.setAttribute("aria-pressed", String(selected));
  const glyph = document.createElement("span");
  glyph.className = `glyph${latin ? " en" : ""}`;
  glyph.textContent = glyphText;
  if (fontId) {
    glyph.dataset.previewFont = fontId;
    const family = previewFamilies.get(fontId);
    if (family) glyph.style.fontFamily = `"${family}", "Dastkhat Bar", sans-serif`;
    else previewObserver.observe(glyph);
  }
  const name = document.createElement("b");
  name.textContent = label;
  button.append(glyph, name);
  return button;
}

function renderTiles() {
  elements.faTiles.replaceChildren();
  for (const font of state.fonts) {
    const button = tile("", "آب", font.name, {
      fontId: font.id,
      selected: font.id === selection.fontId
    });
    button.dataset.faFont = font.id;
    button.title = font.name;
    elements.faTiles.append(button);
  }
  const add = tile("add", "+", "افزودن فونت");
  add.dataset.addFont = "";
  elements.faTiles.append(add);

  elements.enTiles.replaceChildren();
  const siteDefault = tile("", "Aa", "فونت سایت", {
    selected: !selection.enFontId,
    latin: true
  });
  siteDefault.dataset.enFont = "";
  siteDefault.title = "فونت خود سایت، بدون تغییر";
  siteDefault.querySelector(".glyph").style.fontFamily = "Georgia, 'Times New Roman', serif";
  elements.enTiles.append(siteDefault);
  for (const font of state.fonts) {
    const button = tile("", "Aa", font.name, {
      fontId: font.id,
      selected: font.id === selection.enFontId,
      latin: true
    });
    button.dataset.enFont = font.id;
    button.title = font.name;
    elements.enTiles.append(button);
  }
}

function renderSite() {
  elements.restrictedSite.hidden = Boolean(currentPage);
  elements.siteContent.hidden = !currentPage;
  if (!currentPage) return;

  const rule = findMatchingRule();
  const ready = siteReady();
  elements.siteHost.textContent = currentPage.hostname;
  elements.siteHost.title = `${currentPage.hostname}${currentPage.path}`;
  elements.siteInitial.textContent = currentPage.hostname.replace(/^www\./, "").charAt(0).toUpperCase();
  elements.sitePower.checked = ready;
  elements.scope.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("on", button.dataset.scope === selection.scope);
    button.setAttribute("aria-checked", String(button.dataset.scope === selection.scope));
  });

  const fontName = state.fonts.find((font) => font.id === rule?.fontId)?.name;
  elements.siteHint.classList.toggle("warn", Boolean(rule && !ready));
  elements.siteHint.hidden = ready;
  elements.sitePower.parentElement.title = ready
    ? `${fontName || "فونت"} روی ${rule.matchType === "page" ? "همین صفحه" : "کل سایت"} فعال است.`
    : "فونتک روی این سایت";
  elements.siteHint.textContent = ready
    ? ""
    : rule
      ? "اجازه این سایت برداشته شده؛ کلید را روشن کن تا دوباره اجرا شود."
      : "روی یک فونت بزن تا برای این سایت روشن شود.";

  elements.faScale.value = String(selection.faScale);
  elements.faScaleOut.textContent = `${toPersianNumber(selection.faScale)}٪`;
  renderTiles();
}

function renderDirection() {
  elements.dirSeg.querySelectorAll("button").forEach((button) => {
    const on = button.dataset.dir === tabDirection;
    button.classList.toggle("on", on);
    button.setAttribute("aria-checked", String(on));
  });
  const rule = findMatchingRule();
  const saved = rule?.direction === "rtl";
  elements.dirState.textContent = tabDirection === "rtl"
    ? saved ? "ذخیره برای این سایت" : "فقط در همین تب"
    : "حالت اصلی سایت";
  elements.fxPicker.querySelectorAll("button").forEach((button) => {
    const on = button.dataset.effect === state.dirEffect;
    button.classList.toggle("on", on);
    button.setAttribute("aria-checked", String(on));
  });
  elements.reducedNote.hidden = !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

async function renderShortcut() {
  let shortcut = "";
  try {
    const commands = await chrome.commands.getAll();
    shortcut = commands.find((command) => command.name === "toggle-direction")?.shortcut || "";
  } catch (_) {
    shortcut = "";
  }
  elements.shortcutKeys.replaceChildren();
  if (!shortcut) {
    const none = document.createElement("small");
    none.textContent = "کلیدی تعریف نشده";
    elements.shortcutKeys.append(none);
    return;
  }
  const keys = shortcut.includes("+") ? shortcut.split("+") : [...shortcut];
  for (const key of keys) {
    const cap = document.createElement("kbd");
    cap.textContent = key.trim();
    elements.shortcutKeys.append(cap);
  }
}

function renderSettings() {
  elements.pausedNote.hidden = state.enabled;
  elements.enabled.checked = state.enabled;
  elements.showToast.checked = state.showToast;
  elements.arabicScriptOnly.checked = state.arabicScriptOnly;
  elements.protectIcons.checked = state.protectIcons;
  elements.protectCode.checked = state.protectCode;
  elements.allSitesAccess.checked = allSitesAccess;
  elements.fontCount.textContent = toPersianNumber(state.fonts.length);
  elements.ruleCount.textContent = toPersianNumber(state.siteRules.length);
  applyTheme(state.theme);
}

function listItem(glyphText, title, info, action) {
  const item = document.createElement("article");
  item.className = "list-item";
  const glyph = document.createElement("span");
  glyph.className = "item-glyph";
  glyph.textContent = glyphText;
  const copy = document.createElement("div");
  copy.className = "item-copy";
  const name = document.createElement("strong");
  name.textContent = title;
  const small = document.createElement("small");
  small.textContent = info;
  copy.append(name, small);
  item.append(glyph, copy, action);
  return { item, glyph };
}

function renderFontLibrary() {
  elements.fontList.replaceChildren();
  for (const font of state.fonts) {
    let action;
    if (font.builtIn) {
      action = document.createElement("span");
      action.className = "builtin-label";
      action.textContent = "داخلی";
    } else {
      action = document.createElement("button");
      action.className = "item-action";
      action.type = "button";
      action.dataset.deleteFont = font.id;
      action.title = "حذف فونت";
      action.setAttribute("aria-label", `حذف ${font.name}`);
      action.textContent = "×";
    }
    const usage = state.siteRules.filter(
      (rule) => rule.fontId === font.id || rule.enFontId === font.id
    ).length;
    const { item, glyph } = listItem(
      "آ",
      font.name,
      `${formatBytes(font.size)} · ${toPersianNumber(usage)} سایت`,
      action
    );
    glyph.dataset.previewFont = font.id;
    previewObserver.observe(glyph);
    elements.fontList.append(item);
  }
}

function renderRules() {
  elements.emptyRules.hidden = state.siteRules.length > 0;
  elements.ruleList.replaceChildren();
  const fontMap = new Map(state.fonts.map((font) => [font.id, font.name]));
  for (const rule of state.siteRules) {
    const remove = document.createElement("button");
    remove.className = "item-action";
    remove.type = "button";
    remove.dataset.deleteRule = rule.id;
    remove.title = "حذف";
    remove.setAttribute("aria-label", `حذف ${rule.label}`);
    remove.textContent = "×";
    const parts = [
      rule.matchType === "page" ? "فقط همین صفحه" : "کل سایت",
      fontMap.get(rule.fontId) || "فونت حذف شده"
    ];
    if (rule.enFontId && fontMap.has(rule.enFontId)) parts.push(`انگلیسی: ${fontMap.get(rule.enFontId)}`);
    if (rule.direction === "rtl") parts.push("راست چین");
    const { item } = listItem(rule.matchType === "page" ? "↳" : "◎", rule.label, parts.join(" · "), remove);
    elements.ruleList.append(item);
  }
}

function render() {
  renderSettings();
  renderSite();
  renderDirection();
  renderFontLibrary();
  renderRules();
}

// ───────── sheets ─────────
function openSheet(sheet) {
  for (const candidate of [elements.settingsSheet, elements.librarySheet, elements.sitesSheet]) {
    candidate.classList.toggle("open", candidate === sheet);
  }
  elements.scrim.classList.toggle("open", Boolean(sheet));
}

// ───────── fonts ─────────
async function addFont(file) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const type = FONT_TYPES[extension];
  if (!type) throw new Error(`${file.name}: فرمت پشتیبانی نمی شود.`);
  if (!file.size || file.size > MAX_FONT_SIZE) {
    throw new Error(`${file.name}: حجم باید کمتر از ۱۰ مگابایت باشد.`);
  }

  const typedBlob = new Blob([file], { type: type.mime });
  const objectUrl = URL.createObjectURL(typedBlob);
  try {
    const validationFace = new FontFace("FontakValidation", `url("${objectUrl}")`);
    await validationFace.load();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const id = `font-${crypto.randomUUID()}`;
  const meta = {
    id,
    name: file.name.replace(/\.[^.]+$/, ""),
    fileName: file.name,
    size: file.size,
    format: type.format,
    updatedAt: Date.now()
  };
  const dataUrl = await readAsDataUrl(typedBlob);
  await putFontRecord({ ...meta, dataUrl });
  state.fonts.push(meta);
  state.defaultFontId = id;
}

async function handleFontFiles(files) {
  let added = 0;
  const errors = [];
  for (const file of files) {
    try {
      await addFont(file);
      added += 1;
    } catch (error) {
      console.error(error);
      errors.push(error.message || `${file.name}: ناموفق`);
    }
  }

  if (added) {
    state.fontLibraryRevision = Date.now();
    await chrome.storage.local.set({
      fonts: state.fonts,
      defaultFontId: state.defaultFontId,
      fontLibraryRevision: state.fontLibraryRevision
    });
    render();
  }

  if (errors.length) {
    setStatus(`${toPersianNumber(added)} فونت اضافه شد؛ ${errors[0]}`, true);
  } else {
    setStatus(`${toPersianNumber(added)} فونت به کتابخانه اضافه شد.`);
  }
}

async function removeFont(fontId) {
  const font = state.fonts.find((item) => item.id === fontId);
  if (!font || font.builtIn) return;
  const usageCount = state.siteRules.filter((rule) => rule.fontId === fontId).length;
  const warning = usageCount
    ? `این فونت روی ${toPersianNumber(usageCount)} سایت فعال است. فونت و آن سایت ها حذف شوند؟`
    : `فونت «${font.name}» حذف شود؟`;
  if (!confirm(warning)) return;

  const affectedOrigins = new Set(
    state.siteRules
      .filter((rule) => rule.fontId === fontId)
      .map(ruleOrigin)
      .filter(Boolean)
  );
  await deleteFontRecord(fontId);
  state.fonts = state.fonts.filter((item) => item.id !== fontId);
  state.siteRules = state.siteRules
    .filter((rule) => rule.fontId !== fontId)
    .map((rule) => rule.enFontId === fontId ? { ...rule, enFontId: null } : rule);
  if (state.defaultFontId === fontId) state.defaultFontId = state.fonts[0]?.id || null;
  state.fontLibraryRevision = Date.now();
  previewFamilies.delete(fontId);
  await chrome.storage.local.set({
    fonts: state.fonts,
    siteRules: state.siteRules,
    defaultFontId: state.defaultFontId,
    fontLibraryRevision: state.fontLibraryRevision
  });
  for (const origin of affectedOrigins) await disableOriginIfUnused(origin);
  syncSelectionFromRule();
  render();
  setStatus("فونت حذف شد.");
}

// ───────── site rule ─────────
// Must be called straight from a user gesture: the permission request is the
// first await so Chrome still sees the click.
async function saveRule(patch = {}, { undoable = false, message = null } = {}) {
  if (!currentPage) return false;
  const frameOrigins = currentPage.frameOrigins || [];
  const granted = await chrome.permissions.request({
    origins: [`${currentPage.origin}/*`, ...frameOrigins.map((origin) => `${origin}/*`)]
  });
  if (!granted) {
    setStatus("بدون اجازه این سایت، فونتک نمی تواند فونت را اعمال کند.", true);
    render();
    return false;
  }
  currentPage.permissionGranted = true;

  const previous = findMatchingRule();
  const snapshot = undoable && previous ? structuredClone(state.siteRules) : null;
  Object.assign(selection, patch);
  if (!selection.fontId) {
    setStatus("اول یک فونت فارسی به کتابخانه اضافه کن.", true);
    return false;
  }

  const matchType = selection.scope === "page" ? "page" : "site";
  const value = matchType === "page" ? currentPage.pageKey : currentPage.siteKey;
  const label = matchType === "page"
    ? `${currentPage.hostname}${currentPage.path}`
    : currentPage.hostname;
  const previousFrames = state.siteRules
    .filter((rule) => rule.id === previous?.id || (rule.matchType === matchType && rule.value === value))
    .flatMap((rule) => rule.frameOrigins || []);
  state.siteRules = state.siteRules.filter((rule) => {
    if (rule.id === previous?.id) return false;
    return !(rule.matchType === matchType && rule.value === value);
  });
  const rule = {
    id: previous?.id || `rule-${crypto.randomUUID()}`,
    matchType,
    value,
    label,
    fontId: selection.fontId,
    enFontId: selection.enFontId || null,
    faScale: clampScale(selection.faScale),
    direction: previous?.direction === "rtl" ? "rtl" : "original",
    frameOrigins: [...new Set([...previousFrames, ...frameOrigins])].slice(0, 12),
    addedAt: previous?.addedAt || Date.now()
  };
  state.siteRules.unshift(rule);
  state.defaultFontId = rule.fontId;
  state.enabled = true;
  await chrome.storage.local.set({
    siteRules: state.siteRules,
    defaultFontId: state.defaultFontId,
    enabled: true
  });
  const activation = await chrome.runtime.sendMessage({
    type: "FONTAK_ENABLE_ORIGIN",
    origin: currentPage.origin,
    tabId: currentPage.tabId
  });
  render();
  if (!activation?.ok) {
    setStatus("اجازه ذخیره شد، اما اجرای فونت روی صفحه ناموفق بود.", true);
    return false;
  }
  const undo = snapshot
    ? async () => {
      state.siteRules = snapshot;
      await chrome.storage.local.set({ siteRules: snapshot });
      syncSelectionFromRule();
      render();
      setStatus("تغییر برگشت داده شد.");
    }
    : null;
  setStatus(
    message || (previous ? "ذخیره شد." : `فونتک برای ${matchType === "page" ? "همین صفحه" : "این سایت"} روشن شد.`),
    false,
    undo
  );
  return true;
}

async function removeCurrentRule() {
  const rule = findMatchingRule();
  if (!rule) return;
  const origin = ruleOrigin(rule) || currentPage?.origin;
  state.siteRules = state.siteRules.filter((item) => item.id !== rule.id);
  await chrome.storage.local.set({ siteRules: state.siteRules });
  await disableOriginIfUnused(origin);
  if (origin === currentPage?.origin && !hasRuleForOrigin(origin)) {
    currentPage.permissionGranted = false;
  }
  render();
  setStatus("فونتک روی این سایت خاموش شد.");
}

async function removeRule(ruleId) {
  const removedRule = state.siteRules.find((rule) => rule.id === ruleId);
  const origin = ruleOrigin(removedRule);
  state.siteRules = state.siteRules.filter((rule) => rule.id !== ruleId);
  await chrome.storage.local.set({ siteRules: state.siteRules });
  await disableOriginIfUnused(origin);
  if (origin && origin === currentPage?.origin && !hasRuleForOrigin(origin)) {
    currentPage.permissionGranted = false;
  }
  syncSelectionFromRule();
  render();
  setStatus("سایت از فهرست حذف شد.");
}

// ───────── direction ─────────
async function setDirection(direction) {
  if (!currentPage) return;
  const previousDirection = tabDirection;
  tabDirection = direction;
  renderDirection();
  const response = await chrome.runtime.sendMessage({
    type: "FONTAK_APPLY_DIR",
    tabId: currentPage.tabId,
    dir: direction
  }).catch(() => null);
  if (!response?.ok) {
    tabDirection = previousDirection;
    renderDirection();
    setStatus("فونتک به این صفحه دسترسی ندارد؛ صفحه را یک بار تازه کن.", true);
    return;
  }
  const rule = findMatchingRule();
  if (rule && siteReady()) {
    state.siteRules = state.siteRules.map((item) => item.id === rule.id
      ? { ...item, direction }
      : item);
    await chrome.storage.local.set({ siteRules: state.siteRules });
  }
  renderDirection();
  renderRules();
}

// ───────── events ─────────
elements.themeButton.addEventListener("click", () => {
  setTheme(effectiveTheme(state.theme) === "dark" ? "light" : "dark");
});
elements.themeSeg.addEventListener("click", (event) => {
  const button = event.target.closest("[data-theme]");
  if (button) setTheme(button.dataset.theme);
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(state?.theme || "auto"));

elements.settingsButton.addEventListener("click", () => openSheet(elements.settingsSheet));
elements.openSettings.addEventListener("click", () => openSheet(elements.settingsSheet));
elements.openLibrary.addEventListener("click", () => openSheet(elements.librarySheet));
elements.openSites.addEventListener("click", () => openSheet(elements.sitesSheet));
elements.scrim.addEventListener("click", () => openSheet(null));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && elements.scrim.classList.contains("open")) {
    event.preventDefault();
    openSheet(null);
  }
});

elements.undo.addEventListener("click", () => {
  const action = undoAction;
  undoAction = null;
  elements.status.hidden = true;
  action?.();
});

elements.resume.addEventListener("click", async () => {
  state.enabled = true;
  await chrome.storage.local.set({ enabled: true });
  render();
});

elements.sitePower.addEventListener("change", async () => {
  if (elements.sitePower.checked) {
    const ok = await saveRule();
    if (!ok) elements.sitePower.checked = false;
  } else {
    await removeCurrentRule();
  }
});

elements.scope.addEventListener("click", (event) => {
  const button = event.target.closest("[data-scope]");
  if (!button || button.dataset.scope === selection.scope) return;
  if (findMatchingRule()) {
    saveRule({ scope: button.dataset.scope }, {
      undoable: true,
      message: button.dataset.scope === "page" ? "فقط برای همین صفحه ذخیره شد." : "برای کل سایت ذخیره شد."
    });
  } else {
    selection.scope = button.dataset.scope;
    renderSite();
  }
});

elements.faTiles.addEventListener("click", (event) => {
  const button = event.target.closest(".tile");
  if (!button) return;
  if ("addFont" in button.dataset) {
    elements.fontFile.click();
    return;
  }
  const fontId = button.dataset.faFont;
  if (siteReady() && fontId === selection.fontId) return;
  saveRule({ fontId }, { undoable: true });
});

elements.enTiles.addEventListener("click", (event) => {
  const button = event.target.closest(".tile");
  if (!button) return;
  const enFontId = button.dataset.enFont || null;
  if (siteReady() && enFontId === selection.enFontId) return;
  saveRule({ enFontId }, { undoable: true });
});

elements.faScale.addEventListener("input", () => {
  elements.faScaleOut.textContent = `${toPersianNumber(elements.faScale.value)}٪`;
});
elements.faScale.addEventListener("change", () => {
  const faScale = clampScale(elements.faScale.value);
  if (siteReady()) saveRule({ faScale }, { undoable: true });
  else {
    selection.faScale = faScale;
    setStatus("برای اعمال اندازه، فونتک را روی این سایت روشن کن.");
  }
});

elements.dirSeg.addEventListener("click", (event) => {
  const button = event.target.closest("[data-dir]");
  if (button && button.dataset.dir !== tabDirection) setDirection(button.dataset.dir);
});

elements.fxPicker.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-effect]");
  if (!button) return;
  state.dirEffect = button.dataset.effect;
  renderDirection();
  await chrome.storage.local.set({ dirEffect: state.dirEffect });
});

elements.changeKey.addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

elements.pickFont.addEventListener("click", () => elements.fontFile.click());
elements.fontFile.addEventListener("change", async () => {
  const files = [...elements.fontFile.files];
  elements.fontFile.value = "";
  if (files.length) await handleFontFiles(files);
});

elements.fontList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-font]");
  if (button) removeFont(button.dataset.deleteFont);
});

elements.ruleList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-rule]");
  if (button) removeRule(button.dataset.deleteRule);
});

elements.enabled.addEventListener("change", async () => {
  state.enabled = elements.enabled.checked;
  await chrome.storage.local.set({ enabled: state.enabled });
  renderSettings();
  setStatus(state.enabled ? "فونتک روشن شد." : "فونتک روی همه سایت ها موقتا متوقف شد.");
});

for (const [element, key] of [
  [elements.showToast, "showToast"],
  [elements.arabicScriptOnly, "arabicScriptOnly"],
  [elements.protectIcons, "protectIcons"],
  [elements.protectCode, "protectCode"]
]) {
  element.addEventListener("change", async () => {
    state[key] = element.checked;
    await chrome.storage.local.set({ [key]: element.checked });
    setStatus("تنظیمات ذخیره شد.");
  });
}

elements.allSitesAccess.addEventListener("change", async () => {
  if (elements.allSitesAccess.checked) {
    const granted = await chrome.permissions.request({ origins: ALL_SITE_PATTERNS });
    if (!granted) {
      allSitesAccess = false;
      elements.allSitesAccess.checked = false;
      setStatus("دسترسی همه سایت ها تایید نشد.", true);
      return;
    }
    allSitesAccess = true;
    const sync = await chrome.runtime.sendMessage({ type: "FONTAK_SYNC_RULE_ORIGINS" });
    if (currentPage && findMatchingRule()) {
      currentPage.permissionGranted = true;
      await chrome.runtime.sendMessage({
        type: "FONTAK_ENABLE_ORIGIN",
        origin: currentPage.origin,
        tabId: currentPage.tabId
      });
    }
    render();
    setStatus(sync?.ok
      ? "دسترسی یک باره فعال شد؛ دیگر اجازه جداگانه نمی پرسد."
      : "دسترسی فعال شد؛ صفحه های باز را یک بار تازه کن.");
    return;
  }

  if (!confirm("دسترسی یک باره لغو شود؟ سایت هایی که مجوز جداگانه ندارند دوباره اجازه خواهند خواست.")) {
    elements.allSitesAccess.checked = true;
    return;
  }
  await chrome.permissions.remove({ origins: ALL_SITE_PATTERNS });
  allSitesAccess = false;
  const sync = await chrome.runtime.sendMessage({ type: "FONTAK_SYNC_RULE_ORIGINS" });
  await chrome.storage.local.set({ permissionRevision: Date.now() });
  if (currentPage) {
    currentPage.permissionGranted = await chrome.permissions.contains({
      origins: [`${currentPage.origin}/*`]
    });
  }
  render();
  setStatus(sync?.ok
    ? "دسترسی همه سایت ها لغو شد."
    : "دسترسی لغو شد؛ صفحه های باز را یک بار تازه کن.");
});

// Matrix thumbnail rain.
const matrixRows = document.querySelectorAll(".t-matrix em");
const MATRIX_GLYPHS = "ابپتجچسشکگمنی01ABCDEFKMRSTX";
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  setInterval(() => {
    for (const row of matrixRows) {
      row.textContent = Array.from(
        { length: 14 },
        () => MATRIX_GLYPHS[(Math.random() * MATRIX_GLYPHS.length) | 0]
      ).join("");
    }
  }, 120);
}

async function initialize() {
  await migrateLegacyFont();
  await ensureBuiltinFont();
  await Promise.all([loadState(), loadCurrentPage(), loadAllSitesAccess()]);
  await loadTabDirection();
  syncSelectionFromRule();
  render();
  await renderShortcut();
}

initialize().catch((error) => {
  console.error(error);
  setStatus("راه اندازی فونتک ناموفق بود.", true);
});
