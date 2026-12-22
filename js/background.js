// SrvTab's background script:
//  1. Reads Gmail's inbox feed for the Gmail accounts widget without triggering HTTP Basic auth boxes.
//  2. Registers content scripts for user-added custom Keep watching sites.
//  3. Tracks active website usage time per day locally in chrome.storage.local.

const NO_SIGNIN_BOX = {
  id: 1,
  priority: 1,
  action: { type: 'modifyHeaders', responseHeaders: [{ header: 'www-authenticate', operation: 'remove' }] },
  condition: { urlFilter: '|https://mail.google.com/mail/u/*/feed/atom', resourceTypes: ['xmlhttprequest', 'other'] },
};
try {
  chrome.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [1], addRules: [NO_SIGNIN_BOX] }).catch(() => {});
} catch { /* not supported: the background request alone already avoids the box */ }

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

async function readGmailSlot(u) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`https://mail.google.com/mail/u/${u}/feed/atom`, { credentials: 'include', redirect: 'manual', cache: 'no-store', signal: ctrl.signal });
    if (r.type === 'opaqueredirect' || !r.ok) return null;
    const xml = await r.text();
    const email = ((xml.match(/<title>([^<]*)<\/title>/) || [])[1]?.match(EMAIL) || xml.match(EMAIL) || [])[0];
    return email ? { index: u, email } : null;
  } catch {
    return { error: true };
  } finally {
    clearTimeout(t);
  }
}

/* ---------------- custom Keep watching sites ---------------- */

const CUSTOM_SCRIPT_ID = 'srvtab-custom-watch';
let watchSyncQueue = Promise.resolve();

async function syncCustomWatchScripts({ injectOpen = false } = {}) {
  if (!chrome.scripting?.registerContentScripts) return;
  try {
    const { state } = await chrome.storage.local.get('state');
    const sites = Array.isArray(state?.settings?.customWatchSites) ? state.settings.customWatchSites : [];
    const patterns = [];
    for (const s of sites) {
      if (s?.enabled === false || !s?.host) continue;
      const p = `*://*.${s.host}/*`;
      const ok = chrome.permissions?.contains ? await chrome.permissions.contains({ origins: [p] }).catch(() => false) : true;
      if (ok) patterns.push(p);
    }
    await chrome.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID, 'bettertab-custom-watch'] }).catch(() => {});
    if (!patterns.length) return;
    await chrome.scripting.registerContentScripts([{
      id: CUSTOM_SCRIPT_ID,
      matches: patterns,
      js: ['js/watch-core.js', 'js/watch-generic.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    }]);
    if (injectOpen && chrome.tabs?.query && chrome.scripting.executeScript) {
      const tabs = await chrome.tabs.query({ url: patterns }).catch(() => []);
      for (const tab of tabs) {
        if (tab.id != null) {
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['js/watch-core.js', 'js/watch-generic.js'],
          }).catch(() => {});
        }
      }
    }
  } catch { /* ignore if host permissions aren't granted yet */ }
}

/* ---------------- site usage timer ---------------- */

const ST_ACTIVE = 'st:active';
const ST_DAYS = 'st:days';
const ST_ALARM = 'bt-site-timer';
const MAX_KEEP_DAYS = 35;
const MAX_TICK_SEC = 120; // cap single un-flushed sleep/suspend gap at 2m

const dayKey = (ts = Date.now()) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.replace(/^www\./, '').toLowerCase() || null;
  } catch { return null; }
}

let stQueue = Promise.resolve();
const enqueueTimer = (fn) => (stQueue = stQueue.then(fn, fn));

