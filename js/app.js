import { store, prune } from './store.js';
import { demoMinutes } from './demo.js';
import * as M from './metrics.js';
import * as V from './views.js';
import * as BLE from './ble.js';
import { buildAlarm, toHex } from './protocol.js';

const root = document.getElementById('app');
let live = BLE.liveState();
const ui = { trendDays: 14, detType: 'Run' };
const wk = { type: 'Run', running: false, start: null, pausedMs: 0, pausedAt: null, samples: [] };
let wkTimer = null;

/* ---------- Background sparkles ---------- */
(function sparkles() {
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const box = document.createElement('div');
  box.className = 'sparks';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 32; i++) {
    const sz = (1.2 + rnd() * 2).toFixed(1);
    const s = document.createElement('span');
    s.className = 'spark';
    s.style.cssText = `left:${(rnd() * 96 + 2).toFixed(1)}%;top:${(rnd() * 96 + 2).toFixed(1)}%;width:${sz}px;height:${sz}px;animation-delay:${(rnd() * 3).toFixed(2)}s;animation-duration:${(2 + rnd() * 2.4).toFixed(2)}s`;
    box.appendChild(s);
  }
  root.before(box);
})();

/* ---------- Data for the screens ---------- */
function context() {
  const s = store.get();
  const minutes = s.mode === 'demo' ? demoMinutes() : s.minutes;
  const p = s.profile;
  const now = new Date();
  const rec = M.recoveryFor(minutes, now, p);
  const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
  const detected = s.settings.autoDetect ? M.detectWorkouts(minutes, now, p, s.workouts, s.dismissed) : [];
  const todayWorkouts = s.workouts.filter((w) => w.start >= +dayStart);
  const c = { s, minutes, p, live, rec, todaySum: rec.today, detected, todayWorkouts, btAvailable: BLE.bluetoothAvailable(), ...ui, wk, diag: BLE.diag, testPacket: toHex(buildAlarm(1, Math.floor(Date.now() / 1000) + 60)) };
  if (route().name === 'trends') {
    c.trend = [];
    for (let i = ui.trendDays - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 864e5);
      const r = M.recoveryFor(minutes, d, p);
      c.trend.push({ rec: r.score, hrv: r.today.sleep?.hrv ?? null, rhr: r.today.sleep?.rhr ?? null, sleep: r.today.sleep?.asleep ?? null, strain: r.today.strain });
    }
  }
  if (wk.samples.length) {
    const hrs = wk.samples.map((x) => x.hr);
    c.wkAvg = Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length);
    c.wkMax = Math.max(...hrs);
    c.wkStrain = workoutStrain(p);
  }
  c.wkHr = s.mode === 'demo' ? (wk.samples.length ? wk.samples[wk.samples.length - 1].hr : 64) : live.hr;
  return c;
}

function workoutStrain(p) {
  const perMin = [];
  for (let i = 0; i < wk.samples.length; i += 60) {
    const chunk = wk.samples.slice(i, i + 60);
    perMin.push({ hr: chunk.reduce((a, b) => a + b.hr, 0) / chunk.length, w: chunk.length / 60 });
  }
  // Partial last minute counts proportionally.
  const full = perMin.filter((m) => m.w >= 1);
  const part = perMin.find((m) => m.w < 1);
  let s = M.strainOf(full, p);
  if (part) s = Math.max(s, M.strainOf([...full, part], p) * 0.5 + s * 0.5);
  return s;
}

/* ---------- Routing ---------- */
function route() {
  const [name = 'today', arg] = location.hash.replace(/^#\/?/, '').split('/');
  return { name, arg };
}

function render() {
  const s = store.get();
  let { name, arg } = route();
  if (!s.mode && name !== 'welcome') { location.replace('#/welcome'); return; }
  const c = context();
  const view = { welcome: V.welcome, today: V.today, recovery: V.recovery, strain: V.strain, workout: V.workout, detected: (x) => V.detected(x, arg), sleep: V.sleep, trends: V.trends, settings: V.settings, alarm: V.alarm }[name] || V.today;
  const y = window.scrollY;
  root.innerHTML = view(c);
  window.scrollTo(0, y);
  document.title = 'TEMPO';
}

window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
store.subscribe(() => { M.clearCache(); });

BLE.onLive((l) => {
  const prev = live;
  live = l;
  const n = route().name;
  if (n === 'today' || n === 'welcome' || n === 'workout' || n === 'sleep') render();
  else if ((n === 'settings' || n === 'alarm') && document.activeElement?.tagName !== 'INPUT') render();
  if (l.status === 'connected' && prev.status !== 'connected' && n === 'welcome') location.hash = '#/today';
});

/* ---------- Workout recording ---------- */
function tickWorkout() {
  if (!wk.running) return;
  const s = store.get();
  let hr = live.hr;
  if (s.mode === 'demo') {
    const last = wk.samples.length ? wk.samples[wk.samples.length - 1].hr : 70;
    hr = Math.round(Math.min(172, last + (150 - last) * 0.04 + (Math.random() - 0.5) * 4));
  }
  if (hr) wk.samples.push({ t: Date.now(), hr });
  if (route().name === 'workout') render();
}

function endWorkout() {
  const s = store.get();
  if (wk.samples.length > 30) {
    const hrs = wk.samples.map((x) => x.hr);
    const w = {
      id: 'w-' + wk.start, type: wk.type, start: wk.start, end: Date.now(),
      avgHr: Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length), maxHr: Math.max(...hrs),
      strain: workoutStrain(s.profile), source: 'recorded'
    };
    store.update((st) => { st.workouts.push(w); });
  }
  clearInterval(wkTimer);
  Object.assign(wk, { running: false, start: null, pausedMs: 0, pausedAt: null, samples: [] });
  location.hash = '#/strain';
}

