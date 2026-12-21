// Generic adapter for user-added OTT / streaming sites in "Keep watching".
// Reads state.settings.customWatchSites and tracks matching hosts when a video >= 90s plays.
(() => {
  const W = window.BetterTabWatch;
  if (!W || window.__betterTabGeneric) return;
  window.__betterTabGeneric = true;

  const MIN_LENGTH = 90;
  const hostNow = location.hostname.replace(/^www\./, '').toLowerCase();
  const hostMatches = (h) => hostNow === h || hostNow.endsWith('.' + h);

  let customSites = [];
  const loadSites = (st) => {
    customSites = Array.isArray(st?.settings?.customWatchSites) ? st.settings.customWatchSites : [];
  };
  const currentSite = () => customSites.find((s) => s?.enabled !== false && s.host && hostMatches(s.host)) || null;

  let started = false;
  function maybeStart() {
    const site = currentSite();
    if (!site || started) return;
    started = true;
    W.start({
      service: 'custom_' + site.id,
      isEnabled: () => !!currentSite() && watchedOn(),
      video() {
        if (!currentSite()) return null;
        return W.longestPlaying(MIN_LENGTH);
      },
      key: () => location.pathname + location.search,
      async describe() {
        const s = currentSite();
        if (!s) return null;
        const meta = (n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content')?.trim() || '';
        const h1 = W.clean(document.querySelector('h1')?.textContent);
        const ogTitle = W.clean(meta('og:title'));
        const docTitle = W.clean(document.title.replace(/\s*[|\-–]\s*[^|\-–]{2,32}$/, ''));
        const title = ogTitle || h1 || docTitle || s.name || hostNow;
        let poster = meta('og:image') || meta('twitter:image') || document.querySelector('video[poster]')?.poster || '';
        if (poster) {
          try { poster = new URL(poster, location.href).href; } catch { poster = ''; }
        }
        const ep = W.parseEpisode(title) || W.parseEpisode(document.title) || {};
        return {
          title: title.slice(0, 100),
          ...(ep || {}),
          poster,
          url: location.href,
        };
      },
    });
  }

  let watchSetting = true;
  const watchedOn = () => watchSetting;
  if (W.alive()) {
    chrome.storage.local.get('state').then(({ state }) => {
      watchSetting = state?.settings?.watchCustom !== false;
      loadSites(state);
      maybeStart();
    }).catch(() => {});
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch.state) {
        watchSetting = ch.state.newValue?.settings?.watchCustom !== false;
        loadSites(ch.state.newValue);
        maybeStart();
      }
    });
  }
})();
