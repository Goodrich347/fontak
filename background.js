const DB_NAME = "persian-font-everywhere";
const DB_VERSION = 1;
const STORE_NAME = "fonts";
const ALL_SITE_PATTERNS = ["https://*/*", "http://*/*"];

const fontCache = new Map();
let cachedLibraryRevision = null;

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

async function readFont(fontId) {
  if (!fontId) return null;
  if (fontCache.has(fontId)) return fontCache.get(fontId);

  const database = await openDatabase();
  const font = await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(fontId);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
    transaction.onabort = () => database.close();
  });

  fontCache.set(fontId, font);
  return font;
}

function normalizePageUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return `${url.origin}${url.pathname || "/"}`;
  } catch (_) {
    return null;
  }
}

function originPattern(rawOrigin) {
  const url = new URL(rawOrigin);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Unsupported origin");
  }
  return `${url.protocol}//${url.host}/*`;
}

function originHash(value) {
  function fnv(seed) {
    let hash = seed;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }
  return `${fnv(2166136261)}_${fnv(3339675911)}`;
}

function scriptIds(origin) {
  const suffix = originHash(origin);
  return {
    main: `fontak_main_${suffix}`,
    content: `fontak_content_${suffix}`
  };
}

// Embedded frames from another origin (e.g. muse.ai renders chat "pages" in
// iframes on htmlpreview.s.metaaiusercontent.com). Registered scripts for the
// top site never reach those frames, so each rule remembers its frame origins
// and gets its own frame-only scripts. The payload is still decided by the
// top-level tab URL, so these scripts do nothing when the frame is opened alone.
const FRAME_SCRIPT_PREFIX = "fontak_frame_";
const MAX_FRAME_ORIGINS = 12;

function frameScriptIds(origin) {
  const suffix = originHash(origin);
  return {
    main: `${FRAME_SCRIPT_PREFIX}main_${suffix}`,
    content: `${FRAME_SCRIPT_PREFIX}content_${suffix}`
  };
}

function cleanOrigin(raw) {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return url.origin;
  } catch (_) {
    return null;
  }
}

function cleanOriginList(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(cleanOrigin).filter(Boolean))].slice(0, MAX_FRAME_ORIGINS);
}

let frameSyncChain = Promise.resolve();

function syncFrameScripts() {
  frameSyncChain = frameSyncChain.then(syncFrameScriptsNow).catch((error) => {
    console.warn("Fontak: could not sync frame scripts.", error);
  });
  return frameSyncChain;
}

async function syncFrameScriptsNow() {
  const { siteRules } = await chrome.storage.local.get({ siteRules: [] });
  const wanted = new Map();
  for (const rule of siteRules) {
    for (const origin of cleanOriginList(rule.frameOrigins)) {
      const granted = await chrome.permissions.contains({
        origins: [originPattern(origin)]
      });
      if (granted) wanted.set(origin, frameScriptIds(origin));
    }
  }

  const registered = await chrome.scripting.getRegisteredContentScripts();
  const registeredIds = new Set(registered.map((script) => script.id));
  const wantedIds = new Set([...wanted.values()].flatMap((ids) => [ids.main, ids.content]));

  const stale = [...registeredIds].filter(
    (id) => id.startsWith(FRAME_SCRIPT_PREFIX) && !wantedIds.has(id)
  );
  if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale });

  const missing = [];
  for (const [origin, ids] of wanted) {
    const pattern = originPattern(origin);
    if (!registeredIds.has(ids.main)) {
      missing.push({
        id: ids.main,
        matches: [pattern],
        js: ["page-bridge.js"],
        runAt: "document_start",
        allFrames: true,
        matchOriginAsFallback: true,
        persistAcrossSessions: true,
        world: "MAIN"
      });
    }
    if (!registeredIds.has(ids.content)) {
      missing.push({
        id: ids.content,
        matches: [pattern],
        js: ["content.js"],
        runAt: "document_start",
        allFrames: true,
        matchOriginAsFallback: true,
        persistAcrossSessions: true,
        world: "ISOLATED"
      });
    }
  }
  if (missing.length) await chrome.scripting.registerContentScripts(missing);
}

async function injectIntoTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ["page-bridge.js"],
    world: "MAIN",
    injectImmediately: true
  });
  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ["content.js"],
    world: "ISOLATED",
    injectImmediately: true
  });
}

