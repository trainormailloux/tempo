// TEMPO scoring. Built on what Whoop has said publicly:
// - Recovery (0–100%) uses HRV, resting heart rate, sleep and respiratory rate.
// - HRV is taken from deep sleep (here: the calmest stretch of the night).
// - Strain is 0–21 and gets harder to raise as it climbs, based on heart rate vs your max.
// The exact formulas below are TEMPO's own and can be tuned in one place (TUNING).

export const TUNING = {
  strainK: 135, // bigger = harder to build strain
  recovery: { base: 50, hrv: 22, rhr: 14, sleep: 18 },
  sleepZoneBuffer: 1.18, // a minute counts as "resting" below restHr * this + 4
  workoutMinMinutes: 10,
  workoutZoneFloor: 0.5 // fraction of heart-rate reserve that counts as exercise
};

const DAY = 864e5;
export const dayKey = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const parseKey = (k) => new Date(k);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(mean(a.map((x) => (x - m) ** 2))) : null; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function rmssd(rr) {
  if (!rr || rr.length < 3) return null;
  let s = 0;
  for (let i = 1; i < rr.length; i++) s += (rr[i] - rr[i - 1]) ** 2;
  return Math.sqrt(s / (rr.length - 1));
}

// Minutes between two dates, sorted, as [{t: Date, hr, v (minute RMSSD)}]
export function range(minutes, start, end) {
  const out = [];
  for (let t = new Date(start); t < end; t = new Date(t.getTime() + 6e4)) {
    const p = (n) => String(n).padStart(2, '0');
    const k = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`;
    const m = minutes[k];
    if (m) out.push({ t, hr: m.hr, v: m.v ?? rmssd(m.rr), stage: m.s });
  }
  return out;
}

const hrr = (hr, p) => clamp((hr - p.restHr) / Math.max(1, p.maxHr - p.restHr), 0, 1);

// Heart-rate zones as fractions of heart-rate reserve.
export const ZONES = [0.5, 0.6, 0.7, 0.8, 0.9];
export function zoneOf(hr, p) {
  const x = hrr(hr, p);
  let z = 0;
  ZONES.forEach((f, i) => { if (x >= f) z = i + 1; });
  return z; // 0 = resting, 1..5
}

// Training load per minute (Banister-style exponential weighting), squashed onto 0–21.
export function strainOf(mins, p) {
  let load = 0;
  for (const m of mins) {
    const x = hrr(m.hr, p);
    if (x > 0.3) load += x * 0.64 * Math.exp(1.92 * x);
  }
  return Math.round(21 * (1 - Math.exp(-load / TUNING.strainK)) * 10) / 10;
}

export function strainBand(s) {
  return s >= 18 ? 'All Out' : s >= 14 ? 'High' : s >= 10 ? 'Moderate' : 'Light';
}

// Finds the main sleep between 8 PM the evening before and noon on `date`.
export function sleepFor(minutes, date, p) {
  const d0 = new Date(date); d0.setHours(0, 0, 0, 0);
  const mins = range(minutes, new Date(d0.getTime() - 4 * 36e5), new Date(d0.getTime() + 12 * 36e5));
  if (mins.length < 60) return null;
  const limit = p.restHr * TUNING.sleepZoneBuffer + 4;
  let best = null, cur = null, gap = 0;
  for (const m of mins) {
    if (m.hr <= limit) {
      if (!cur) cur = { start: m.t, end: m.t, list: [] };
      cur.end = m.t; cur.list.push(m); gap = 0;
    } else if (cur && ++gap > 20) {
      if (!best || cur.list.length > best.list.length) best = cur;
      cur = null; gap = 0;
    }
  }
  if (cur && (!best || cur.list.length > best.list.length)) best = cur;
  if (!best || best.list.length < 120) return null;
  const inBed = Math.round((best.end - best.start) / 6e4) + 1;
  const staged = best.list.some((m) => m.stage);
  const stages = { deep: 0, rem: 0, light: 0, awake: 0 };
  if (staged) best.list.forEach((m) => { stages[m.stage] = (stages[m.stage] || 0) + 1; });
  const asleep = staged ? inBed - stages.awake : best.list.length;
  // HRV from the calmest quarter of the night (lowest heart rate), as a stand-in for deep sleep.
  const calm = [...best.list].sort((a, b) => a.hr - b.hr).slice(0, Math.max(10, Math.floor(best.list.length / 4)));
  const hrv = mean(calm.map((m) => m.v).filter((v) => v));
  let rhr = Infinity;
  for (let i = 0; i + 5 <= best.list.length; i++) rhr = Math.min(rhr, mean(best.list.slice(i, i + 5).map((m) => m.hr)));
  return {
    start: best.start, end: best.end, inBed, asleep, stages: staged ? stages : null,
    timeline: staged ? best.list.map((m) => m.stage) : null,
    hrv: hrv ? Math.round(hrv) : null, rhr: Number.isFinite(rhr) ? Math.round(rhr) : null
  };
}

export function dayStrain(minutes, date, p) {
  const d0 = new Date(date); d0.setHours(0, 0, 0, 0);
  const mins = range(minutes, d0, new Date(d0.getTime() + DAY));
  const zoneMin = [0, 0, 0, 0, 0];
  mins.forEach((m) => { const z = zoneOf(m.hr, p); if (z) zoneMin[z - 1]++; });
  return { strain: strainOf(mins, p), zoneMin, maxHr: mins.length ? Math.max(...mins.map((m) => m.hr)) : null, count: mins.length };
}

// Sleep need = your baseline + extra for yesterday's strain + part of recent debt (Whoop's published factors).
export function sleepNeed(minutes, date, p) {
  const y = new Date(date.getTime() - DAY);
  const strain = dayStrain(minutes, y, p).strain;
  const strainAdd = Math.max(0, strain - 10) * 4;
  let debt = 0;
  for (let i = 1; i <= 3; i++) {
    const s = sleepFor(minutes, new Date(date.getTime() - i * DAY), p);
    if (s) debt += Math.max(0, p.sleepBaseline - s.asleep);
  }
  const debtAdd = Math.round(debt * 0.33);
  return { total: p.sleepBaseline + strainAdd + debtAdd, baseline: p.sleepBaseline, strainAdd: Math.round(strainAdd), debtAdd };
}

const cache = new Map();
export function clearCache() { cache.clear(); }

export function daySummary(minutes, date, p) {
  const key = dayKey(date) + ':' + Object.keys(minutes).length;
  if (cache.has(key)) return cache.get(key);
  const sleep = sleepFor(minutes, date, p);
  const need = sleepNeed(minutes, date, p);
  const st = dayStrain(minutes, date, p);
  const out = { date: dayKey(date), sleep, need, ...st, perf: sleep ? Math.min(100, Math.round((sleep.asleep / need.total) * 100)) : null };
  cache.set(key, out);
  return out;
}

export function recoveryFor(minutes, date, p) {
  const today = daySummary(minutes, date, p);
  if (!today.sleep || !today.sleep.hrv) return { score: null, today };
  const hist = [];
  for (let i = 1; i <= 30; i++) {
    const s = daySummary(minutes, new Date(date.getTime() - i * DAY), p).sleep;
    if (s && s.hrv) hist.push(s);
  }
  if (hist.length < 3) return { score: null, today, calibrating: 4 - hist.length };
  const hv = hist.map((s) => s.hrv), rh = hist.map((s) => s.rhr);
  const zH = (today.sleep.hrv - mean(hv)) / (sd(hv) || 1);
  const zR = (today.sleep.rhr - mean(rh)) / (sd(rh) || 1);
  const T = TUNING.recovery;
  const sleepTerm = ((today.perf ?? 85) - 85) / 15;
  const score = Math.round(clamp(T.base + T.hrv * zH - T.rhr * zR + T.sleep * sleepTerm, 1, 99));
  return {
    score, today, zH, zR,
    base: { hrv: Math.round(mean(hv)), rhr: Math.round(mean(rh)) }
  };
}

export const recoveryColor = (s) => (s == null ? '#A9B6DA' : s >= 67 ? '#C6F432' : s >= 34 ? '#FFB547' : '#FF6B5B');
export const recoveryLabel = (s) => (s == null ? 'Calibrating' : s >= 67 ? 'Ready to train' : s >= 34 ? 'Take it moderate' : 'Prioritize rest');
export function strainTarget(score) {
  if (score == null) return [8, 12];
  return score >= 67 ? [12, 16] : score >= 34 ? [9, 13] : [4, 8];
}

// Sustained raised heart rate = a workout the user may want to log.
export function detectWorkouts(minutes, date, p, saved = [], dismissed = []) {
  const d0 = new Date(date); d0.setHours(0, 0, 0, 0);
  const mins = range(minutes, d0, new Date(d0.getTime() + DAY));
  const found = [];
  let cur = null, gap = 0;
  for (const m of mins) {
    if (hrr(m.hr, p) >= TUNING.workoutZoneFloor) {
      if (!cur) cur = { list: [] };
      cur.list.push(m); gap = 0;
    } else if (cur && ++gap > 3) { found.push(cur); cur = null; gap = 0; }
  }
  if (cur) found.push(cur);
  return found
    .filter((w) => w.list.length >= TUNING.workoutMinMinutes)
    .map((w) => {
      const start = w.list[0].t, end = w.list[w.list.length - 1].t;
      const hrs = w.list.map((m) => m.hr);
      return { id: 'auto-' + start.getTime(), start: +start, end: +end, avgHr: Math.round(mean(hrs)), maxHr: Math.max(...hrs), strain: strainOf(w.list, p) };
    })
    .filter((w) => !dismissed.includes(w.id) && !saved.some((s) => s.start < w.end && s.end > w.start));
}