async function flushSiteTime(nextHost = undefined) {
  const now = Date.now();
  const got = await chrome.storage.local.get([ST_ACTIVE, ST_DAYS]);
  const active = got[ST_ACTIVE] || null;
  const days = got[ST_DAYS] || {};

  if (active?.host && active.at) {
    const elapsed = Math.floor((now - active.at) / 1000);
    if (elapsed > 0) {
      const sec = Math.min(elapsed, MAX_TICK_SEC);
      const today = dayKey(now);
      days[today] = days[today] || {};
      days[today][active.host] = (days[today][active.host] || 0) + sec;
      const keys = Object.keys(days).sort();
      if (keys.length > MAX_KEEP_DAYS) {
        for (const old of keys.slice(0, keys.length - MAX_KEEP_DAYS)) delete days[old];
      }
    }
  }

  const nextActive = nextHost === undefined
    ? (active?.host ? { host: active.host, at: now } : null)
    : (nextHost ? { host: nextHost, at: now } : null);

  await chrome.storage.local.set({ [ST_ACTIVE]: nextActive, [ST_DAYS]: days });
}

async function syncActiveTab() {
  try {
    const win = await chrome.windows.getLastFocused({ populate: false, windowTypes: ['normal'] }).catch(() =>
      chrome.windows.getLastFocused({ populate: false }).catch(() => null),
    );
    if (!win || !win.focused || win.state === 'minimized') {
      await flushSiteTime(null);
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id }).catch(() => []);
    await flushSiteTime(hostOf(tab?.url));
  } catch {
    await flushSiteTime(null).catch(() => {});
  }
}

if (chrome.tabs && chrome.windows) {
  chrome.tabs.onActivated.addListener(() => enqueueTimer(syncActiveTab));
  chrome.tabs.onUpdated.addListener((_id, info, tab) => {
    if (tab?.active && (info.url || info.status === 'complete')) enqueueTimer(syncActiveTab);
  });
  chrome.tabs.onRemoved?.addListener(() => enqueueTimer(syncActiveTab));
  chrome.windows.onFocusChanged.addListener((winId) => {
    enqueueTimer(() => (winId === chrome.windows.WINDOW_ID_NONE ? flushSiteTime(null) : syncActiveTab()));
  });
  chrome.windows.onRemoved?.addListener(() => enqueueTimer(syncActiveTab));
}
chrome.runtime.onStartup?.addListener(() => {
  enqueueTimer(async () => {
    await chrome.storage.local.remove(ST_ACTIVE).catch(() => {});
    await syncActiveTab();
  });
  companionSyncQueue = companionSyncQueue.then(() => syncCompanionScript({ injectOpen: true }));
  ambientSyncQueue = ambientSyncQueue.then(() => syncAmbientScript({ injectOpen: true }));
});
chrome.runtime.onInstalled?.addListener(() => {
  companionSyncQueue = companionSyncQueue.then(() => syncCompanionScript({ injectOpen: true }));
  ambientSyncQueue = ambientSyncQueue.then(() => syncAmbientScript({ injectOpen: true }));
  watchSyncQueue = watchSyncQueue.then(() => syncCustomWatchScripts({ injectOpen: true }));
});
if (chrome.alarms) {
  chrome.alarms.create(ST_ALARM, { periodInMinutes: 1 });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a?.name === ST_ALARM) {
      enqueueTimer(syncActiveTab);
      syncBrowserTheme();
      checkWaterReminder();
    }
  });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.state) {
    const prev = JSON.stringify(changes.state.oldValue?.settings?.customWatchSites || []);
    const next = JSON.stringify(changes.state.newValue?.settings?.customWatchSites || []);
    if (prev !== next) watchSyncQueue = watchSyncQueue.then(() => syncCustomWatchScripts({ injectOpen: true }));
    syncBrowserTheme();
  }
  if (area === 'local' && changes['water:state']) {
    const o = changes['water:state'].oldValue;
    const n = changes['water:state'].newValue;
    if (o?.enabled !== n?.enabled || o?.walkMode !== n?.walkMode) {
      companionSyncQueue = companionSyncQueue.then(() => syncCompanionScript({ injectOpen: true }));
    }
  }
  if (area === 'local' && changes['ambient:state']) {
    const o = changes['ambient:state'].oldValue;
    const n = changes['ambient:state'].newValue;
    if (o?.enabled !== n?.enabled || o?.mode !== n?.mode) {
      ambientSyncQueue = ambientSyncQueue.then(() => syncAmbientScript({ injectOpen: true }));
    }
  }
});
if (chrome.permissions?.onAdded) {
  chrome.permissions.onAdded.addListener(() => {
    companionSyncQueue = companionSyncQueue.then(() => syncCompanionScript({ injectOpen: true }));
    ambientSyncQueue = ambientSyncQueue.then(() => syncAmbientScript({ injectOpen: true }));
    watchSyncQueue = watchSyncQueue.then(() => syncCustomWatchScripts({ injectOpen: true }));
  });
}