// The top frame reports cross-origin iframes it sees. They are remembered per
// site so the popup can ask for access; if access already exists (e.g. the
// one-time all-sites access), the frames are wired up right away.
async function handleFrameReport(sender, rawOrigins) {
  if (sender.frameId !== 0 || !sender.tab?.url) return;
  const topOrigin = cleanOrigin(sender.tab.url);
  if (!topOrigin) return;
  const reported = cleanOriginList(rawOrigins).filter((origin) => origin !== topOrigin);
  if (!reported.length) return;

  const stored = await chrome.storage.local.get({ seenFrameOrigins: {}, siteRules: [] });
  const seen = stored.seenFrameOrigins || {};
  const known = new Set(seen[topOrigin] || []);
  const fresh = reported.filter((origin) => !known.has(origin));
  if (fresh.length) {
    seen[topOrigin] = [...known, ...fresh].slice(-MAX_FRAME_ORIGINS);
    await chrome.storage.local.set({ seenFrameOrigins: seen });
  }

  const rule = findRule(stored.siteRules, sender.tab.url);
  if (!rule) return;
  const ruleFrames = new Set(cleanOriginList(rule.frameOrigins));
  const addable = [];
  for (const origin of reported) {
    if (ruleFrames.has(origin)) continue;
    const granted = await chrome.permissions.contains({ origins: [originPattern(origin)] });
    if (granted) addable.push(origin);
  }
  if (!addable.length) return;

  const siteRules = stored.siteRules.map((item) => item.id === rule.id
    ? { ...item, frameOrigins: cleanOriginList([...ruleFrames, ...addable]) }
    : item);
  await chrome.storage.local.set({ siteRules });
  await syncFrameScripts();
  if (Number.isInteger(sender.tab.id)) await injectIntoTab(sender.tab.id);
}

async function enableOrigin(origin, tabId) {
  const pattern = originPattern(origin);
  const ids = scriptIds(origin);
  const registered = await chrome.scripting.getRegisteredContentScripts();
  const registeredIds = new Set(registered.map((script) => script.id));
  const missing = [];

  if (!registeredIds.has(ids.main)) {
    missing.push({
      id: ids.main,
      matches: [pattern],
      js: ["page-bridge.js"],
      runAt: "document_start",
      allFrames: true,
      matchOriginAsFallback: true,
      persistAcrossSessions: true,
      world: "MAIN"
    });
  }

  if (!registeredIds.has(ids.content)) {
    missing.push({
      id: ids.content,
      matches: [pattern],
      js: ["content.js"],
      runAt: "document_start",
      allFrames: true,
      matchOriginAsFallback: true,
      persistAcrossSessions: true,
      world: "ISOLATED"
    });
  }

  if (missing.length) await chrome.scripting.registerContentScripts(missing);
  await syncFrameScripts();

  if (Number.isInteger(tabId)) await injectIntoTab(tabId);
}

async function unregisterOrigin(origin) {
  const ids = scriptIds(origin);
  const registered = await chrome.scripting.getRegisteredContentScripts();
  const registeredIds = new Set(registered.map((script) => script.id));
  const removable = [ids.main, ids.content].filter((id) => registeredIds.has(id));
  if (removable.length) {
    await chrome.scripting.unregisterContentScripts({ ids: removable });
  }
}

function originsForRule(rule) {
  try {
    if (rule.matchType === "page") return [new URL(rule.value).origin];
    if (rule.value.startsWith("http://") || rule.value.startsWith("https://")) {
      return [new URL(rule.value).origin];
    }
    if (/^[a-z0-9.-]+(?::\d+)?$/i.test(rule.value)) {
      return [`https://${rule.value}`, `http://${rule.value}`];
    }
  } catch (_) {
    // Ignore malformed legacy rules.
  }
  return [];
}

async function reconcileRuleOrigins() {
  const { siteRules } = await chrome.storage.local.get({ siteRules: [] });
  const origins = new Set(siteRules.flatMap(originsForRule));

  for (const origin of origins) {
    const granted = await chrome.permissions.contains({
      origins: [originPattern(origin)]
    });
    if (granted) await enableOrigin(origin);
    else await unregisterOrigin(origin);
  }
  await syncFrameScripts();
}

function restoreRuleOrigins() {
  return reconcileRuleOrigins().catch((error) => {
    console.warn("Fontak: could not restore saved site rules.", error);
  });
}