// Next time the alarm should go off, from its time and repeat days (Mon = 0).
function nextAlarm() {
  const a = store.get().alarm, now = new Date();
  for (let i = 0; i < 8; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i);
    d.setHours(Math.floor(a.mins / 60), a.mins % 60, 0, 0);
    if (d > now && a.days[(d.getDay() + 6) % 7]) return d;
  }
  return null;
}

function alertNote(msg) { ui.alarmMsg = msg; }

/* ---------- Actions ---------- */
const actions = {
  async connect() {
    try { await BLE.pickBand(); location.hash = '#/today'; } catch (e) { console.warn(e); render(); }
  },
  // Opening the band picker must be the first thing the tap does (browsers only allow it
  // straight from a tap), so Reconnect always shows the picker unless the band is still remembered.
  async reconnect() {
    try {
      if (BLE.hasDevice()) await BLE.reconnect();
      else await BLE.pickBand();
    } catch (e) {
      console.warn(e);
      if (BLE.hasDevice()) { try { await BLE.pickBand(); } catch { /* user closed the picker */ } }
    }
    render();
  },
  async sync() { try { await BLE.startSync(); } catch (e) { alertNote(e.message); } render(); },
  async 'sync-stop'() { await BLE.stopSync(); render(); },
  async disconnect() { await BLE.disconnect(); render(); },
  demo() { store.set({ mode: 'demo' }); location.hash = '#/today'; },
  mode() { store.set({ mode: store.get().mode === 'demo' ? 'live' : 'demo' }); render(); },
  toggle(el) { const k = el.dataset.k; store.update((s) => { s.settings[k] = !s.settings[k]; }); render(); },
  trend(el) { ui.trendDays = +el.dataset.v; render(); },
  'wk-type'(el) { wk.type = el.dataset.v; render(); },
  'wk-toggle'() {
    if (!wk.start) { wk.start = Date.now(); wk.running = true; clearInterval(wkTimer); wkTimer = setInterval(tickWorkout, 1000); }
    else if (wk.running) { wk.running = false; wk.pausedAt = Date.now(); }
    else { wk.pausedMs += Date.now() - wk.pausedAt; wk.pausedAt = null; wk.running = true; }
    render();
  },
  'wk-end'() { endWorkout(); },
  'det-type'(el) { ui.detType = el.dataset.v; render(); },
  'det-save'(el) {
    const c = context();
    const w = c.detected.find((d) => d.id === el.dataset.id);
    if (w) store.update((s) => { s.workouts.push({ ...w, id: 'w-' + w.start, type: ui.detType, source: 'detected' }); });
    location.hash = '#/strain';
  },
  'det-dismiss'(el) { store.update((s) => { s.dismissed.push(el.dataset.id); }); location.hash = '#/today'; },
  async 'buzz-test'() {
    try { await BLE.setBandAlarm(new Date(Date.now() + 10000)); ui.alarmMsg = 'Buzzing in about 10 seconds. Afterwards, tap "Send alarm to band" to put your real alarm back.'; }
    catch (e) { ui.alarmMsg = 'Could not reach the band: ' + e.message; }
    render();
  },
  async 'alarm-send'() {
    const when = nextAlarm();
    if (!when) { ui.alarmMsg = 'Pick at least one day first.'; render(); return; }
    try { await BLE.setBandAlarm(when); store.update((s) => { s.band.alarmSet = +when; }); ui.alarmMsg = null; }
    catch (e) { ui.alarmMsg = 'Could not reach the band: ' + e.message; }
    render();
  },
  'alarm-step'(el) { store.update((s) => { s.alarm.mins = (s.alarm.mins + Number(el.dataset.v) + 1440) % 1440; }); render(); },
  'alarm-day'(el) { const i = +el.dataset.v; store.update((s) => { s.alarm.days[i] = !s.alarm.days[i]; }); render(); },
  export() {
    const mins = store.get().minutes;
    const rows = ['time,heart_rate,hrv_ms'];
    for (const [k, m] of Object.entries(mins).sort()) rows.push(`${k},${m.hr},${m.v ?? (M.rmssd(m.rr) ? Math.round(M.rmssd(m.rr)) : '')}`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' }));
    a.download = `tempo-${M.dayKey(new Date())}.csv`;
    a.click();
  },
  reset() {
    if (confirm('Erase all TEMPO data on this phone? This cannot be undone.')) { BLE.disconnect(); store.reset(); location.hash = '#/welcome'; }
  }
};

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el); }
});
root.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.action === 'profile') {
    const v = Math.round(Number(el.value));
    const ok = el.dataset.k === 'maxHr' ? v >= 120 && v <= 230 : v >= 30 && v <= 100;
    if (ok) store.update((s) => { s.profile[el.dataset.k] = v; });
    render();
  }
});

/* ---------- Start ---------- */
function splash() {
  const el = document.getElementById('splash');
  if (!el) return;
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 1700);
}

render();
splash();
prune();
if (store.get().mode === 'live') Promise.race([BLE.reconnect(), new Promise((r) => setTimeout(r, 8000))]).catch(() => {}).finally(render);
setInterval(() => { if (route().name === 'today') render(); }, 60000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