/* ---------------- water reminder & hologram companion ---------------- */

const WATER_KEY = 'water:state';
const COMPANION_SCRIPT_ID = 'srvtab-companion';
let companionSyncQueue = Promise.resolve();

async function checkWaterReminder() {
  try {
    const got = await chrome.storage.local.get(WATER_KEY);
    const w = got[WATER_KEY];
    if (!w || w.enabled === false) return;
    const today = dayKey();
    const todayCount = Number(w.days?.[today]) || 0;
    const goal = Math.max(1, Number(w.goal) || 8);

    // Stop automatic reminders once today's daily goal is reached
    if (todayCount >= goal) {
      const isManualTest = w.testAt && (Date.now() - w.testAt < 120000);
      if ((w.reminding && !isManualTest) || w.goalHitDay !== today) {
        await chrome.storage.local.set({
          [WATER_KEY]: { ...w, reminding: isManualTest ? w.reminding : false, goalHitDay: today },
        });
      }
      return;
    }

    // New day rollover after completing yesterday's goal: start a fresh interval
    if (w.goalHitDay && w.goalHitDay !== today) {
      await chrome.storage.local.set({
        [WATER_KEY]: {
          ...w,
          goalHitDay: null,
          reminding: false,
          nextAt: Date.now() + (Number(w.intervalMin) || 45) * 60000,
        },
      });
      return;
    }

    if (w.nextAt && Date.now() >= w.nextAt && !w.reminding) {
      await chrome.storage.local.set({ [WATER_KEY]: { ...w, reminding: true } });
    }
  } catch { /* ignore */ }
}

async function syncCompanionScript({ injectOpen = false } = {}) {
  if (!chrome.scripting?.registerContentScripts) return;
  try {
    const got = await chrome.storage.local.get(WATER_KEY);
    const w = got[WATER_KEY] || { enabled: true, walkMode: 'remind' };
    const wantSites = w.enabled !== false && w.walkMode !== 'newtab';
    await chrome.scripting.unregisterContentScripts({ ids: [COMPANION_SCRIPT_ID, 'bettertab-companion'] }).catch(() => {});
    if (!wantSites) return;
    const hasAccess = chrome.permissions?.contains
      ? await chrome.permissions.contains({ origins: ['<all_urls>'] }).catch(() => false)
      : true;
    if (!hasAccess) return;
    await chrome.scripting.registerContentScripts([{
      id: COMPANION_SCRIPT_ID,
      matches: ['http://*/*', 'https://*/*'],
      js: ['js/companion-overlay.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    }]);
    if (injectOpen && chrome.tabs?.query && chrome.scripting.executeScript) {
      const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }).catch(() => []);
      for (const tab of tabs) {
        if (tab.id != null) {
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['js/companion-overlay.js'],
          }).catch(() => {});
        }
      }
    }
  } catch { /* ignore */ }
}

/* ---------------- video ambient light (YouTube & video platforms) ---------------- */

const AMBIENT_KEY = 'ambient:state';
const AMBIENT_SCRIPT_ID = 'srvtab-ambient-light';
let ambientSyncQueue = Promise.resolve();