async function disableOrigin(origin) {
  await unregisterOrigin(origin);
  const allSitesGranted = await chrome.permissions.contains({
    origins: ALL_SITE_PATTERNS
  });
  if (!allSitesGranted) {
    await chrome.permissions.remove({ origins: [originPattern(origin)] });
  }
}

function findRule(rules, rawUrl) {
  const normalizedPage = normalizePageUrl(rawUrl);
  if (!normalizedPage) return null;

  const url = new URL(normalizedPage);
  const pageRule = rules.find(
    (rule) => rule.matchType === "page" && rule.value === normalizedPage
  );
  if (pageRule) return pageRule;

  return rules.find(
    (rule) =>
      rule.matchType === "site" &&
      (rule.value === url.origin || rule.value === url.hostname)
  ) || null;
}

function contentSettings(settings) {
  return {
    protectIcons: Boolean(settings.protectIcons),
    protectCode: Boolean(settings.protectCode),
    arabicScriptOnly: Boolean(settings.arabicScriptOnly)
  };
}

function clampScale(value) {
  const number = Math.round(Number(value) || 100);
  return Math.min(130, Math.max(90, number));
}

function ruleDirection(rule, settings) {
  if (rule?.direction === "rtl" || rule?.direction === "original") return rule.direction;
  return settings.forceRtl ? "rtl" : "original";
}

function fontPayload(font) {
  return font?.dataUrl
    ? { id: font.id, dataUrl: font.dataUrl, format: font.format, name: font.name }
    : null;
}

function isTrustedExtensionPage(sender) {
  try {
    const url = new URL(sender?.url || "");
    return url.protocol === "chrome-extension:" && url.hostname === chrome.runtime.id;
  } catch (_) {
    return false;
  }
}

async function getPayload(sender) {
  const settings = await chrome.storage.local.get({
    enabled: true,
    fonts: [],
    siteRules: [],
    fontLibraryRevision: 0,
    protectIcons: true,
    protectCode: true,
    arabicScriptOnly: false,
    forceRtl: false
  });

  const safeSettings = contentSettings(settings);
  if (!settings.enabled) return { enabled: false, settings: safeSettings };

  const topLevelUrl = sender.tab?.url || sender.url;
  const rule = findRule(settings.siteRules, topLevelUrl);
  if (!rule) return { enabled: false, settings: safeSettings };

  const normalizedPage = normalizePageUrl(topLevelUrl);
  const originGranted = normalizedPage && await chrome.permissions.contains({
    origins: [originPattern(new URL(normalizedPage).origin)]
  });
  if (!originGranted) return { enabled: false, settings: safeSettings };

  if (cachedLibraryRevision !== settings.fontLibraryRevision) {
    fontCache.clear();
    cachedLibraryRevision = settings.fontLibraryRevision;
  }

  const fontMeta = settings.fonts.find((font) => font.id === rule.fontId);
  if (!fontMeta) {
    return { enabled: false, settings: safeSettings, error: "FONT_META_NOT_FOUND" };
  }

  const font = await readFont(rule.fontId);
  if (!font?.dataUrl) {
    return { enabled: false, settings: safeSettings, error: "FONT_DATA_NOT_FOUND" };
  }

  const latinMeta = rule.enFontId && settings.fonts.find((item) => item.id === rule.enFontId);
  const latinFont = latinMeta ? await readFont(rule.enFontId) : null;

  return {
    enabled: true,
    settings: safeSettings,
    font: fontPayload(font),
    enFont: fontPayload(latinFont),
    faScale: clampScale(rule.faScale),
    direction: ruleDirection(rule, settings)
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const privilegedMessage = [
    "FONTAK_ENABLE_ORIGIN",
    "FONTAK_DISABLE_ORIGIN",
    "FONTAK_SYNC_RULE_ORIGINS",
    "FONTAK_APPLY_DIR",
    "FONTAK_GET_TAB_DIR"
  ].includes(message?.type);

  if (privilegedMessage && !isTrustedExtensionPage(sender)) {
    sendResponse({ ok: false, error: "UNTRUSTED_SENDER" });
    return false;
  }

  if (message?.type === "FONTAK_ENABLE_ORIGIN") {
    enableOrigin(message.origin, message.tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        console.error("Fontak:", error);
        sendResponse({ ok: false, error: "ENABLE_ORIGIN_FAILED" });
      });
    return true;
  }

  if (message?.type === "FONTAK_DISABLE_ORIGIN") {
    disableOrigin(message.origin)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        console.error("Fontak:", error);
        sendResponse({ ok: false, error: "DISABLE_ORIGIN_FAILED" });
      });
    return true;
  }

  if (message?.type === "FONTAK_SYNC_RULE_ORIGINS") {
    reconcileRuleOrigins()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        console.error("Fontak:", error);
        sendResponse({ ok: false, error: "SYNC_ORIGINS_FAILED" });
      });
    return true;
  }

  if (message?.type === "FONTAK_APPLY_DIR") {
    setTabDirection(message.tabId, message.dir)
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false, error: "APPLY_DIR_FAILED" }));
    return true;
  }

  if (message?.type === "FONTAK_GET_TAB_DIR") {
    getTabDirection(message.tabId)
      .then((dir) => sendResponse({ ok: true, dir }))
      .catch(() => sendResponse({ ok: true, dir: "original" }));
    return true;
  }

  if (message?.type === "FONTAK_FRAME_ORIGINS") {
    handleFrameReport(sender, message.origins)
      .catch((error) => console.warn("Fontak: frame report failed.", error))
      .finally(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type !== "PFE_GET_FONT") return false;

  getPayload(sender)
    .then(sendResponse)
    .catch((error) => {
      console.error("Fontak:", error);
      sendResponse({ enabled: false, error: "READ_FAILED" });
    });

  return true;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.fontLibraryRevision) {
    cachedLibraryRevision = null;
    fontCache.clear();
  }
  if (areaName === "local" && changes.siteRules) syncFrameScripts();
});

