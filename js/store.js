// Everything is stored on the phone (localStorage). Nothing leaves the device.
const KEY = 'tempo.v1';

const DEFAULTS = {
  mode: null, // 'live' | 'demo' | null (not set up yet)
  profile: { maxHr: 196, restHr: 50, sleepBaseline: 470 }, // sleepBaseline in minutes
  settings: { lowBattery: true, morningSummary: true, autoDetect: true, simpleMode: false },
  alarm: { mins: 390, days: [true, true, true, true, true, false, false] },
  band: { name: null, battery: null, lastSync: null },
  minutes: {}, // 'YYYY-MM-DDTHH:MM' -> { hr, rr: [ms...] }
  workouts: [], // { id, type, start, end, avgHr, maxHr, strain, source }
  dismissed: [] // detected-workout ids the user said were not workouts
};

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    return { ...structuredClone(DEFAULTS), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  }, 300);
}

export const store = {
  get: () => state,
  set(patch) { state = { ...state, ...patch }; save(); listeners.forEach((f) => f(state)); },
  update(fn) { fn(state); save(); listeners.forEach((f) => f(state)); },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  reset() { state = structuredClone(DEFAULTS); save(); listeners.forEach((f) => f(state)); }
};

export const minuteKey = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// Live samples are averaged into one record per minute.
const pending = { key: null, hrs: [], rr: [] };
export function logSample(hr, rr) {
  const key = minuteKey(new Date());
  if (pending.key && pending.key !== key) flushMinute();
  pending.key = key;
  if (hr > 25 && hr < 230) pending.hrs.push(hr);
  pending.rr.push(...rr.filter((v) => v > 270 && v < 2000));
}
export function flushMinute() {
  if (!pending.key || !pending.hrs.length) return;
  const hr = Math.round(pending.hrs.reduce((a, b) => a + b, 0) / pending.hrs.length);
  const k = pending.key, rr = pending.rr.slice(0, 200);
  store.update((s) => { s.minutes[k] = { hr, rr }; s.band.lastSync = Date.now(); });
  pending.key = null; pending.hrs = []; pending.rr = [];
  if (k.endsWith(':00')) prune();
}

// Keeps storage small: beat-to-beat data for 2 days, minute heart rate for 30 days.
export function prune() {
  const now = Date.now();
  store.update((s) => {
    for (const k of Object.keys(s.minutes)) {
      const age = now - new Date(k).getTime();
      if (age > 30 * 864e5) delete s.minutes[k];
      else if (age > 2 * 864e5 && s.minutes[k].rr) {
        const rr = s.minutes[k].rr;
        if (rr.length > 2) {
          let sum = 0;
          for (let i = 1; i < rr.length; i++) sum += (rr[i] - rr[i - 1]) ** 2;
          s.minutes[k].v = Math.round(Math.sqrt(sum / (rr.length - 1)));
        }
        delete s.minutes[k].rr;
      }
    }
  });
}
