// Sample data so every screen can be tried before (or without) a band.
import { minuteKey } from './store.js';

let cached = null;

export function demoMinutes() {
  if (cached) return cached;
  let seed = 42;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const out = {};
  const now = new Date();
  const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 30);
  const put = (t, hr, v, s) => { out[minuteKey(t)] = s ? { hr, v, s } : { hr, v }; };

  for (let d = 0; d <= 30; d++) {
    const day = new Date(start.getTime() + d * 864e5);
    const good = rnd();
    // Sleep from about 11 PM the night before to about 7 AM.
    const bed = new Date(day.getTime() - (60 + rnd() * 50) * 6e4);
    const sleepLen = 400 + Math.round(rnd() * 110);
    const restHr = Math.round(46 + (1 - good) * 6);
    const hrvBase = 52 + good * 22;
    // ~90-minute cycles: light → deep → light → REM, with more deep early and more REM late.
    const plan = [];
    for (let cyc = 0; plan.length < sleepLen; cyc++) {
      const late = cyc / 5;
      const seg = [['light', 18 + rnd() * 10], ['deep', Math.max(5, (40 - late * 32) * (0.8 + rnd() * 0.4))], ['light', 14 + rnd() * 10], ['rem', (8 + late * 28) * (0.8 + rnd() * 0.4)]];
      if (rnd() < 0.5) seg.push(['awake', 2 + rnd() * 5]);
      seg.forEach(([s, len]) => { for (let k = 0; k < Math.round(len); k++) plan.push(s); });
    }
    let stage;
    for (let i = 0; i < sleepLen; i++) {
      stage = plan[i];
      const t = new Date(bed.getTime() + i * 6e4);
      if (t > now) break;
      const hr = Math.round(restHr + (stage === 'deep' ? 0 : stage === 'rem' ? 6 : stage === 'awake' ? 14 : 3) + rnd() * 3);
      const v = Math.round(hrvBase + (stage === 'deep' ? 10 : stage === 'awake' ? -15 : 0) + (rnd() - 0.5) * 14);
      put(t, hr, v, stage);
    }
    // Daytime.
    const wake = new Date(bed.getTime() + sleepLen * 6e4);
    const runAt = 7.5 + rnd() * 2.5, runs = rnd() > 0.35, runLen = 28 + Math.round(rnd() * 40), runHr = 138 + rnd() * 24;
    for (let t = new Date(wake.getTime() + 6e4); t < new Date(day.getTime() + 22.9 * 36e5) && t <= now; t = new Date(t.getTime() + 6e4)) {
      const h = t.getHours() + t.getMinutes() / 60;
      let hr = 68 + Math.sin(h / 3) * 6 + rnd() * 10;
      if (runs && h >= runAt && h < runAt + runLen / 60) hr = runHr + Math.sin((h - runAt) * 9) * 8 + rnd() * 6;
      if (rnd() < 0.02) hr += 20;
      put(t, Math.round(hr), Math.round(30 + rnd() * 20));
    }
  }
  cached = out;
  return out;
}