// ───────── Smart direction shortcut (Option+R by default) ─────────
// Pressing the command grants activeTab, so it also works on sites without a
// saved rule. The result lives only in that tab until it is reloaded.
const DIR_EFFECTS = ["glass", "matrix", "none"];

async function ensureTabScripts(tabId) {
  if (!Number.isInteger(tabId)) return false;
  try {
    await chrome.tabs.sendMessage(tabId, { type: "FONTAK_PING" }, { frameId: 0 });
    return true;
  } catch (_) {
    // Not injected yet.
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content.js"],
      injectImmediately: true
    });
  } catch (_) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
        injectImmediately: true
      });
    } catch (error) {
      return false;
    }
  }
  return true;
}

async function getTabDirection(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(
      tabId,
      { type: "FONTAK_GET_DIR" },
      { frameId: 0 }
    );
    return response?.dir === "rtl" ? "rtl" : "original";
  } catch (_) {
    return "original";
  }
}

async function setTabDirection(tabId, rawDir) {
  if (!await ensureTabScripts(tabId)) return { ok: false, error: "NO_ACCESS" };
  const prefs = await chrome.storage.local.get({ dirEffect: "glass", showToast: true });
  const dir = rawDir === "rtl" ? "rtl" : "original";
  await chrome.tabs.sendMessage(tabId, {
    type: "FONTAK_SET_DIR",
    dir,
    effect: DIR_EFFECTS.includes(prefs.dirEffect) ? prefs.dirEffect : "glass",
    toast: prefs.showToast !== false
  });
  return { ok: true, dir };
}

async function toggleTabDirection(tab) {
  let tabId = tab?.id;
  if (!Number.isInteger(tabId)) {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = active?.id;
  }
  if (!await ensureTabScripts(tabId)) return;
  const current = await getTabDirection(tabId);
  await setTabDirection(tabId, current === "rtl" ? "original" : "rtl");
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "toggle-direction") return;
  toggleTabDirection(tab).catch((error) => {
    console.warn("Fontak: direction toggle failed.", error);
  });
});

// 2.5.x had one global "force RTL" switch; it becomes per-rule smart RTL.
async function migrateForceRtl() {
  const { forceRtl, siteRules } = await chrome.storage.local.get({
    forceRtl: false,
    siteRules: []
  });
  if (!forceRtl) return;
  await chrome.storage.local.set({
    siteRules: siteRules.map((rule) => rule.direction ? rule : { ...rule, direction: "rtl" }),
    forceRtl: false
  });
}

chrome.runtime.onStartup.addListener(restoreRuleOrigins);
chrome.runtime.onInstalled.addListener((details) => {
  if (["install", "update"].includes(details.reason)) {
    migrateForceRtl()
      .catch((error) => console.warn("Fontak: migration failed.", error))
      .finally(restoreRuleOrigins);
  }
});
