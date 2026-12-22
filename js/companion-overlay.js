// PixelFriend-style digital companion + water reminder overlay.
// Sequences the 4 animated companion clips (enter -> ask -> yes / no-sad) cleanly on a HiDPI <canvas>
// with synced voice/chime audio, while preserving custom uploads, alternate characters, and scaling.
(() => {
  if (window.__betterTabCompanion) return;
  window.__betterTabCompanion = true;

  const KEY = 'water:state';
  const CUSTOM_KEY = 'water:customSprite';
  const IS_EXT_PAGE = location.protocol === 'moz-extension:' || location.protocol === 'chrome-extension:';
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const CELL_W = 220;
  const CELL_H = 360;
  const COLS = 8;

  const CLIPS = {
    enter: {
      url: alive() ? chrome.runtime.getURL('assets/buddy/enter_sheet.webp') : '',
      count: 25, fps: 10, walkStart: 0, walkEnd: 11, turnStart: 12,
    },
    ask: {
      url: alive() ? chrome.runtime.getURL('assets/buddy/ask_sheet.webp') : '',
      count: 30, fps: 10,
    },
    yes: {
      url: alive() ? chrome.runtime.getURL('assets/buddy/yes_sheet.webp') : '',
      count: 51, fps: 10, turnEnd: 29, walkStart: 35, walkEnd: 48,
    },
    no: {
      url: alive() ? chrome.runtime.getURL('assets/buddy/no_sheet.webp') : '',
      count: 40, fps: 10, turnEnd: 17, walkStart: 23, walkEnd: 37,
    },
  };

  const AUDIO_URLS = alive() ? {
    ask: chrome.runtime.getURL('assets/buddy/ask.ogg'),
    yes: chrome.runtime.getURL('assets/buddy/yes.ogg'),
  } : {};

  const FALLBACK_SPRITES = alive() ? {
    prompt: chrome.runtime.getURL('assets/buddy/prompt.webp'),
    yes: chrome.runtime.getURL('assets/buddy/yes.webp'),
    walk1: chrome.runtime.getURL('assets/buddy/walk1.webp'),
  } : {};

  const sheetImgs = {};
  for (const [name, cfg] of Object.entries(CLIPS)) {
    if (!cfg.url) continue;
    const im = new Image();
    im.onload = () => { if (act !== 'hidden') renderBuddyFrame(); };
    im.src = cfg.url;
    sheetImgs[name] = im;
  }
  const sheetReady = (name) => !!sheetImgs[name]?.complete && sheetImgs[name].naturalWidth >= CELL_W;

  const ALT_CHARS = {
    bot: `
      <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="7" y="1" width="2" height="1" fill="#a8f5ff"/><rect x="7" y="2" width="2" height="1" fill="#4ce3ff"/>
        <rect x="4" y="3" width="8" height="6" fill="#2bc4e8"/><rect x="5" y="4" width="6" height="4" fill="#0d2a36"/>
        <rect x="6" y="5" width="1" height="2" fill="#8ff7ff"/><rect x="9" y="5" width="1" height="2" fill="#8ff7ff"/>
        <rect x="3" y="5" width="1" height="2" fill="#7beeff"/><rect x="12" y="5" width="1" height="2" fill="#7beeff"/>
        <rect x="5" y="9" width="6" height="4" fill="#2bc4e8"/><rect x="7" y="10" width="2" height="2" fill="#9cf9ff"/>
        <rect x="3" y="9" width="2" height="3" fill="#63e4ff"/><rect x="11" y="9" width="2" height="3" fill="#63e4ff"/>
        <rect x="5" y="13" width="2" height="2" fill="#7beeff"/><rect x="9" y="13" width="2" height="2" fill="#7beeff"/>
      </svg>`,
    cat: `
      <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="4" y="2" width="2" height="2" fill="#b49bff"/><rect x="10" y="2" width="2" height="2" fill="#b49bff"/>
        <rect x="4" y="4" width="8" height="5" fill="#9878ff"/><rect x="5" y="5" width="6" height="3" fill="#1b1436"/>
        <rect x="6" y="6" width="1" height="1" fill="#7ff6ff"/><rect x="9" y="6" width="1" height="1" fill="#7ff6ff"/>
        <rect x="7" y="7" width="2" height="1" fill="#ff9fe5"/><rect x="5" y="9" width="6" height="4" fill="#9878ff"/>
        <rect x="7" y="10" width="2" height="2" fill="#d9ccff"/><rect x="2" y="9" width="3" height="2" fill="#c2adff"/>
        <rect x="5" y="13" width="2" height="2" fill="#c2adff"/><rect x="9" y="13" width="2" height="2" fill="#c2adff"/>
      </svg>`,
    fox: `
      <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="4" y="2" width="2" height="2" fill="#ffb86c"/><rect x="10" y="2" width="2" height="2" fill="#ffb86c"/>
        <rect x="4" y="4" width="8" height="5" fill="#ff944d"/><rect x="5" y="6" width="6" height="3" fill="#fff0db"/>
        <rect x="6" y="5" width="1" height="2" fill="#231209"/><rect x="9" y="5" width="1" height="2" fill="#231209"/>
        <rect x="7" y="7" width="2" height="1" fill="#231209"/><rect x="5" y="9" width="6" height="4" fill="#ff944d"/>
        <rect x="7" y="10" width="2" height="2" fill="#fff0db"/><rect x="2" y="10" width="3" height="2" fill="#ffd2a6"/>
        <rect x="5" y="13" width="2" height="2" fill="#ffad75"/><rect x="9" y="13" width="2" height="2" fill="#ffad75"/>
      </svg>`,
  };

  let activeAudio = null;
  function stopAudio() {
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.currentTime = 0; } catch { /* ignore */ }
      activeAudio = null;
    }
  }

  function playChime(happy = false) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const notes = happy ? [587.33, 880] : [659.25, 783.99];
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        const t0 = ctx.currentTime + i * 0.11;
        g.gain.setValueAtTime(0.001, t0);
        g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0);
        o.stop(t0 + 0.3);
      });
      setTimeout(() => ctx.close().catch(() => {}), 800);
    } catch { /* autoplay blocked before user gesture */ }
  }

  function playClipSound(kind) {
    if (state?.sound === false) return;
    stopAudio();
    const url = AUDIO_URLS[kind];
    if (!url || state?.character !== 'buddy') {
      playChime(kind === 'yes');
      return;
    }
    try {
      const audio = new Audio(url);
      audio.volume = 0.72;
      activeAudio = audio;
      audio.play().catch(() => playChime(kind === 'yes'));
    } catch {
      playChime(kind === 'yes');
    }
  }

  let host = null;
  let shadow = null;
  let wrap = null;
  let avatarBtn = null;
  let sprite = null;
  let imgEl = null;
  let canvasEl = null;
  let canvasCtx = null;
  let promptBox = null;
  let niceEl = null;
  let state = null;
  let customDataUrl = '';
  let manualOpen = false;
  let dragging = false;
  let dragOffset = 0;

  let act = 'hidden';
  let posX = -200;
  let dir = 1;
  let pausedUntil = 0;
  let rafId = null;
  let lastTs = 0;
  let clipName = 'enter';
  let clipFrame = 0;
  let clipAcc = 0;
  let enterTurning = false;
  let justHitGoal = false;

  const scaleFactor = () => Math.max(0.5, Math.min(2.2, (state?.scale || 100) / 100));
  const halfW = () => Math.round(78 * scaleFactor());
  const centerX = () => Math.max(24, Math.round(window.innerWidth * 0.25 - halfW()));

  function ensureDom() {
    if (host) return;
    host = document.createElement('bettertab-companion');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;display:block;';
    shadow = host.attachShadow({ mode: 'open' });
    const bottomOffset = IS_EXT_PAGE ? '100px' : '12px';
    const styleEl = document.createElement('style');
    styleEl.textContent = `
        :host { all: initial; }
        .wrap {
          position: fixed; bottom: ${bottomOffset}; left: 0;
          display: flex; flex-direction: column; align-items: center;
          pointer-events: none;
          transform: translate3d(var(--x, -200px), 0, 0);
          font-family: Inter, system-ui, -apple-system, 'Segoe UI', sans-serif;
        }
        .wrap.hidden { display: none !important; }

        .pf-prompt {
          pointer-events: auto;
          display: flex; flex-direction: column; align-items: center; text-align: center;
          margin-bottom: 4px;
          animation: pfIn .28s cubic-bezier(.2,.9,.2,1);
        }
        .pf-prompt[hidden] { display: none; }
        @keyframes pfIn { from { opacity: 0; transform: translateY(10px) scale(.94); } }
        .pf-text {
          font-weight: 800;
          font-size: 17px;
          line-height: 1.28;
          letter-spacing: -.01em;
          color: #ffd13b;
          -webkit-text-stroke: 0.7px rgba(0, 0, 0, 0.72);
          text-shadow:
            0 2px 4px rgba(0, 0, 0, 0.96),
            0 4px 14px rgba(0, 0, 0, 0.9),
            0 0 8px rgba(0, 0, 0, 0.7);
          margin-bottom: 10px;
          user-select: none;
        }
        .pf-text span { display: block; }
        .pf-btns { display: flex; gap: 10px; align-items: center; justify-content: center; }
        .pf-btn {
          border: 0;
          border-radius: 10px;
          padding: 7px 16px;
          background: #ffffff;
          color: #16181c;
          font: 700 12.5px Inter, system-ui, sans-serif;
          cursor: pointer;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.42);
          transition: transform .12s ease, background .15s ease;
        }
        .pf-btn:hover { background: #f2f4f7; transform: translateY(-1px); }
        .pf-btn:active { transform: scale(.96); }

        .pf-nice {
          pointer-events: none;
          margin-bottom: 4px;
          font-weight: 800;
          font-size: 19px;
          color: #ffd13b;
          -webkit-text-stroke: 0.7px rgba(0, 0, 0, 0.72);
          text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95), 0 0 6px rgba(0, 0, 0, 0.75);
          animation: pfNice 1.2s ease forwards;
        }
        .pf-nice[hidden] { display: none; }
        @keyframes pfNice {
          0% { opacity: 0; transform: translateY(8px) scale(.85); }
          22% { opacity: 1; transform: translateY(0) scale(1.06); }
          80% { opacity: 1; transform: translateY(-6px) scale(1); }
          100% { opacity: 0; transform: translateY(-14px); }
        }

        .avatar {
          pointer-events: auto;
          position: relative;
          width: calc(156px * var(--pf-scale, 1));
          height: calc(210px * var(--pf-scale, 1));
          padding: 0; border: 0; background: none; cursor: grab;
          display: grid; place-items: end center;
          outline: none; user-select: none;
          overflow: visible;
        }
        .avatar:active { cursor: grabbing; }
        .sprite {
          width: 100%; height: 100%;
          display: grid; place-items: end center;
          transform-origin: center bottom;
          overflow: visible;
        }
        .sprite.alt {
          width: calc(68px * var(--pf-scale, 1));
          height: calc(68px * var(--pf-scale, 1));
        }
        .sprite img {
          width: 100%; height: 100%;
          object-fit: contain; object-position: center bottom;
          display: block; pointer-events: none;
          filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.42));
        }
        .sprite canvas {
          width: calc(130px * var(--pf-scale, 1));
          height: calc(213px * var(--pf-scale, 1));
          margin-bottom: calc(-3px * var(--pf-scale, 1));
          display: block; pointer-events: none;
          filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.42));
        }
        .sprite svg {
          width: 100%; height: 100%; display: block;
          filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.45));
        }
        .sprite.flip { transform: scaleX(-1); }

        .wrap.walking.is-custom-static .sprite img { animation: customWaddle .46s ease-in-out infinite; }
        .wrap.walking.is-alt .sprite svg { animation: customWaddle .38s ease-in-out infinite; }

        @keyframes customWaddle {
          0%, 100% { transform: translateY(0) rotate(-2.5deg); }
          50% { transform: translateY(-5px) rotate(2.5deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .wrap.walking.is-custom-static .sprite img,
          .wrap.walking.is-alt .sprite svg {
            animation: none !important;
          }
        }`;

    const mk = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    };

    wrap = mk('div', 'wrap hidden');
    wrap.id = 'wrap';
    promptBox = mk('div', 'pf-prompt');
    promptBox.id = 'pfPrompt';
    promptBox.hidden = true;
    const textBox = mk('div', 'pf-text');
    const heyEl = mk('span', '', 'Hey there!');
    heyEl.id = 'pfHey';
    const qEl = mk('span', '', 'Did you drink water?');
    textBox.append(heyEl, qEl);
    const btns = mk('div', 'pf-btns');
    const yesBtn = mk('button', 'pf-btn', 'YES');
    yesBtn.type = 'button'; yesBtn.id = 'pfYes';
    const laterBtn = mk('button', 'pf-btn', 'Remind me later');
    laterBtn.type = 'button'; laterBtn.id = 'pfLater';
    btns.append(yesBtn, laterBtn);
    promptBox.append(textBox, btns);

    niceEl = mk('div', 'pf-nice', 'Nice! 💦');
    niceEl.id = 'pfNice';
    niceEl.hidden = true;

    avatarBtn = mk('button', 'avatar');
    avatarBtn.type = 'button';
    avatarBtn.id = 'avatar';
    avatarBtn.title = 'Hydration buddy — drag to move or click';
    sprite = mk('span', 'sprite');
    sprite.id = 'sprite';
    avatarBtn.append(sprite);

    wrap.append(promptBox, niceEl, avatarBtn);
    shadow.append(styleEl, wrap);

    yesBtn.addEventListener('click', (e) => { e.stopPropagation(); onYes(); });
    laterBtn.addEventListener('click', (e) => { e.stopPropagation(); onLater(); });

    let downX = 0, moved = false;
    avatarBtn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      downX = e.clientX;
      dragOffset = e.clientX - posX;
      avatarBtn.setPointerCapture(e.pointerId);
    });
    avatarBtn.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (Math.abs(e.clientX - downX) > 4) moved = true;
      posX = Math.max(-20, Math.min(window.innerWidth - halfW() * 1.4, e.clientX - dragOffset));
      wrap.style.setProperty('--x', `${posX}px`);
    });
    avatarBtn.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      try { avatarBtn.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!moved && (act === 'stroll' || act === 'prompt')) {
        manualOpen = !manualOpen;
        if (manualOpen) startAskState();
        else if (state?.walkMode === 'always') startStrollState();
        else { act = 'hidden'; renderState(); }
      }
    });

    document.addEventListener('fullscreenchange', syncFromStorage);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (act === 'yes' || act === 'exiting-right' || act === 'later' || act === 'exiting-left')) {
        act = state?.walkMode === 'always' ? 'stroll' : 'hidden';
        if (act === 'stroll') posX = -halfW() * 2;
        renderState();
      } else if (!document.hidden) {
        lastTs = 0;
        syncFromStorage();
        if (allowHere() && act !== 'hidden') startLoop();
      }
    });
    window.addEventListener('resize', () => {
      if (act === 'prompt' || act === 'yes' || act === 'later') {
        posX = centerX();
        wrap?.style.setProperty('--x', `${posX}px`);
      }
    });
    (document.body || document.documentElement).appendChild(host);
  }

  function updateStorage(mutator) {
    if (!alive()) return;
    chrome.storage.local.get(KEY).then((got) => {
      const cur = normalize(got[KEY]);
      const next = mutator(cur);
      state = next;
      return chrome.storage.local.set({ [KEY]: next });
    }).catch(() => {});
  }

  function startEnterState() {
    if (act === 'hidden' || posX < -40 || posX > window.innerWidth) {
      posX = -halfW() * 2;
    }
    dir = 1;
    enterTurning = false;
    act = 'entering';
    clipName = 'enter';
    clipFrame = 0;
    clipAcc = 0;
    renderState();
    startLoop();
  }

  function startAskState() {
    manualOpen = manualOpen || !state?.reminding;
    act = 'prompt';
    clipName = 'ask';
    clipFrame = 0;
    clipAcc = 0;
    playClipSound('ask');
    renderState();
    startLoop();
  }

  function startStrollState() {
    posX = Math.max(24, Math.min(window.innerWidth - halfW() * 2, posX < 0 ? Math.round(window.innerWidth * 0.2) : posX));
    dir = 1;
    act = 'stroll';
    clipName = 'enter';
    clipFrame = 0;
    clipAcc = 0;
    renderState();
    startLoop();
  }

  function onYes() {
    if (!Number.isFinite(posX) || posX < -halfW()) posX = centerX();
    manualOpen = false;
    playClipSound('yes');
    const today = dayKey();
    const curCount = Number(state?.days?.[today]) || 0;
    const goal = Math.max(1, Number(state?.goal) || 8);
    justHitGoal = curCount + 1 >= goal;
    act = 'yes';
    clipName = 'yes';
    clipFrame = 0;
    clipAcc = 0;
    renderState();
    startLoop();
    updateStorage((s) => {
      const days = { ...(s.days || {}) };
      const nextCount = (Number(days[today]) || 0) + 1;
      days[today] = nextCount;
      const g = Math.max(1, Number(s.goal) || 8);
      return {
        ...s,
        days,
        reminding: false,
        testAt: 0,
        goalHitDay: nextCount >= g ? today : null,
        nextAt: Date.now() + (s.intervalMin || 45) * 60000,
        lastDrankAt: Date.now(),
      };
    });
  }

  function onLater() {
    if (!Number.isFinite(posX) || posX < -halfW()) posX = centerX();
    manualOpen = false;
    justHitGoal = false;
    stopAudio();
    act = 'later';
    clipName = 'no';
    clipFrame = 0;
    clipAcc = 0;
    renderState();
    startLoop();
    updateStorage((s) => ({ ...s, reminding: false, testAt: 0, nextAt: Date.now() + 10 * 60000 }));
  }

  function normalize(raw) {
    return {
      v: 2,
      enabled: true,
      character: 'buddy',
      walkMode: 'remind',
      scale: 100,
      name: '',
      intervalMin: 45,
      goal: 8,
      sound: true,
      reminding: false,
      nextAt: Date.now() + 45 * 60000,
      days: {},
      ...(raw || {}),
    };
  }

  function allowHere() {
    if (!state?.enabled || document.fullscreenElement) return false;
    if (IS_EXT_PAGE) return state.walkMode !== 'websites';
    return state.walkMode !== 'newtab';
  }

  function isBuddySheetMode() {
    const ch = state?.character || 'buddy';
    return ch === 'buddy' && !ALT_CHARS[ch] && sheetReady(clipName);
  }

  function renderBuddyFrame() {
    if (!canvasEl || !canvasCtx || !isBuddySheetMode()) return;
    const cfg = CLIPS[clipName];
    const img = sheetImgs[clipName];
    if (!cfg || !img || !img.complete || img.naturalWidth < CELL_W) return;
    const frame = Math.max(0, Math.min(cfg.count - 1, Math.floor(clipFrame)));
    const row = Math.floor(frame / COLS);
    const col = frame % COLS;
    const sx = col * CELL_W;
    const sy = row * CELL_H;
    const flipX = act === 'stroll' && dir < 0;

    const ctx = canvasCtx;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, CELL_W, CELL_H);
    if (flipX) {
      ctx.translate(CELL_W, 0);
      ctx.scale(-1, 1);
    }
    try {
      ctx.drawImage(img, sx, sy, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    } catch { /* ignore transient image decode errors */ }
    ctx.restore();
  }

  function currentFallbackSrc() {
    if (state?.character === 'custom' && customDataUrl) return customDataUrl;
    if (act === 'yes' || act === 'exiting-right') return FALLBACK_SPRITES.yes;
    if (act === 'prompt' || act === 'later') return FALLBACK_SPRITES.prompt;
    return FALLBACK_SPRITES.walk1;
  }

  function renderSprite() {
    const ch = state?.character || 'buddy';
    const useCustom = ch === 'custom' && !!customDataUrl;
    const isAlt = !!ALT_CHARS[ch];
    sprite.classList.toggle('alt', isAlt);
    wrap.classList.toggle('is-alt', isAlt);
    wrap.classList.toggle('is-custom-static', useCustom && !customDataUrl.startsWith('data:image/gif'));

    if (isAlt) {
      if (sprite.dataset.mode !== ch) {
        sprite.dataset.mode = ch;
        imgEl = null;
        canvasEl = null;
        canvasCtx = null;
        const doc = new DOMParser().parseFromString(ALT_CHARS[ch].trim(), 'image/svg+xml');
        sprite.replaceChildren(document.importNode(doc.documentElement, true));
      }
      return;
    }

    if (isBuddySheetMode()) {
      if (!canvasEl || sprite.dataset.mode !== 'clip') {
        sprite.dataset.mode = 'clip';
        imgEl = null;
        canvasEl = document.createElement('canvas');
        canvasEl.width = CELL_W * 2;
        canvasEl.height = CELL_H * 2;
        canvasEl.setAttribute('aria-label', 'Hydration buddy');
        canvasCtx = canvasEl.getContext('2d');
        sprite.replaceChildren(canvasEl);
      }
      renderBuddyFrame();
      return;
    }

    if (!imgEl || sprite.dataset.mode !== 'img') {
      sprite.dataset.mode = 'img';
      canvasEl = null;
      canvasCtx = null;
      imgEl = document.createElement('img');
      imgEl.alt = 'Hydration buddy';
      imgEl.draggable = false;
      sprite.replaceChildren(imgEl);
    }
    const wantSrc = currentFallbackSrc();
    if (wantSrc && imgEl.src !== wantSrc) imgEl.src = wantSrc;
  }

  function renderState() {
    if (!wrap) return;
    const visible = allowHere() && act !== 'hidden';
    wrap.classList.toggle('hidden', !visible);
    if (!visible) { stopLoop(); stopAudio(); return; }

    wrap.style.setProperty('--pf-scale', String(scaleFactor()));
    renderSprite();

    const who = (state?.name || '').trim();
    shadow.getElementById('pfHey').textContent = who ? `Hey, ${who}` : 'Hey there!';

    const walking = act === 'entering' || act === 'exiting-right' || act === 'exiting-left' || (act === 'stroll' && performance.now() > pausedUntil);
    wrap.classList.toggle('walking', walking);
    sprite.classList.toggle('flip', dir < 0 && !isBuddySheetMode());

    promptBox.hidden = act !== 'prompt';
    niceEl.hidden = act !== 'yes' && act !== 'exiting-right';
    if (act === 'yes') {
      niceEl.textContent = justHitGoal ? 'Goal reached! 🎉' : 'Nice! 💦';
      niceEl.style.animation = 'none';
      void niceEl.offsetWidth;
      niceEl.style.animation = '';
    }
    wrap.style.setProperty('--x', `${posX}px`);
  }

  function step(ts) {
    // Clear the active frame handle on entry so nested startLoop() calls never think a frame is still queued.
    rafId = null;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (!dragging && allowHere()) {
      const s = scaleFactor();
      const walkSpeed = 148 * Math.max(0.78, Math.min(1.22, s));

      if (act === 'entering') {
        const cfg = CLIPS.enter;
        const target = centerX();
        const turnZonePx = 56 * s;
        clipName = 'enter';
        dir = 1;
        clipAcc += dt * cfg.fps;
        const adv = Math.floor(clipAcc);
        if (adv > 0) clipAcc -= adv;

        if (!enterTurning) {
          posX += walkSpeed * dt;
          if (adv > 0) {
            clipFrame += adv;
            if (clipFrame > cfg.walkEnd) clipFrame = cfg.walkStart + ((clipFrame - cfg.walkStart) % (cfg.walkEnd - cfg.walkStart + 1));
          }
          if (posX >= target - turnZonePx) {
            enterTurning = true;
            clipFrame = cfg.turnStart;
            clipAcc = 0;
          }
        } else {
          // Smoothly finish the final step into center while playing frames 12..24 (turn-to-front)
          const rem = Math.max(0, target - posX);
          posX += Math.min(rem, Math.max(38 * s, rem * 3.2) * dt);
          if (adv > 0) clipFrame += adv;
          if (clipFrame >= cfg.count - 1) {
            posX = target;
            startAskState();
          }
        }
      } else if (act === 'prompt') {
        clipName = 'ask';
        const cfg = CLIPS.ask;
        clipAcc += dt * cfg.fps;
        const adv = Math.floor(clipAcc);
        if (adv > 0) {
          clipAcc -= adv;
          clipFrame = (clipFrame + adv) % cfg.count;
        }
      } else if (act === 'yes') {
        clipName = 'yes';
        if (isBuddySheetMode()) {
          const cfg = CLIPS.yes;
          clipAcc += dt * cfg.fps;
          const adv = Math.floor(clipAcc);
          if (adv > 0) {
            clipAcc -= adv;
            clipFrame += adv;
            if (clipFrame >= cfg.turnEnd) {
              act = 'exiting-right';
              dir = 1;
              renderState();
            }
          }
        } else {
          clipAcc += dt;
          if (clipAcc >= 0.7) {
            clipAcc = 0;
            act = 'exiting-right';
            dir = 1;
            renderState();
          }
        }
      } else if (act === 'exiting-right') {
        clipName = 'yes';
        const cfg = CLIPS.yes;
        dir = 1;
        posX += walkSpeed * 1.35 * dt;
        clipAcc += dt * cfg.fps * 1.2;
        const adv = Math.floor(clipAcc);
        if (adv > 0) {
          clipAcc -= adv;
          clipFrame += adv;
          if (clipFrame > cfg.walkEnd) {
            clipFrame = cfg.walkStart + ((clipFrame - cfg.walkStart) % (cfg.walkEnd - cfg.walkStart + 1));
          }
        }
        if (posX >= window.innerWidth + halfW() * 2.2) {
          if (state?.walkMode === 'always') {
            posX = -halfW() * 2;
            startStrollState();
          } else {
            act = 'hidden';
            renderState();
          }
          return;
        }
      } else if (act === 'later') {
        clipName = 'no';
        if (isBuddySheetMode()) {
          const cfg = CLIPS.no;
          clipAcc += dt * cfg.fps;
          const adv = Math.floor(clipAcc);
          if (adv > 0) {
            clipAcc -= adv;
            clipFrame += adv;
            if (clipFrame >= cfg.turnEnd) {
              act = 'exiting-left';
              dir = -1;
              renderState();
            }
          }
        } else {
          clipAcc += dt;
          if (clipAcc >= 0.25) {
            clipAcc = 0;
            act = 'exiting-left';
            dir = -1;
            renderState();
          }
        }
      } else if (act === 'exiting-left') {
        clipName = 'no';
        const cfg = CLIPS.no;
        dir = -1;
        posX -= walkSpeed * 1.35 * dt;
        clipAcc += dt * cfg.fps * 1.2;
        const adv = Math.floor(clipAcc);
        if (adv > 0) {
          clipAcc -= adv;
          clipFrame += adv;
          if (clipFrame > cfg.walkEnd) {
            clipFrame = cfg.walkStart + ((clipFrame - cfg.walkStart) % (cfg.walkEnd - cfg.walkStart + 1));
          }
        }
        if (posX <= -halfW() * 2.2) {
          if (state?.walkMode === 'always') {
            posX = -halfW() * 2;
            startStrollState();
          } else {
            act = 'hidden';
            renderState();
          }
          return;
        }
      } else if (act === 'stroll') {
        if (ts > pausedUntil) {
          clipName = 'enter';
          const cfg = CLIPS.enter;
          posX += dir * 78 * s * dt;
          clipAcc += dt * 7.5;
          const adv = Math.floor(clipAcc);
          if (adv > 0) {
            clipAcc -= adv;
            clipFrame = cfg.walkStart + ((clipFrame - cfg.walkStart + adv) % (cfg.walkEnd - cfg.walkStart + 1));
          }
          const maxX = Math.max(24, window.innerWidth - halfW() * 2);
          if (posX >= maxX) { posX = maxX; dir = -1; pausedUntil = ts + 1400; }
          else if (posX <= 16) { posX = 16; dir = 1; pausedUntil = ts + 1400; }
          else if (Math.random() < 0.0025) { pausedUntil = ts + 1500 + Math.random() * 1500; }
        } else {
          clipName = 'ask';
          clipFrame = 0;
        }
      }

      if (isBuddySheetMode()) {
        if (!canvasEl || sprite.dataset.mode !== 'clip') renderSprite();
        else renderBuddyFrame();
      } else {
        sprite.classList.toggle('flip', dir < 0);
      }
      wrap.style.setProperty('--x', `${posX}px`);
    }
    if (rafId == null && allowHere() && act !== 'hidden') {
      rafId = requestAnimationFrame(step);
    }
  }

  function startLoop() {
    if (rafId != null) return;
    lastTs = 0;
    rafId = requestAnimationFrame(step);
  }
  function stopLoop() {
    if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
  }

  function syncFromStorage() {
    if (!state) return;
    ensureDom();
    if (!allowHere()) {
      act = 'hidden';
      renderState();
      return;
    }
    if (state.reminding) {
      // Only start an entrance animation on the active visible tab, never hidden background tabs.
      if (document.hidden && act === 'hidden') return;
      if (act !== 'prompt' && act !== 'entering' && act !== 'yes' && act !== 'later' && act !== 'exiting-right' && act !== 'exiting-left') {
        startEnterState();
      } else {
        renderState();
      }
      return;
    }
    if (act === 'prompt' && !manualOpen) {
      if (state.walkMode === 'always') startStrollState();
      else { act = 'hidden'; renderState(); }
      return;
    }
    if (act === 'hidden' && state.walkMode === 'always' && !document.hidden) {
      startStrollState();
      return;
    }
    if (act === 'stroll' && state.walkMode !== 'always') {
      act = 'hidden';
    }
    renderState();
    if (act === 'stroll' && !document.hidden) startLoop();
  }

  if (alive()) {
    chrome.storage.local.get([KEY, CUSTOM_KEY]).then((got) => {
      customDataUrl = typeof got[CUSTOM_KEY] === 'string' ? got[CUSTOM_KEY] : '';
      state = normalize(got[KEY]);
      if (!got[KEY] || !got[KEY].v) {
        state = { ...state, v: 2, character: 'buddy', walkMode: 'remind' };
        chrome.storage.local.set({ [KEY]: state }).catch(() => {});
      }
      syncFromStorage();
    }).catch(() => {});

    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local') return;
      if (ch[CUSTOM_KEY]) {
        customDataUrl = typeof ch[CUSTOM_KEY].newValue === 'string' ? ch[CUSTOM_KEY].newValue : '';
        renderState();
      }
      if (ch[KEY]) {
        state = normalize(ch[KEY].newValue);
        syncFromStorage();
      }
    });
  }
})();
