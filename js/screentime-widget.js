// Site usage timer widget: tracks time spent on websites across 1 day, 7 days, or 1 month (30 days).
import * as store from './store.js';
import { el } from './dom-safe.js';

const ST_DAYS = 'st:days';
const RANGES = [['1d', '1D', 1], ['7d', '7D', 7], ['30d', '30D', 30]];

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="7.5"/><path d="M12 13V9.5M9.5 3.5h5M17.5 6.5l1.5-1.5"/></svg>';

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function aggregate(daysObj, numDays, filter, hidden) {
  const totals = new Map();
  const now = new Date();
  for (let i = 0; i < numDays; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const row = daysObj?.[dayKey(d)];
    if (!row) continue;
    for (const [host, sec] of Object.entries(row)) {
      totals.set(host, (totals.get(host) || 0) + (Number(sec) || 0));
    }
  }
  const hiddenSet = new Set((hidden || []).map((h) => h.toLowerCase()));
  const q = String(filter || '').trim().toLowerCase();
  const items = [...totals.entries()]
    .filter(([host, sec]) => sec > 0 && !hiddenSet.has(host.toLowerCase()) && (!q || host.toLowerCase().includes(q)))
    .sort((a, b) => b[1] - a[1]);
  const total = items.reduce((s, x) => s + x[1], 0);
  const max = items[0]?.[1] || 1;
  return { items, total, max };
}

async function flushFromBackground() {
  try {
    if (globalThis.chrome?.runtime?.id && chrome.runtime.sendMessage) {
      await chrome.runtime.sendMessage({ type: 'screentime-flush' });
    }
  } catch { /* ignore when not running as extension */ }
}

export const screentimeWidgets = {
  screentime: {
    name: 'Site timer',
    description: 'How long you used each site in the last 1 day, 7 days or month.',
    icon: ICON,
    theme: {},
    size: '2x4',
    sizes: ['2x2', '2x4', '4x2', '4x4'],
    create: () => ({ range: '1d', filter: '', hidden: [] }),
    mount(body, w, api) {
      const d = w.data;
      if (!RANGES.some(([id]) => id === d.range)) d.range = '1d';

      const totalEl = el('b', { text: '0m' });
      const spanEl = el('span', { text: 'today' });
      const tabs = el('div', { className: 'st-tabs', role: 'tablist', 'aria-label': 'Time range' });
      const list = el('ul', { className: 'st-list', 'aria-label': 'Website usage' });
      const empty = el('div', { className: 'st-empty', hidden: true, text: 'Browse websites in Firefox and your usage time shows up here.' });
      body.replaceChildren(el('div', { className: 'st' },
        el('div', { className: 'st-head' },
          el('div', { className: 'st-total' }, totalEl, spanEl),
          tabs,
        ),
        list,
        empty,
      ));
      let daysData = {};

      const rangeMeta = () => RANGES.find(([id]) => id === d.range) || RANGES[0];

      function drawTabs() {
        tabs.replaceChildren(...RANGES.map(([id, label]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.setAttribute('role', 'tab');
          b.setAttribute('aria-selected', String(d.range === id));
          b.textContent = label;
          b.addEventListener('click', () => {
            if (d.range === id) return;
            d.range = id;
            api.save();
            drawTabs();
            draw();
          });
          return b;
        }));
      }

      function draw() {
        const [, , numDays] = rangeMeta();
        const { items, total, max } = aggregate(daysData, numDays, d.filter, d.hidden);
        totalEl.textContent = fmtDur(total);
        spanEl.textContent = d.range === '1d' ? 'today' : d.range === '7d' ? 'last 7 days' : 'last 30 days';
        api.setCount(items.length ? `${items.length}` : '');
        empty.hidden = items.length > 0;
        list.hidden = !items.length;
        empty.textContent = d.filter
          ? `No usage recorded matching “${d.filter}”.`
          : 'Browse websites in Firefox and your usage time shows up here.';

        list.replaceChildren(...items.slice(0, 25).map(([host, sec]) => {
          const li = document.createElement('li');
          li.className = 'st-item';
          const a = document.createElement('a');
          a.className = 'st-row';
          a.href = `https://${host}`;
          a.target = '_blank';
          a.rel = 'noopener';
          a.title = `${host} · ${fmtDur(sec)}`;

          const ico = document.createElement('img');
          ico.className = 'st-ico';
          ico.alt = '';
          ico.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
          ico.onerror = () => {
            const badge = document.createElement('span');
            badge.className = 'st-ico-fallback';
            badge.textContent = (host[0] || '?').toUpperCase();
            ico.replaceWith(badge);
          };

          const name = document.createElement('span');
          name.className = 'st-host';
          name.textContent = host;

          const dur = document.createElement('span');
          dur.className = 'st-dur';
          dur.textContent = fmtDur(sec);

          const bar = document.createElement('span');
          bar.className = 'st-bar';
          const barFill = document.createElement('i');
          barFill.style.width = `${Math.max(4, (sec / max) * 100).toFixed(1)}%`;
          bar.append(barFill);

          a.append(ico, name, dur, bar);

          const x = document.createElement('button');
          x.type = 'button';
          x.className = 'st-x';
          x.textContent = '×';
          x.title = `Hide ${host}`;
          x.setAttribute('aria-label', `Hide ${host}`);
          x.addEventListener('click', (e) => {
            e.preventDefault(); e.stopPropagation();
            d.hidden = [...new Set([...(d.hidden || []), host])];
            api.save();
            draw();
          });

          li.append(a, x);
          return li;
        }));
      }

      async function refresh() {
        if (!body.isConnected) return;
        await flushFromBackground();
        const got = await store.get(ST_DAYS).catch(() => ({}));
        daysData = got[ST_DAYS] || {};
        if (body.isConnected) draw();
      }

      drawTabs();
      store.get(ST_DAYS).then((got) => {
        daysData = got[ST_DAYS] || {};
        if (body.isConnected) draw();
      }).catch(() => {});
      refresh();

      const onVis = () => {
        if (!body.isConnected) document.removeEventListener('visibilitychange', onVis);
        else if (!document.hidden) refresh();
      };
      document.addEventListener('visibilitychange', onVis);
      const timer = setInterval(() => {
        if (!body.isConnected) { clearInterval(timer); return; }
        if (!document.hidden) refresh();
      }, 30000);
      store.onChange?.((c) => {
        if (c[ST_DAYS] && body.isConnected) {
          daysData = c[ST_DAYS].newValue || {};
          draw();
        }
      });
    },
    settings: (w) => [
      { label: 'Default range', choice: [['1d', '1 day'], ['7d', '7 days'], ['30d', '30 days']], get: () => w.data.range || '1d', set: (v) => { w.data.range = v; } },
      { label: 'Filter site', text: true, placeholder: 'All sites (e.g. youtube.com)', get: () => w.data.filter || '', set: (v) => { w.data.filter = v.trim(); } },
      { actions: [
        { label: 'Show hidden sites', disabled: () => !(w.data.hidden || []).length, run: () => { w.data.hidden = []; } },
        { label: 'Clear timer history', danger: true, run: async () => { await store.remove([ST_DAYS, 'st:active']); } },
      ] },
    ],
  },
};
