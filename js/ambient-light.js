// Ambient Light (Cinema Glow) for YouTube and any HTML5 video platform.
// Inspired by WesselKroos/youtube-ambilight's multi-level projector + smooth edge shadow architecture:
// - On YouTube watch pages, integrates behind #columns / #player / translucent masthead so colors spill naturally behind the UI.
// - On any other HTML5 video platform, renders an outer-feathered glow with an exact video cutout so no overflow:hidden container clips it.
// - Automatically crops black horizontal/vertical bars and smooths frame-to-frame transitions.
(() => {
  if (window.__srvTabAmbientLight) return;
  window.__srvTabAmbientLight = true;

  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;

  const KEY = 'ambient:state';
  const SW = 48;
  const SH = 27;
  const PW = 128;
  const PH = 72;
  const FRAME_MS = 40; // ~25 fps smooth temporal interpolation
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };

  const DEFAULTS = {
    enabled: true,
    mode: 'all', // 'all' | 'youtube'
    intensity: 100,
    spread: 100,
    saturation: 145,
    dim: false,
  };

  let cfg = { ...DEFAULTS };
  let host = null;
  let shadow = null;
  let dimEl = null;
  let wrap = null;
  let featherEl = null;
  let projInner = null;
  let projOuter = null;
  let ctxInner = null;
  let ctxOuter = null;
  let shadowCanvas = null;
  let shadowCtx = null;
  let ytStyleEl = null;

  let scratch = null;
  let sctx = null;
  let smoothBuf = null;
  let sbCtx = null;

  let activeVideo = null;
  let rafId = null;
  let lastDrawTs = 0;
  let hasDrawnFrame = false;
  let lastLayoutKey = '';
  let lastShadowKey = '';
  let ytBehindActive = false;
  let barCheckTick = 0;
  let crop = [0, 0, 1, 1]; // [x0, y0, x1, y1] normalized

  function normalize(raw) {
    return { ...DEFAULTS, ...(raw || {}) };
  }

  function isYouTubeHost() {
    return /(^|\.)youtube\.com$/.test(location.hostname) || /(^|\.)youtu\.be$/.test(location.hostname);
  }

  function isYouTubeWatch() {
    return isYouTubeHost() && location.pathname.startsWith('/watch');
  }

  function isYouTubeDark() {
    return document.documentElement.hasAttribute('dark')
      || getComputedStyle(document.documentElement).getPropertyValue('--yt-spec-base-background').trim() === '#0f0f0f';
  }

  function allowedHere() {
    if (cfg.enabled === false || document.fullscreenElement) return false;
    if (cfg.mode === 'youtube' && !isYouTubeHost()) return false;
    return true;
  }

  function ensureYouTubeStyle(enableBehind) {
    if (!isYouTubeWatch() || !enableBehind) {
      if (ytBehindActive) {
        ytBehindActive = false;
        document.documentElement.removeAttribute('data-srvtab-ambilight');
        document.documentElement.removeAttribute('data-srvtab-ambilight-dark');
        document.documentElement.removeAttribute('data-srvtab-ambilight-dim');
      }
      return;
    }
    if (!ytStyleEl) {
      ytStyleEl = document.createElement('style');
      ytStyleEl.id = 'srvtab-yt-ambilight-style';
      ytStyleEl.textContent = `
        html[data-srvtab-ambilight="on"] ytd-app,
        html[data-srvtab-ambilight="on"] ytd-watch-flexy,
        html[data-srvtab-ambilight="on"] ytd-watch-grid,
        html[data-srvtab-ambilight="on"] #page-manager.ytd-app,
        html[data-srvtab-ambilight="on"] #columns.ytd-watch-flexy,
        html[data-srvtab-ambilight="on"] #primary.ytd-watch-flexy,
        html[data-srvtab-ambilight="on"] #secondary.ytd-watch-flexy,
        html[data-srvtab-ambilight="on"] #full-bleed-container.ytd-watch-flexy,
        html[data-srvtab-ambilight="on"] #player-full-bleed-container.ytd-watch-flexy,
        html[data-srvtab-ambilight="on"] #cinematics.ytd-watch-flexy {
          background: transparent !important;
        }
        html[data-srvtab-ambilight="on"] #cinematics.ytd-watch-flexy {
          display: none !important;
        }
        html[data-srvtab-ambilight="on"] ytd-page-manager {
          position: relative !important;
          z-index: 1 !important;
        }
        html[data-srvtab-ambilight="on"] #masthead-container #background.ytd-masthead {
          background: rgba(255, 255, 255, 0.72) !important;
          backdrop-filter: blur(14px);
        }
        html[data-srvtab-ambilight="on"][data-srvtab-ambilight-dark="on"] #masthead-container #background.ytd-masthead {
          background: rgba(15, 15, 15, 0.62) !important;
          backdrop-filter: blur(14px);
        }
        html[data-srvtab-ambilight="on"] .html5-video-player:not(.ytp-fullscreen) {
          background: transparent !important;
        }
        html[data-srvtab-ambilight="on"] #secondary,
        html[data-srvtab-ambilight="on"] #below {
          transition: opacity .35s ease;
        }
        html[data-srvtab-ambilight="on"][data-srvtab-ambilight-dim="on"] #secondary,
        html[data-srvtab-ambilight="on"][data-srvtab-ambilight-dim="on"] #below {
          opacity: 0.38 !important;
        }
      `;
      (document.head || document.documentElement).appendChild(ytStyleEl);
    }
    ytBehindActive = true;
    document.documentElement.setAttribute('data-srvtab-ambilight', 'on');
    if (isYouTubeDark()) document.documentElement.setAttribute('data-srvtab-ambilight-dark', 'on');
    else document.documentElement.removeAttribute('data-srvtab-ambilight-dark');
  }

  function ensureDom() {
    if (host) return;
    host = document.createElement('srvtab-ambient-light');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483640;display:block;';
    shadow = host.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = `
      :host { all: initial; }
      .amb-dim {
        position: fixed; inset: 0; pointer-events: none;
        background: rgba(0, 0, 0, 0.48);
        opacity: 0; transition: opacity .35s ease;
      }
      .amb-dim.on { opacity: 1; }
      .amb-dim[hidden] { display: none !important; }
      .amb-wrap {
        position: fixed; left: 0; top: 0; pointer-events: none;
        overflow: hidden;
        transition: opacity .3s ease;
      }
      .amb-wrap[hidden] { display: none !important; }
      .amb-feather {
        position: relative; width: 100%; height: 100%;
      }
      .amb-feather.edge-mask {
        -webkit-mask-image: radial-gradient(closest-side, #000 45%, rgba(0,0,0,.55) 70%, transparent 94%);
        mask-image: radial-gradient(closest-side, #000 45%, rgba(0,0,0,.55) 70%, transparent 94%);
      }
      .amb-proj {
        position: absolute; inset: 0; width: 100%; height: 100%; display: block;
        border-radius: 18px;
      }
      .amb-shadow {
        position: absolute; inset: 0; width: 100%; height: 100%; display: block;
        pointer-events: none;
      }
    `;

    dimEl = document.createElement('div');
    dimEl.className = 'amb-dim';
    dimEl.hidden = true;

    wrap = document.createElement('div');
    wrap.className = 'amb-wrap';
    wrap.hidden = true;

    featherEl = document.createElement('div');
    featherEl.className = 'amb-feather';

    projOuter = document.createElement('canvas');
    projOuter.className = 'amb-proj amb-proj-outer';
    projOuter.width = PW;
    projOuter.height = PH;
    ctxOuter = projOuter.getContext('2d');

    projInner = document.createElement('canvas');
    projInner.className = 'amb-proj amb-proj-inner';
    projInner.width = PW;
    projInner.height = PH;
    ctxInner = projInner.getContext('2d');

    shadowCanvas = document.createElement('canvas');
    shadowCanvas.className = 'amb-shadow';
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    shadowCtx = shadowCanvas.getContext('2d');

    featherEl.append(projOuter, projInner, shadowCanvas);
    wrap.append(featherEl);
    shadow.append(styleEl, dimEl, wrap);

    scratch = document.createElement('canvas');
    scratch.width = SW;
    scratch.height = SH;
    sctx = scratch.getContext('2d', { willReadFrequently: true });

    smoothBuf = document.createElement('canvas');
    smoothBuf.width = PW;
    smoothBuf.height = PH;
    sbCtx = smoothBuf.getContext('2d');

    (document.documentElement || document.body).appendChild(host);
  }

  function mountHost(behindYouTube) {
    if (!host) return;
    if (behindYouTube) {
      const ytdApp = document.querySelector('ytd-app');
      if (ytdApp) {
        host.style.zIndex = '0';
        if (host.parentElement !== ytdApp) ytdApp.prepend(host);
        return;
      }
    }
    host.style.zIndex = '2147483640';
    const root = document.documentElement || document.body;
    if (host.parentElement !== root) root.appendChild(host);
  }

  function visibleVideoRect(video) {
    const r = video.getBoundingClientRect();
    let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
    let cur = video.parentElement;
    for (let i = 0; i < 5 && cur && cur !== document.body && cur !== document.documentElement; i++) {
      const cs = getComputedStyle(cur);
      const ov = cs.overflow + ' ' + cs.overflowX + ' ' + cs.overflowY;
      if (ov.includes('hidden') || ov.includes('clip')) {
        const cr = cur.getBoundingClientRect();
        left = Math.max(left, cr.left);
        top = Math.max(top, cr.top);
        right = Math.min(right, cr.right);
        bottom = Math.min(bottom, cr.bottom);
      }
      cur = cur.parentElement;
    }
    return {
      left,
      top,
      right,
      bottom,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    };
  }

  function pickActiveVideo() {
    if (!allowedHere() || document.hidden) return null;
    const videos = document.querySelectorAll('video');
    if (!videos.length) return null;

    let best = null;
    let bestScore = 0;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    for (const v of videos) {
      if (!v.isConnected || v.mediaKeys) continue;
      if (isYouTubeHost() && v.closest('ytd-video-preview, ytd-miniplayer')) continue;
      const cs = getComputedStyle(v);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

      const box = visibleVideoRect(v);
      if (box.width < 220 || box.height < 130) continue;
      const onScreenW = Math.min(box.right, vw) - Math.max(box.left, 0);
      const onScreenH = Math.min(box.bottom, vh) - Math.max(box.top, 0);
      if (onScreenW < 120 || onScreenH < 80) continue;

      const playing = !v.paused && !v.ended && v.readyState >= 2;
      const ready = v.readyState >= 2 && (playing || v.currentTime > 0);
      if (!ready) continue;

      const area = onScreenW * onScreenH;
      const score = area * (playing ? 10 : 1);
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  function topStickyMargin() {
    if (!isYouTubeHost()) return 0;
    const mast = document.getElementById('masthead-container');
    if (!mast) return 0;
    const mr = mast.getBoundingClientRect();
    return mr.height > 0 && mr.bottom > 0 && mr.top <= 4 ? Math.round(mr.bottom) : 0;
  }

  // Draws an exponential ease-out background fade overlay (like WesselKroos ProjectorShadow)
  // so the ambient glow melts seamlessly into YouTube's dark/light page background.
  function paintProjectorShadow(bgRgb, boxW, boxH, wrapW, wrapH) {
    if (!shadowCtx) return;
    const key = `${bgRgb.join(',')},${Math.round(boxW)},${Math.round(boxH)},${wrapW},${wrapH}`;
    if (key === lastShadowKey) return;
    lastShadowKey = key;

    const S = 256;
    shadowCtx.clearRect(0, 0, S, S);
    const padXFrac = Math.min(0.44, Math.max(0.05, (wrapW - boxW) / 2 / wrapW));
    const padYFrac = Math.min(0.44, Math.max(0.05, (wrapH - boxH) / 2 / wrapH));

    const drawAxisFade = (horizontal) => {
      const p = horizontal ? padXFrac : padYFrac;
      const grad = horizontal
        ? shadowCtx.createLinearGradient(0, 0, S, 0)
        : shadowCtx.createLinearGradient(0, 0, 0, S);
      const steps = 16;
      const [r, g, b] = bgRgb;
      // Left/top outer edge (100% opaque bg by u=0.08 inward) -> video edge -> right/bottom outer edge
      for (let i = 0; i <= steps; i++) {
        const u = i / steps; // 0 = outer edge, 1 = video border
        const t = Math.max(0, (u - 0.08) / 0.92);
        const alpha = Math.pow(1 - t, 1.85);
        grad.addColorStop(Math.min(0.44, u * p), `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
      }
      grad.addColorStop(0.49, `rgba(${r},${g},${b},0)`);
      grad.addColorStop(0.51, `rgba(${r},${g},${b},0)`);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps; // 0 = video border, 1 = outer edge
        const t = Math.min(1, u / 0.92);
        const alpha = Math.pow(t, 1.85);
        grad.addColorStop(Math.max(0.56, Math.min(1, 1 - p + u * p)), `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
      }
      shadowCtx.fillStyle = grad;
      shadowCtx.fillRect(0, 0, S, S);
    };

    drawAxisFade(true);
    drawAxisFade(false);
  }

  function syncLayout(video) {
    if (!wrap || !video) return false;
    const box = visibleVideoRect(video);
    if (box.width < 220 || box.height < 130) return false;

    const useYtBehind = isYouTubeWatch() && !!document.querySelector('ytd-app');
    ensureYouTubeStyle(useYtBehind);
    mountHost(useYtBehind);

    const spreadScale = Math.max(0.5, Math.min(1.8, (cfg.spread || 100) / 100));
    // WesselKroos-style generous bloom envelope around the player
    const padX = Math.round(Math.max(150, box.width * 0.28) * spreadScale);
    const padY = Math.round(Math.max(140, box.height * 0.36) * spreadScale);
    const wrapL = Math.round(box.left - padX);
    const wrapT = Math.round(box.top - padY);
    const wrapW = Math.round(box.width + padX * 2);
    const wrapH = Math.round(box.height + padY * 2);

    const topGuard = useYtBehind ? 0 : Math.max(0, topStickyMargin() - wrapT);
    const cutL = Math.round(box.left - wrapL);
    const cutT = Math.max(topGuard, Math.round(box.top - wrapT));
    const cutR = Math.round(cutL + box.width);
    const cutB = Math.max(cutT, Math.round(box.top - wrapT + box.height));

    const intScale = Math.max(0.35, Math.min(1.5, (cfg.intensity || 100) / 100));
    const sat = Math.round(cfg.saturation || 145);
    const ytDark = isYouTubeDark();
    const pausedMul = video.paused ? 0.68 : 1;
    const innerBlur = Math.round(36 * spreadScale);
    const outerBlur = Math.round(82 * spreadScale);
    const innerOp = Math.min(0.95, 0.72 * intScale * pausedMul).toFixed(3);
    const outerOp = Math.min(0.85, 0.50 * intScale * pausedMul).toFixed(3);

    const key = `${useYtBehind},${ytDark},${wrapL},${wrapT},${wrapW},${wrapH},${cutL},${cutT},${cutR},${cutB},${topGuard},${innerBlur},${outerBlur},${sat},${innerOp},${outerOp},${cfg.dim}`;
    if (key !== lastLayoutKey) {
      lastLayoutKey = key;
      wrap.style.left = `${wrapL}px`;
      wrap.style.top = `${wrapT}px`;
      wrap.style.width = `${wrapW}px`;
      wrap.style.height = `${wrapH}px`;

      if (useYtBehind) {
        // Behind YouTube UI: no polygon hole needed, ProjectorShadow melts edges into page background
        wrap.style.clipPath = '';
        featherEl.classList.remove('edge-mask');
        shadowCanvas.hidden = false;
        const bgRgb = ytDark ? [15, 15, 15] : [255, 255, 255];
        paintProjectorShadow(bgRgb, box.width, box.height, wrapW, wrapH);
      } else {
        // Universal overlay on any other site: clip out video box on outer wrap + feather inner container
        wrap.style.clipPath = `polygon(evenodd, 0 ${topGuard}px, ${wrapW}px ${topGuard}px, ${wrapW}px ${wrapH}px, 0 ${wrapH}px, 0 ${topGuard}px, ${cutL}px ${cutT}px, ${cutL}px ${cutB}px, ${cutR}px ${cutB}px, ${cutR}px ${cutT}px, ${cutL}px ${cutT}px)`;
        featherEl.classList.add('edge-mask');
        shadowCanvas.hidden = true;
      }

      const bright = useYtBehind && !ytDark ? 1.05 : 1.18;
      projInner.style.filter = `blur(${innerBlur}px) saturate(${sat}%) brightness(${bright})`;
      projInner.style.opacity = innerOp;
      projInner.style.transform = `scale(${(box.width + padX * 0.85) / wrapW}, ${(box.height + padY * 0.85) / wrapH})`;

      projOuter.style.filter = `blur(${outerBlur}px) saturate(${Math.round(sat * 1.08)}%) brightness(${bright})`;
      projOuter.style.opacity = outerOp;

      if (cfg.dim && !video.paused && !video.ended) {
        if (useYtBehind) {
          document.documentElement.setAttribute('data-srvtab-ambilight-dim', 'on');
          dimEl.classList.remove('on');
          dimEl.hidden = true;
        } else {
          document.documentElement.removeAttribute('data-srvtab-ambilight-dim');
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const dTop = Math.max(0, Math.round(box.top));
          const dLeft = Math.max(0, Math.round(box.left));
          const dRight = Math.min(vw, Math.round(box.right));
          const dBot = Math.min(vh, Math.round(box.bottom));
          const mTop = topStickyMargin();
          dimEl.style.clipPath = `polygon(evenodd, 0 ${mTop}px, ${vw}px ${mTop}px, ${vw}px ${vh}px, 0 ${vh}px, 0 ${mTop}px, ${dLeft}px ${dTop}px, ${dLeft}px ${dBot}px, ${dRight}px ${dBot}px, ${dRight}px ${dTop}px, ${dLeft}px ${dTop}px)`;
          dimEl.hidden = false;
          requestAnimationFrame(() => dimEl?.classList.add('on'));
        }
      } else {
        document.documentElement.removeAttribute('data-srvtab-ambilight-dim');
        dimEl.classList.remove('on');
        dimEl.hidden = true;
      }
    }
    return true;
  }

  // Horizontal & vertical black-bar detection on the 48x27 scratch canvas
  function detectBars() {
    try {
      const data = sctx.getImageData(0, 0, SW, SH).data;
      const rowBright = (y) => {
        let sum = 0;
        for (let x = 4; x < SW - 4; x++) {
          const i = (y * SW + x) * 4;
          sum += data[i] + data[i + 1] + data[i + 2];
        }
        return sum / ((SW - 8) * 3);
      };
      const colBright = (x) => {
        let sum = 0;
        for (let y = 3; y < SH - 3; y++) {
          const i = (y * SW + x) * 4;
          sum += data[i] + data[i + 1] + data[i + 2];
        }
        return sum / ((SH - 6) * 3);
      };

      let top = 0;
      while (top < 6 && rowBright(top) < 12) top++;
      let bot = SH;
      while (bot > SH - 6 && rowBright(bot - 1) < 12) bot--;
      if (bot - top < 10) { top = 0; bot = SH; }

      let left = 0;
      while (left < 10 && colBright(left) < 12) left++;
      let right = SW;
      while (right > SW - 10 && colBright(right - 1) < 12) right--;
      if (right - left < 16) { left = 0; right = SW; }

      crop = [left / SW, top / SH, right / SW, bot / SH];
    } catch {
      crop = [0, 0, 1, 1];
    }
  }

  function sampleFrame(video, forceSnap = false) {
    if (!ctxInner || !ctxOuter || !sbCtx || !video || video.readyState < 2 || video.mediaKeys) return false;
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (vw < 16 || vh < 16) return false;

    try {
      if (barCheckTick % 18 === 0) {
        sctx.drawImage(video, 0, 0, SW, SH);
        detectBars();
      }
      barCheckTick++;

      const sx = vw * crop[0];
      const sy = vh * crop[1];
      const sw = Math.max(1, vw * (crop[2] - crop[0]));
      const sh = Math.max(1, vh * (crop[3] - crop[1]));

      // Temporal smoothing buffer prevents jarring flicker on fast cuts
      sbCtx.save();
      sbCtx.globalAlpha = forceSnap || !hasDrawnFrame ? 1 : 0.24;
      sbCtx.drawImage(video, sx, sy, sw, sh, 0, 0, PW, PH);
      sbCtx.restore();

      ctxInner.drawImage(smoothBuf, 0, 0, PW, PH);
      ctxOuter.drawImage(smoothBuf, 0, 0, PW, PH);
      hasDrawnFrame = true;
      return true;
    } catch {
      return false;
    }
  }

  function hideGlow() {
    activeVideo = null;
    hasDrawnFrame = false;
    lastLayoutKey = '';
    crop = [0, 0, 1, 1];
    barCheckTick = 0;
    ensureYouTubeStyle(false);
    if (wrap) wrap.hidden = true;
    if (dimEl) { dimEl.classList.remove('on'); dimEl.hidden = true; }
    stopLoop();
  }

  function step(ts) {
    rafId = null;
    const v = activeVideo;
    if (!v || !v.isConnected || !allowedHere() || document.hidden) {
      hideGlow();
      return;
    }
    if (!syncLayout(v)) {
      hideGlow();
      return;
    }
    wrap.hidden = false;

    const playing = !v.paused && !v.ended && v.readyState >= 2;
    if (ts - lastDrawTs >= FRAME_MS) {
      lastDrawTs = ts;
      if (playing || !hasDrawnFrame) sampleFrame(v, !hasDrawnFrame);
    }

    if (playing) {
      rafId = requestAnimationFrame(step);
    }
  }

  function startLoop() {
    if (rafId != null) return;
    rafId = requestAnimationFrame(step);
  }

  function stopLoop() {
    if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
  }

  function refresh() {
    if (!allowedHere() || document.hidden) {
      hideGlow();
      return;
    }
    ensureDom();
    const candidate = pickActiveVideo();
    if (!candidate) {
      hideGlow();
      return;
    }
    if (candidate !== activeVideo) {
      activeVideo = candidate;
      hasDrawnFrame = false;
      barCheckTick = 0;
      crop = [0, 0, 1, 1];
      lastLayoutKey = '';
      if (sbCtx) sbCtx.clearRect(0, 0, PW, PH);
      if (ctxInner) ctxInner.clearRect(0, 0, PW, PH);
      if (ctxOuter) ctxOuter.clearRect(0, 0, PW, PH);
    }
    lastLayoutKey = '';
    if (syncLayout(activeVideo)) {
      wrap.hidden = false;
      if (!hasDrawnFrame) sampleFrame(activeVideo, true);
      startLoop();
    } else {
      hideGlow();
    }
  }

  document.addEventListener('play', (e) => {
    if (e.target instanceof HTMLVideoElement) refresh();
  }, true);
  document.addEventListener('playing', (e) => {
    if (e.target instanceof HTMLVideoElement) refresh();
  }, true);
  document.addEventListener('pause', (e) => {
    if (e.target === activeVideo) { lastLayoutKey = ''; refresh(); }
  }, true);
  document.addEventListener('ended', (e) => {
    if (e.target === activeVideo) { lastLayoutKey = ''; refresh(); }
  }, true);
  document.addEventListener('fullscreenchange', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('resize', () => { if (activeVideo) { lastLayoutKey = ''; syncLayout(activeVideo); } }, { passive: true });
  window.addEventListener('scroll', () => {
    if (!activeVideo) return;
    if (!syncLayout(activeVideo) || pickActiveVideo() !== activeVideo) refresh();
  }, { passive: true });
  window.addEventListener('yt-navigate-finish', () => setTimeout(refresh, 250));
  window.addEventListener('popstate', () => setTimeout(refresh, 250));

  setInterval(() => {
    if (!document.hidden && allowedHere()) refresh();
  }, 1500);

  if (alive()) {
    chrome.storage.local.get(KEY).then((got) => {
      cfg = normalize(got[KEY]);
      refresh();
    }).catch(() => {});

    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || !ch[KEY]) return;
      cfg = normalize(ch[KEY].newValue);
      lastLayoutKey = '';
      refresh();
    });
  }
})();