async function syncAmbientScript({ injectOpen = false } = {}) {
  if (!chrome.scripting?.registerContentScripts) return;
  try {
    const got = await chrome.storage.local.get(AMBIENT_KEY);
    const a = got[AMBIENT_KEY] || { enabled: true, mode: 'all' };
    await chrome.scripting.unregisterContentScripts({ ids: [AMBIENT_SCRIPT_ID] }).catch(() => {});
    if (a.enabled === false) return;
    const hasAccess = chrome.permissions?.contains
      ? await chrome.permissions.contains({ origins: ['<all_urls>'] }).catch(() => false)
      : true;
    if (!hasAccess) return;
    const matches = a.mode === 'youtube' ? ['*://*.youtube.com/*'] : ['http://*/*', 'https://*/*'];
    await chrome.scripting.registerContentScripts([{
      id: AMBIENT_SCRIPT_ID,
      matches,
      js: ['js/ambient-light.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    }]);
    if (injectOpen && chrome.tabs?.query && chrome.scripting.executeScript) {
      const tabs = await chrome.tabs.query({ url: matches }).catch(() => []);
      for (const tab of tabs) {
        if (tab.id != null) {
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['js/ambient-light.js'],
          }).catch(() => {});
        }
      }
    }
  } catch { /* ignore */ }
}

/* ---------------- dynamic Firefox browser theme ---------------- */

const BROWSER_THEMES = {
  morning: {
    colors: {
      frame: '#d7e7ed',
      frame_inactive: '#e2eff3',
      tab_background_text: '#1c2c32',
      tab_selected: '#f2f8fa',
      tab_text: '#0f2026',
      tab_line: '#45a1b8',
      toolbar: '#ecf4f7',
      toolbar_text: '#16282e',
      toolbar_field: '#ffffff',
      toolbar_field_text: '#102026',
      toolbar_field_border: 'rgba(16, 36, 44, 0.14)',
      toolbar_field_border_focus: '#45a1b8',
      toolbar_top_separator: 'rgba(16, 36, 44, 0.08)',
      toolbar_bottom_separator: 'rgba(16, 36, 44, 0.10)',
      bookmark_text: '#1e3239',
      popup: '#f7fbfc',
      popup_text: '#102026',
      popup_border: 'rgba(16, 36, 44, 0.12)',
      ntp_background: '#0b1a1d',
    },
    properties: { color_scheme: 'light', content_color_scheme: 'light' },
  },
  afternoon: {
    colors: {
      frame: '#cde0d5',
      frame_inactive: '#dae9e0',
      tab_background_text: '#182b22',
      tab_selected: '#eef6f1',
      tab_text: '#0e2218',
      tab_line: '#3a9b6e',
      toolbar: '#e6f1ea',
      toolbar_text: '#14271e',
      toolbar_field: '#ffffff',
      toolbar_field_text: '#102018',
      toolbar_field_border: 'rgba(16, 38, 28, 0.14)',
      toolbar_field_border_focus: '#3a9b6e',
      toolbar_top_separator: 'rgba(16, 38, 28, 0.08)',
      toolbar_bottom_separator: 'rgba(16, 38, 28, 0.10)',
      bookmark_text: '#1a3025',
      popup: '#f4faf6',
      popup_text: '#102018',
      popup_border: 'rgba(16, 38, 28, 0.12)',
      ntp_background: '#0b1a1d',
    },
    properties: { color_scheme: 'light', content_color_scheme: 'light' },
  },
  evening: {
    colors: {
      frame: '#261822',
      frame_inactive: '#2e1e28',
      tab_background_text: '#e8d7ce',
      tab_selected: '#3b242a',
      tab_text: '#fff2ea',
      tab_line: '#f29f67',
      toolbar: '#342026',
      toolbar_text: '#f7e5dc',
      toolbar_field: '#211318',
      toolbar_field_text: '#ffefe6',
      toolbar_field_border: 'rgba(255, 190, 145, 0.18)',
      toolbar_field_border_focus: '#f29f67',
      toolbar_top_separator: 'rgba(255, 190, 145, 0.10)',
      toolbar_bottom_separator: 'rgba(0, 0, 0, 0.30)',
      bookmark_text: '#edd7cb',
      popup: '#2b1a20',
      popup_text: '#ffefe6',
      popup_border: 'rgba(255, 190, 145, 0.16)',
      ntp_background: '#0b1a1d',
    },
    properties: { color_scheme: 'dark', content_color_scheme: 'dark' },
  },
  night: {
    colors: {
      frame: '#090d11',
      frame_inactive: '#0e1318',
      tab_background_text: '#9fb0ba',
      tab_selected: '#161e24',
      tab_text: '#eef4f7',
      tab_line: '#6aa8d8',
      toolbar: '#12181d',
      toolbar_text: '#d8e3e8',
      toolbar_field: '#0b1014',
      toolbar_field_text: '#eef4f7',
      toolbar_field_border: 'rgba(255, 255, 255, 0.10)',
      toolbar_field_border_focus: '#6aa8d8',
      toolbar_top_separator: 'rgba(255, 255, 255, 0.06)',
      toolbar_bottom_separator: 'rgba(0, 0, 0, 0.45)',
      bookmark_text: '#b9c8d1',
      popup: '#11171c',
      popup_text: '#eef4f7',
      popup_border: 'rgba(255, 255, 255, 0.10)',
      ntp_background: '#090d11',
    },
    properties: { color_scheme: 'dark', content_color_scheme: 'dark' },
  },
};

function computePhaseId(st, w) {
  const pick = st?.dynamicPhaseMode;
  if (pick && pick !== 'auto' && BROWSER_THEMES[pick]) return pick;
  const now = new Date();
  if (w && (Date.now() - (w.at || 0) < 3 * 60 * 60 * 1000)) {
    const sr = w.sunrise ? Date.parse(w.sunrise) : NaN;
    const ss = w.sunset ? Date.parse(w.sunset) : NaN;
    const t = now.getTime();
    if (w.isDay === false || (Number.isFinite(ss) && t >= ss) || (Number.isFinite(sr) && t < sr)) return 'night';
    if (Number.isFinite(ss) && t >= ss - 60 * 60 * 1000) return 'evening';
    if ((Number.isFinite(sr) && t < sr + 4 * 60 * 60 * 1000) || now.getHours() < 12) return 'morning';
    return 'afternoon';
  }
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 18) return 'evening';
  return 'night';
}

let lastBrowserTheme = null;
async function syncBrowserTheme(explicitPhase = null, forceEnabled = undefined) {
  const themeApi = globalThis.browser?.theme || globalThis.chrome?.theme;
  if (!themeApi?.update) return;
  try {
    const got = await chrome.storage.local.get(['state', 'wx:cache']);
    const st = got.state?.settings || {};
    const on = forceEnabled !== undefined ? forceEnabled : (!!st.dynamicWallpaper && st.dynamicBrowserTheme !== false);
    if (!on) {
      if (lastBrowserTheme !== 'reset') {
        lastBrowserTheme = 'reset';
        await themeApi.reset?.().catch(() => {});
      }
      return;
    }
    const phaseId = explicitPhase || computePhaseId(st, got['wx:cache']);
    if (phaseId === lastBrowserTheme) return;
    const theme = BROWSER_THEMES[phaseId];
    if (!theme) return;
    lastBrowserTheme = phaseId;
    await themeApi.update(theme);
  } catch { /* ignore */ }
}

syncCustomWatchScripts();
companionSyncQueue = companionSyncQueue.then(() => syncCompanionScript({ injectOpen: true }));
ambientSyncQueue = ambientSyncQueue.then(() => syncAmbientScript({ injectOpen: true }));
checkWaterReminder();
enqueueTimer(syncActiveTab);
syncBrowserTheme();

/* ---------------- messages ---------------- */

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.tab?.url?.startsWith('http')) return false;
  if (msg?.type === 'gmail-slot') {
    readGmailSlot(Number(msg.u) | 0).then(reply);
    return true;
  }
  if (msg?.type === 'sync-watch-sites') {
    watchSyncQueue = watchSyncQueue.then(() => syncCustomWatchScripts({ injectOpen: true })).then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'screentime-flush') {
    enqueueTimer(syncActiveTab).then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'sync-browser-theme') {
    syncBrowserTheme(msg.phase || null, msg.enabled).then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'sync-companion') {
    companionSyncQueue = companionSyncQueue.then(() => syncCompanionScript({ injectOpen: true })).then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'sync-ambient') {
    ambientSyncQueue = ambientSyncQueue.then(() => syncAmbientScript({ injectOpen: true })).then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
