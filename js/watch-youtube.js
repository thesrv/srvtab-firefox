// YouTube adapter for "Keep watching".
// Tracks /watch?v=... and /live/... videos (>= 60s), skipping ads and Shorts.
(() => {
  const W = window.BetterTabWatch;
  if (!W || window.__betterTabYoutube) return;
  window.__betterTabYoutube = true;

  function videoId() {
    if (location.pathname.startsWith('/shorts/')) return null;
    if (location.pathname === '/watch') return new URLSearchParams(location.search).get('v') || null;
    const live = location.pathname.match(/^\/live\/([A-Za-z0-9_-]{6,})/);
    return live ? live[1] : null;
  }

  function mainVideo() {
    if (!videoId()) return null;
    const player = document.querySelector('#movie_player');
    if (player?.classList.contains('ad-showing') || player?.classList.contains('ad-interrupting')) return null;
    const v = player?.querySelector('video.html5-main-video') || W.longestPlaying(60);
    if (!v || !Number.isFinite(v.duration) || v.duration < 60 || v.currentTime < 3) return null;
    return v;
  }

  W.start({
    service: 'youtube',
    settingKey: 'watchYoutube',
    video: mainVideo,
    key: () => videoId() || '',
    async describe(v) {
      const id = videoId();
      if (!id) return null;
      const rawTitle = W.clean(
        document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #above-the-fold #title h1, #title h1 yt-formatted-string')?.textContent
        || document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/i, ''),
      );
      const channel = W.clean(
        document.querySelector('#owner #channel-name a, ytd-watch-metadata ytd-channel-name a')?.textContent,
      );
      const t = Math.max(0, Math.floor(v.currentTime));
      return {
        title: rawTitle || 'YouTube',
        sub: channel || '',
        poster: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}&t=${t}s`,
      };
    },
  });
})();
