// Water & Hydration Buddy widget: tracks daily water intake, streak, 7-day chart & next reminder.
import * as store from './store.js';
import { el } from './dom-safe.js';

const WATER_KEY = 'water:state';
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2C9.2 7.2 6 10.6 6 14.3a6 6 0 0 0 12 0c0-3.7-3.2-7.1-6-11.1z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/></svg>';

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalize(raw) {
  return {
    v: 2,
    enabled: true,
    character: 'buddy',
    walkMode: 'remind',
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

function streakOf(days, goal) {
  let n = 0;
  const now = new Date();
  for (let i = 0; i < 60; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const c = days?.[dayKey(d)] || 0;
    if (c >= goal) n++;
    else if (i === 0) continue; // today may still be in progress
    else break;
  }
  return n;
}

function minsLeft(ts) {
  if (!ts) return '—';
  const m = Math.max(0, Math.ceil((ts - Date.now()) / 60000));
  if (m === 0) return 'now';
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export const waterWidgets = {
  water: {
    name: 'Water & buddy',
    description: 'Track daily water glasses, 7-day hydration and your walking buddy.',
    icon: ICON,
    theme: {},
    size: '2x4',
    sizes: ['2x2', '2x4', '4x2', '4x4'],
    create: () => ({}),
    mount(body, w, api) {
      const countEl = el('b', { text: '0' });
      const goalEl = el('span', { text: '/ 8 glasses' });
      const minusBtn = el('button', { type: 'button', className: 'ww-btn minus', 'aria-label': 'Remove one glass', title: 'Remove 1', text: '−' });
      const plusBtn = el('button', { type: 'button', className: 'ww-btn plus', 'aria-label': 'Add one glass', title: 'Add 1 glass', text: '+1 💧' });
      const fillEl = el('span');
      const nextEl = el('span', { className: 'ww-next' });
      const streakEl = el('span', { className: 'ww-streak' });
      const chartEl = el('div', { className: 'ww-bars', 'aria-label': 'Last 7 days' });
      body.replaceChildren(el('div', { className: 'ww' },
        el('div', { className: 'ww-top' },
          el('div', { className: 'ww-stat' }, countEl, goalEl),
          el('div', { className: 'ww-acts' }, minusBtn, plusBtn),
        ),
        el('div', { className: 'ww-bar' }, fillEl),
        el('div', { className: 'ww-meta' }, nextEl, streakEl),
        chartEl,
      ));

      let ws = normalize(null);

      async function saveWater(mutator) {
        const got = await store.get(WATER_KEY).catch(() => ({}));
        ws = mutator(normalize(got[WATER_KEY]));
        draw();
        await store.set({ [WATER_KEY]: ws }).catch(() => {});
      }

      function draw() {
        const today = dayKey();
        const count = ws.days?.[today] || 0;
        const goal = ws.goal || 8;
        const pct = Math.min(100, (count / goal) * 100);
        countEl.textContent = String(count);
        goalEl.textContent = `/ ${goal} glasses`;
        fillEl.style.width = `${pct.toFixed(1)}%`;
        api.setCount(`${count}/${goal}`);
        nextEl.textContent = ws.enabled === false
          ? 'Reminders off'
          : count >= goal
            ? 'Daily goal reached!'
            : ws.reminding
              ? 'Drink water now!'
              : `Next sip in ${minsLeft(ws.nextAt)}`;
        const streak = streakOf(ws.days, goal);
        streakEl.textContent = streak ? `${streak}d streak` : '';

        const now = new Date();
        const cols = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(now);
          d.setDate(now.getDate() - i);
          const c = ws.days?.[dayKey(d)] || 0;
          const h = Math.max(8, Math.min(100, Math.round((c / goal) * 100)));
          const day = d.toLocaleDateString(undefined, { weekday: 'narrow' });
          cols.push(el('div', {
            className: `ww-col${c >= goal ? ' hit' : ''}`,
            title: `${d.toLocaleDateString()}: ${c} glasses`,
          },
            el('div', { className: 'ww-col-bar' }, el('i', { style: { height: `${h}%` } })),
            el('span', { text: day }),
          ));
        }
        chartEl.replaceChildren(...cols);
      }

      body.querySelector('.ww-btn.plus').addEventListener('click', () => {
        saveWater((s) => {
          const days = { ...(s.days || {}) };
          const today = dayKey();
          const count = (Number(days[today]) || 0) + 1;
          days[today] = count;
          const goal = Math.max(1, Number(s.goal) || 8);
          return {
            ...s,
            days,
            reminding: false,
            testAt: 0,
            goalHitDay: count >= goal ? today : null,
            nextAt: Date.now() + (s.intervalMin || 45) * 60000,
            lastDrankAt: Date.now(),
          };
        });
      });
      body.querySelector('.ww-btn.minus').addEventListener('click', () => {
        saveWater((s) => {
          const days = { ...(s.days || {}) };
          const today = dayKey();
          const count = Math.max(0, (Number(days[today]) || 0) - 1);
          days[today] = count;
          const goal = Math.max(1, Number(s.goal) || 8);
          const nextAt = count < goal && (!s.nextAt || s.nextAt <= Date.now())
            ? Date.now() + (s.intervalMin || 45) * 60000
            : s.nextAt;
          return { ...s, days, goalHitDay: count >= goal ? today : null, nextAt };
        });
      });

      store.get(WATER_KEY).then((got) => {
        ws = normalize(got[WATER_KEY]);
        if (body.isConnected) draw();
      }).catch(() => {});

      const timer = setInterval(() => {
        if (!body.isConnected) { clearInterval(timer); return; }
        draw();
      }, 30000);

      store.onChange?.((c) => {
        if (c[WATER_KEY] && body.isConnected) {
          ws = normalize(c[WATER_KEY].newValue);
          draw();
        }
      });
    },
    settings: () => [
      { actions: [
        { label: 'Remind now', run: async () => {
          const got = await store.get(WATER_KEY).catch(() => ({}));
          await store.set({ [WATER_KEY]: { ...normalize(got[WATER_KEY]), enabled: true, reminding: true } });
        } },
        { label: 'Reset today', danger: true, run: async () => {
          const got = await store.get(WATER_KEY).catch(() => ({}));
          const s = normalize(got[WATER_KEY]);
          const days = { ...(s.days || {}) };
          days[dayKey()] = 0;
          await store.set({ [WATER_KEY]: { ...s, days } });
        } },
      ] },
    ],
  },
};
