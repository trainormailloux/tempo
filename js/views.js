import * as M from './metrics.js';

const I = {
  today: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2"/>',
  strain: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  sleep: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  trends: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  check: '<path d="M5 12l5 5 9-10"/>'
};
const icon = (n, size = 20, color = 'currentColor', w = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hm = (min) => (min == null ? '–' : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`);
const clock = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dash = (v, suffix = '') => (v == null ? '–' : v + suffix);

function ring(frac, color, size, stroke, inner) {
  const r = 104, c = 2 * Math.PI * r;
  return `<div style="position:relative;width:${size}px;height:${size}px">
    <svg viewBox="0 0 240 240" width="${size}" height="${size}" aria-hidden="true">
      <circle cx="120" cy="120" r="${r}" fill="none" stroke="#22357A" stroke-width="${stroke}"/>
      <circle cx="120" cy="120" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-opacity="${frac > 0 ? 1 : 0}" stroke-dasharray="${(c * Math.max(0.001, frac)).toFixed(1)} ${c.toFixed(1)}" stroke-opacity="${frac > 0 ? 1 : 0}" transform="rotate(-90 120 120)"/>
    </svg>
    <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">${inner}</div></div>`;
}

export function tabs(active) {
  const t = [['today', 'Today'], ['strain', 'Strain'], ['sleep', 'Sleep'], ['trends', 'Trends']];
  return `<nav class="tabs" aria-label="Main">${t.map(([k, l]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}">${icon(k, 22)}${l}</a>`).join('')}</nav>`;
}
function syncCard(c, compact) {
  const y = c.live.sync;
  if (!y || c.s.mode !== 'live') return '';
  const when = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  if (y.active) {
    return `<div class="note info" style="display:flex;flex-direction:column;gap:8px">
      <div class="between"><b>Downloading band data…</b><button class="chip" style="flex:none;padding:0 14px;min-height:34px" data-action="sync-stop">Stop</button></div>
      <span class="small">${y.latest ? 'Up to ' + when(y.latest) : 'Waiting for the band…'} · ${y.records.toLocaleString()} readings</span>
      <span class="tiny">Keep TEMPO open. Stopping is safe; the next sync picks up where it left off.</span></div>`;
  }
  if (compact && y.status === 'idle') return '';
  const msg = { done: y.records ? `Downloaded ${y.records.toLocaleString()} readings${y.latest ? ' up to ' + when(y.latest) : ''}.` : 'Band data is up to date.',
    empty: 'The band had no new readings to send.', stopped: 'Download paused. Tap Sync to continue.',
    held: "The band sent readings in a format TEMPO can't read yet, so they were kept on the band. Send a screenshot of Band diagnostics.",
    interrupted: 'Connection dropped mid-download. Reconnect to continue; nothing saved was lost.', idle: 'Pull the readings stored on your band.' }[y.status] || '';
  return `<div class="note info between"><span class="small" style="flex:1">${msg}${y.unknown ? ` (${y.unknown} records in a format TEMPO can't read yet)` : ''}</span>
    ${c.live.connected ? '<button class="chip" style="flex:none;padding:0 14px;min-height:34px" data-action="sync">Sync</button>' : ''}</div>`;
}

const back = (to, label) => `<a class="back" href="#/${to}">${icon('back', 18)}${label}</a>`;

function modeNote(c) {
  if (c.s.mode === 'demo') return `<div class="note info">You're looking at sample data. <a href="#/settings" style="text-decoration:underline">Connect your band</a> to use your own.</div>`;
  return '';
}

/* ---------- Setup ---------- */
export function welcome(c) {
  const bt = c.btAvailable;
  const st = c.live.status;
  const busy = st === 'searching' || st === 'connecting';
  return `<main class="screen no-tabs" style="padding-top:calc(48px + env(safe-area-inset-top))">
    <div class="col" style="gap:10px">
      <span class="brand" style="color:var(--lime);letter-spacing:6px">TEMPO</span>
      <h1 style="font-size:32px;line-height:1.1">Let's find your band.</h1>
      <p class="muted" style="margin:0;font-size:14.5px;line-height:1.5">Charge it, keep it close, and make sure it isn't connected to the Whoop app or any other phone.</p>
    </div>
    ${bt ? '' : `<div class="note warn">This browser can't use Bluetooth. On iPhone, install the free <b>Bluefy</b> app and open this page in it. On a computer, use Chrome.</div>`}
    ${c.live.error ? `<div class="note warn">${esc(c.live.error)}</div>` : ''}
    <div class="card" style="gap:14px">
      <div class="row"><span class="num" style="color:var(--lime)">1</span><span>Tap <b>Connect my band</b></span></div>
      <div class="row"><span class="num" style="color:var(--lime)">2</span><span>Pick your WHOOP band from the list</span></div>
      <div class="row"><span class="num" style="color:var(--lime)">3</span><span>Wear it. Scores fill in after a few nights</span></div>
    </div>
    <div style="flex:1"></div>
    <button class="btn" data-action="connect" ${bt && !busy ? '' : 'disabled'}>${busy ? `<span class="spin" style="display:inline-flex">${icon('today', 20, '#0E0F11')}</span> ${st === 'searching' ? 'Searching…' : 'Connecting…'}` : 'Connect my band'}</button>
    <button class="btn ghost" data-action="demo">Try it with sample data</button>
  </main>`;
}

/* ---------- Today ---------- */
export function today(c) {
  const rec = c.rec, sc = rec.score, col = M.recoveryColor(sc);
  const t = c.todaySum, sl = t.sleep;
  const [lo, hi] = M.strainTarget(sc);
  const detected = c.detected[0];
  const band = c.s.band;
  const liveHrv = M.rmssd(c.live.rr.slice(-60));
  const status = c.s.mode === 'demo' ? 'Sample data'
    : c.live.connected ? `Live${band.strapBattery != null ? ' · ' + band.strapBattery + '%' : ''}`
    : band.lastSync ? 'Synced ' + clock(band.lastSync) : 'Not connected';
  const recText = sc == null
    ? (rec.calibrating ? `Learning your normal: ${rec.calibrating} more night${rec.calibrating > 1 ? 's' : ''}.` : 'Wear your band overnight to get a score.')
    : rec.zH > 0.3 ? 'HRV is above your normal. Your body is handling training well.'
    : rec.zH < -0.5 ? 'HRV is below your normal. Go easier today.' : 'HRV and resting heart rate are close to your normal.';
  return `<main class="screen">
    <div class="between">
      <div class="col" style="gap:2px"><span class="brand">TEMPO</span><span class="small muted">${new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</span></div>
      <a class="pill" href="#/settings">${status} ${icon('gear', 14)}</a>
    </div>
    ${modeNote(c)}
    
    ${detected ? `<a class="note good row" href="#/detected/${detected.id}">${icon('strain', 18, 'var(--lime)')}<span style="flex:1">Workout detected at ${clock(detected.start)}. Tap to review</span>${icon('next', 16, 'var(--lime)')}</a>` : ''}
    <a class="card big" href="#/recovery">
      <span class="label">RECOVERY ›</span>
      ${ring((sc ?? 0) / 100, col, 196, 16, `<span class="num" style="font-size:54px;line-height:1;color:${col}">${sc == null ? '–' : sc + '%'}</span><span class="small" style="color:var(--soft);margin-top:6px">${M.recoveryLabel(sc)}</span>`)}
      <span style="font-size:13px;color:var(--soft);text-align:center;line-height:1.45">${recText}</span>
    </a>
    <div class="grid3">
      <div class="card tight"><span class="tiny muted">HRV</span><span class="num" style="font-size:22px">${dash(sl?.hrv)}<span class="small muted"> ms</span></span></div>
      <div class="card tight"><span class="tiny muted">Resting HR</span><span class="num" style="font-size:22px">${dash(sl?.rhr)}<span class="small muted"> bpm</span></span></div>
      <a class="card tight" href="#/sleep"><span class="tiny muted">Sleep</span><span class="num" style="font-size:22px">${dash(t.perf)}<span class="small muted"> %</span></span><span class="tiny muted">${sl ? hm(sl.asleep) + ' of ' + hm(t.need.total) : 'No sleep yet'}</span></a>
    </div>
    ${c.live.connected ? `<div class="card tight" style="flex-direction:row;align-items:center;gap:12px"><span class="num" style="font-size:28px;color:var(--lime)">${dash(c.live.hr)}</span><span class="small muted">bpm live${liveHrv ? ' · HRV right now ' + Math.round(liveHrv) + ' ms' : ''}</span></div>` : ''}
    <a class="card" href="#/strain">
      <div class="between"><span style="font-size:13px;font-weight:600">Today's strain</span><span class="small muted">Target ${lo}–${hi}</span></div>
      <div class="row" style="align-items:baseline;gap:6px"><span class="num" style="font-size:30px;color:var(--sky)">${t.strain.toFixed(1)}</span><span class="small muted">of 21 · ${M.strainBand(t.strain)}</span></div>
      <div class="bar"><i style="width:${(t.strain / 21) * 100}%;background:var(--sky)"></i><i style="left:${(lo / 21) * 100}%;width:${((hi - lo) / 21) * 100}%;background:transparent;border:1.5px solid var(--ink);border-radius:4px"></i></div>
    </a>
    ${syncCard(c, true)}
  </main>${tabs('today')}`;
}

/* ---------- Recovery ---------- */
export function recovery(c) {
  const rec = c.rec, sl = c.todaySum.sleep, sc = rec.score, col = M.recoveryColor(sc);
  const status = (z, goodHigh) => z == null ? ['–', 'var(--quiet)'] : (goodHigh ? z : -z) > 0.5 ? ['Better than normal', 'var(--lime)'] : (goodHigh ? z : -z) < -0.5 ? ['Worse than normal', 'var(--amber)'] : ['Normal', 'var(--soft)'];
  const rows = [
    ['HRV (calmest sleep)', sl?.hrv, 'ms', rec.base?.hrv, status(rec.zH, true)],
    ['Resting heart rate', sl?.rhr, 'bpm', rec.base?.rhr, status(rec.zR, false)],
    ['Sleep performance', c.todaySum.perf, '%', 85, status(c.todaySum.perf == null ? null : (c.todaySum.perf - 85) / 10, true)]
  ];
  const [lo, hi] = M.strainTarget(sc);
  return `<main class="screen no-tabs">
    ${back('today', 'Today')}
    <div class="between" style="align-items:flex-end"><div class="col"><h1>Recovery</h1><span class="small muted">Compared with your last 30 days</span></div>
      <span class="num" style="font-size:44px;line-height:1;color:${col}">${sc == null ? '–' : sc + '%'}</span></div>
    <div class="card" style="padding:4px 16px;gap:0">
      ${rows.map(([n, v, u, b, [st, sc2]]) => `<div class="list-row"><div class="col" style="flex:1"><span style="font-size:14px;font-weight:600">${n}</span><span class="small muted">Normal for you: ${b == null ? 'learning' : b + ' ' + u}</span></div>
        <div class="col" style="align-items:flex-end"><span class="num" style="font-size:18px">${dash(v, ' ' + u)}</span><span class="tiny" style="color:${sc2}">${st}</span></div></div>`).join('')}
    </div>
    <div class="card"><span style="font-size:13px;font-weight:600">How it's worked out</span>
      <span style="font-size:13px;line-height:1.5;color:var(--soft)">Last night's HRV and resting heart rate are compared with your own 30-day normal, then adjusted for how much of your needed sleep you got. Higher HRV and lower resting heart rate raise the score.</span></div>
    <a class="note good between" href="#/strain"><span class="col"><b style="color:var(--lime);font-size:12px">Recommended strain</b><span>${lo}–${hi} today</span></span>${icon('next', 18, 'var(--lime)')}</a>
  </main>`;
}

/* ---------- Strain ---------- */
export function strain(c) {
  const t = c.todaySum, s = t.strain, [lo, hi] = M.strainTarget(c.rec.score);
  const maxZ = Math.max(1, ...t.zoneMin);
  const workouts = c.todayWorkouts;
  const bands = [['Light', '0–9', s < 10], ['Moderate', '10–13', s >= 10 && s < 14], ['High', '14–17', s >= 14 && s < 18], ['All Out', '18–21', s >= 18]];
  return `<main class="screen">
    <div class="between"><h1>Strain</h1><span class="small muted">${new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</span></div>
    ${modeNote(c)}
    <div class="card big">
      ${ring(s / 21, 'var(--sky)', 186, 16, `<span class="num" style="font-size:50px;line-height:1;color:var(--sky)">${s.toFixed(1)}</span><span class="small" style="color:var(--soft);margin-top:6px">of 21 · ${M.strainBand(s)}</span>`)}
      <span style="font-size:13px;color:var(--soft);text-align:center">Target ${lo}–${hi} for today's recovery.</span>
    </div>
    <div class="grid4" style="text-align:center">${bands.map(([n, r, on]) => `<span class="tiny" style="border-top:3px solid ${on ? 'var(--sky)' : 'var(--chip)'};padding-top:6px;color:${on ? 'var(--ink)' : 'var(--quiet)'}">${n} ${r}</span>`).join('')}</div>
    <div class="card"><div class="between"><span style="font-size:13px;font-weight:600">Heart rate zones today</span><span class="tiny muted">Max HR ${c.s.profile.maxHr}</span></div>
      ${t.zoneMin.map((m, i) => `<div class="row small"><span class="muted" style="width:22px">Z${i + 1}</span><div class="bar" style="flex:1"><i style="width:${(m / maxZ) * 100}%;background:var(--sky);opacity:${0.45 + i * 0.13}"></i></div><span style="width:52px;text-align:right;color:var(--soft)">${m} min</span></div>`).join('')}
    </div>
    ${workouts.map((w) => `<div class="card tight" style="flex-direction:row;align-items:center;gap:12px;padding:14px 16px">
      <div class="col" style="flex:1"><span style="font-size:14px;font-weight:600">${esc(w.type)}</span><span class="small muted">${clock(w.start)} · ${Math.round((w.end - w.start) / 6e4)} min · avg ${w.avgHr} bpm</span></div>
      <span class="num" style="font-size:18px;color:var(--sky)">${w.strain.toFixed(1)}</span></div>`).join('')}
    ${c.detected.map((w) => `<a class="note good row" href="#/detected/${w.id}">${icon('strain', 18, 'var(--lime)')}<span style="flex:1">Possible workout at ${clock(w.start)}. Review</span></a>`).join('')}
    <a class="btn" href="#/workout"><svg width="18" height="18" viewBox="0 0 24 24" fill="#0E0F11" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>Start a workout</a>
  </main>${tabs('strain')}`;
}

/* ---------- Live workout ---------- */
export function workout(c) {
  const w = c.wk, on = w.running;
  const z = c.wkHr ? M.zoneOf(c.wkHr, c.s.profile) : 0;
  const zc = ['#5C6BA0', '#38BDF8', '#C6F432', '#FFB547', '#FF6B5B'];
  const types = ['Run', 'Lift', 'Bike', 'Other'];
  const secs = w.start ? Math.floor(((on ? Date.now() : w.pausedAt || Date.now()) - w.start - w.pausedMs) / 1000) : 0;
  const canStart = c.s.mode === 'demo' || c.live.connected;
  return `<main class="screen no-tabs">
    ${back('strain', 'Strain')}
    <div class="row">${types.map((t) => `<button class="chip ${w.type === t ? 'on' : ''}" data-action="wk-type" data-v="${t}" ${w.start ? 'disabled' : ''}>${t}</button>`).join('')}</div>
    <div class="col" style="align-items:center;padding:10px 0">
      <span class="small muted">${on ? w.type + ' in progress' : w.start ? 'Paused' : canStart ? 'Ready · live heart rate' : 'Connect your band first'}</span>
      <span class="num" id="wk-hr" style="font-size:96px;line-height:1;color:${z ? zc[z - 1] : 'var(--ink)'}">${dash(c.wkHr)}</span>
      <span style="font-size:14px;color:var(--soft)">bpm · ${z ? 'Zone ' + z : 'Resting'}</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px">${zc.map((col, i) => `<div class="col" style="align-items:center"><div style="width:100%;height:8px;border-radius:4px;background:${col};opacity:${z === i + 1 ? 1 : 0.3}"></div><span class="tiny muted">Z${i + 1}</span></div>`).join('')}</div>
    <div class="grid2">
      <div class="card tight"><span class="small muted">Time</span><span class="num" id="wk-time" style="font-size:26px">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</span></div>
      <div class="card tight"><span class="small muted">Strain so far</span><span class="num" style="font-size:26px;color:var(--sky)">${(c.wkStrain ?? 0).toFixed(1)}</span></div>
      <div class="card tight"><span class="small muted">Avg HR</span><span class="num" style="font-size:26px">${dash(c.wkAvg)}</span></div>
      <div class="card tight"><span class="small muted">Max HR</span><span class="num" style="font-size:26px">${dash(c.wkMax)}</span></div>
    </div>
    <span class="small muted" style="text-align:center;line-height:1.45">Running? Record GPS in Strava at the same time. Your band can send it live heart rate too.</span>
    <div style="flex:1"></div>
    <div class="row">
      <button class="btn" data-action="wk-toggle" ${canStart ? '' : 'disabled'} style="${on ? 'background:var(--ink)' : ''}">${on ? 'Pause' : w.start ? 'Resume' : 'Start ' + w.type.toLowerCase()}</button>
      ${w.start ? '<button class="btn danger" data-action="wk-end" style="width:120px;flex:none">End</button>' : ''}
    </div>
  </main>`;
}

/* ---------- Detected workout ---------- */
export function detected(c, id) {
  const w = c.detected.find((d) => d.id === id);
  if (!w) return `<main class="screen no-tabs">${back('today', 'Today')}<div class="card">That workout was already saved or dismissed.</div></main>`;
  const type = c.detType || 'Run';
  return `<main class="screen no-tabs">
    ${back('today', 'Today')}
    <div class="col" style="gap:6px"><span class="label" style="color:var(--lime)">WORKOUT DETECTED</span>
      <h1 style="font-size:28px;line-height:1.15">Did you just work out?</h1>
      <span style="font-size:13.5px;color:var(--soft);line-height:1.45">Your heart rate stayed raised from ${clock(w.start)} to ${clock(w.end)}.</span></div>
    <div class="card grid3" style="display:grid">
      <div class="col"><span class="tiny muted">Duration</span><span class="num" style="font-size:20px">${Math.round((w.end - w.start) / 6e4) + 1} min</span></div>
      <div class="col"><span class="tiny muted">Avg HR</span><span class="num" style="font-size:20px">${w.avgHr}</span></div>
      <div class="col"><span class="tiny muted">Strain</span><span class="num" style="font-size:20px;color:var(--sky)">+${w.strain.toFixed(1)}</span></div>
    </div>
    <span class="small muted">What was it?</span>
    <div class="row">${['Run', 'Walk', 'Bike', 'Lift'].map((t) => `<button class="chip ${type === t ? 'on' : ''}" data-action="det-type" data-v="${t}">${t}</button>`).join('')}</div>
    <div style="flex:1"></div>
    <button class="btn" data-action="det-save" data-id="${w.id}">Save as ${type.toLowerCase()}</button>
    <button class="btn ghost" data-action="det-dismiss" data-id="${w.id}">Not a workout</button>
  </main>`;
}

/* ---------- Sleep ---------- */
export function sleep(c) {
  const t = c.todaySum, sl = t.sleep, need = t.need;
  const colors = { awake: '#FF8A7A', rem: '#38BDF8', light: '#8C93D9', deep: '#A78BFA' };
  const rows = ['awake', 'rem', 'light', 'deep'];
  let timeline = '';
  if (sl?.timeline) {
    const n = sl.timeline.length;
    const segs = [];
    sl.timeline.forEach((s, i) => { const last = segs[segs.length - 1]; if (last && last.s === s) last.len++; else segs.push({ s, i, len: 1 }); });
    timeline = `<div class="row" style="align-items:stretch;gap:8px"><div class="col tiny muted" style="width:40px;gap:0">${['Awake', 'REM', 'Light', 'Deep'].map((l) => `<span style="height:26px;line-height:26px">${l}</span>`).join('')}</div>
      <div style="flex:1;position:relative;height:104px;border-left:1px solid var(--chip)">${segs.map((g) => `<div style="position:absolute;height:18px;border-radius:4px;top:${rows.indexOf(g.s) * 26 + 4}px;left:${(g.i / n) * 100}%;width:${(g.len / n) * 100}%;background:${colors[g.s]}"></div>`).join('')}</div></div>
      <div class="between tiny muted" style="padding-left:48px"><span>${clock(sl.start)}</span><span>${clock(sl.end)}</span></div>
      <div class="grid4 small">${[['Deep', 'deep'], ['REM', 'rem'], ['Light', 'light'], ['Awake', 'awake']].map(([l, k]) => `<div class="col"><span class="muted">${l}</span><b>${hm(sl.stages[k])}</b></div>`).join('')}</div>`;
  }
  const wake = c.s.alarm.mins;
  const bed = ((wake - need.total - 15) % 1440 + 1440) % 1440;
  const bedLabel = clock(new Date(2000, 0, 1, Math.floor(bed / 60), bed % 60));
  return `<main class="screen">
    <div class="between"><h1>Sleep</h1><span class="small muted">${sl ? clock(sl.start) + ' – ' + clock(sl.end) : 'Last night'}</span></div>
    ${modeNote(c)}
    <div class="card"><div class="between" style="align-items:flex-end">
      <div class="col"><span class="small muted">Sleep performance</span><span class="num" style="font-size:44px;line-height:1;color:var(--violet)">${dash(t.perf, '%')}</span></div>
      <div class="col small" style="align-items:flex-end;color:var(--soft)"><span><b style="color:var(--ink)">${sl ? hm(sl.asleep) : '–'}</b> asleep</span><span><b style="color:var(--ink)">${hm(need.total)}</b> needed</span></div></div>
      <div class="bar"><i style="width:${t.perf ?? 0}%;background:var(--violet)"></i></div></div>
    <div class="card"><span style="font-size:13px;font-weight:600">Sleep stages</span>
      ${timeline || `<span class="small muted" style="line-height:1.5">${sl ? 'Sleep stages are worked out from heart rate and movement, which is the next thing being added.' : 'Wear your band to bed to see your night here.'}</span>`}</div>
    <div class="card small"><span style="font-size:13px;font-weight:600">Why you needed ${hm(need.total)}</span>
      <div class="between" style="color:var(--soft)"><span>Your baseline</span><span>${hm(need.baseline)}</span></div>
      <div class="between" style="color:var(--soft)"><span>Yesterday's strain</span><span>+${hm(need.strainAdd)}</span></div>
      <div class="between" style="color:var(--soft)"><span>Sleep debt</span><span>+${hm(need.debtAdd)}</span></div></div>
    <div class="note" style="background:rgba(167,139,250,.14);border:1px solid rgba(167,139,250,.4);color:#E2DBFF">Lights out by ${bedLabel} to wake at your alarm with 100%.</div>
  </main>${tabs('sleep')}`;
}

/* ---------- Trends ---------- */
export function trends(c) {
  const days = c.trend; // oldest → newest
  const recs = days.map((d) => d.rec);
  const hrvs = days.map((d) => d.hrv);
  const valid = (a) => a.filter((v) => v != null);
  const avg = (a) => (valid(a).length ? Math.round(valid(a).reduce((x, y) => x + y, 0) / valid(a).length) : null);
  const hv = valid(hrvs), lo = Math.min(...hv, 40) - 5, hi = Math.max(...hv, 80) + 5;
  const pts = hrvs.map((v, i) => (v == null ? null : `${((i / Math.max(1, days.length - 1)) * 300).toFixed(1)},${(95 - ((v - lo) / (hi - lo)) * 90).toFixed(1)}`)).filter(Boolean).join(' ');
  const base = avg(hrvs), baseY = base ? (95 - ((base - lo) / (hi - lo)) * 90).toFixed(1) : null;
  const sleeps = days.map((d) => d.sleep), strains = days.map((d) => d.strain);
  return `<main class="screen">
    <div class="between"><h1>Trends</h1>
      <div class="row" style="gap:4px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:3px">${[14, 30].map((n) => `<button class="chip ${c.trendDays === n ? 'on' : ''}" style="flex:none;padding:0 14px;min-height:32px" data-action="trend" data-v="${n}">${n}D</button>`).join('')}</div></div>
    ${modeNote(c)}
    <div class="card"><div class="between"><span style="font-size:13px;font-weight:600">Recovery</span><span class="small muted">avg <b style="color:var(--ink)">${dash(avg(recs), '%')}</b></span></div>
      <div style="height:110px;display:flex;align-items:flex-end;gap:${days.length > 20 ? 2 : 5}px">${recs.map((r) => `<div style="flex:1;border-radius:4px;height:${r ?? 2}%;background:${r == null ? 'var(--chip)' : M.recoveryColor(r)}"></div>`).join('')}</div></div>
    <div class="card"><div class="between"><span style="font-size:13px;font-weight:600">HRV (calmest sleep)</span><span class="small muted">normal <b style="color:var(--ink)">${dash(base, ' ms')}</b></span></div>
      ${hv.length > 1 ? `<svg viewBox="0 0 300 100" width="100%" height="100" preserveAspectRatio="none" role="img" aria-label="HRV over the last ${days.length} days">
        ${baseY ? `<line x1="0" y1="${baseY}" x2="300" y2="${baseY}" stroke="#6F7DB0" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>` : ''}
        <polyline points="${pts}" fill="none" stroke="#C6F432" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>` : '<span class="small muted">Needs a few nights of data.</span>'}</div>
    <div class="grid3">
      <div class="card tight"><span class="tiny muted">Resting HR</span><span class="num" style="font-size:20px">${dash(avg(days.map((d) => d.rhr)))}</span></div>
      <div class="card tight"><span class="tiny muted">Avg strain</span><span class="num" style="font-size:20px">${valid(strains).length ? (strains.reduce((a, b) => a + b, 0) / strains.length).toFixed(1) : '–'}</span></div>
      <div class="card tight"><span class="tiny muted">Avg sleep</span><span class="num" style="font-size:20px">${hm(avg(sleeps))}</span></div>
    </div>
  </main>${tabs('trends')}`;
}

/* ---------- Settings ---------- */
export function settings(c) {
  const s = c.s, b = s.band, st = c.live.status;
  const toggle = (key, label, note, disabled) => `<div class="list-row"><div class="col" style="flex:1"><span style="font-size:14px">${label}</span><span class="small muted">${note}</span></div>
    <button class="toggle ${s.settings[key] && !disabled ? 'on' : ''}" data-action="toggle" data-k="${key}" aria-pressed="${!!s.settings[key]}" aria-label="${label}" ${disabled ? 'disabled' : ''}><span></span></button></div>`;
  const a = s.alarm, ah = Math.floor(a.mins / 60), am = a.mins % 60;
  return `<main class="screen no-tabs">
    ${back('today', 'Today')}
    <h1>Band and settings</h1>
    <div class="card">
      <div class="row"><span style="width:42px;height:32px;border-radius:11px;background:#2D4190;border:1px solid #3A4E95"></span>
        <div class="col" style="flex:1"><span style="font-size:14.5px;font-weight:600">${esc(b.name || (s.mode === 'demo' ? 'Sample band' : 'No band yet'))}</span>
        <span class="small muted">${c.live.connected ? 'Connected' : st === 'connecting' ? 'Connecting…' : 'Not connected'}${b.strapBattery != null ? ' · battery ' + b.strapBattery + '%' : ''}${b.battery != null ? ' · pack ' + b.battery + '%' : ''}</span></div></div>
      ${c.live.error ? `<span class="small" style="color:var(--amber)">${esc(c.live.error)}</span>` : ''}
      <div class="row">${c.live.connected ? '<button class="btn ghost" data-action="disconnect" style="min-height:44px">Disconnect</button>'
        : `<button class="btn" data-action="${b.name ? 'reconnect' : 'connect'}" style="min-height:44px" ${c.btAvailable ? '' : 'disabled'}>${b.name ? 'Reconnect' : 'Connect my band'}</button>`}</div>
      ${c.btAvailable ? '' : '<span class="small muted">No Bluetooth in this browser. On iPhone, open TEMPO in the Bluefy app.</span>'}
    </div>
    ${c.live.connected ? `<div class="card small" style="gap:6px"><span style="font-size:13px;font-weight:600">Band diagnostics</span>
      <div class="between"><span class="muted">Heart rate service</span><span>${c.live.hr ? 'Working' : 'Connected'}</span></div>
      <div class="between"><span class="muted">Data channel</span><span>${c.diag.dataChannel ? 'Found' : c.diag.dataChannel === false ? 'Not found' : 'Checking'}</span></div>
      <div class="col"><span class="muted">Data received</span><span style="font-family:monospace;font-size:11px;word-break:break-all">${esc(Object.entries(c.diag.frames).map(([t, n]) => '0x' + Number(t).toString(16) + ' × ' + n).join(', ') || 'none yet')}${Object.keys(c.diag.versions).length ? '<br>record formats: ' + esc(Object.entries(c.diag.versions).map(([v, n]) => 'v' + v + ' × ' + n).join(', ')) : ''}${Object.keys(c.diag.skips).length ? '<br>skipped: ' + esc(Object.entries(c.diag.skips).map(([k, n]) => k + ' × ' + n).join(', ')) : ''}${c.live.sync?.earliest ? '<br>range: ' + esc(new Date(c.live.sync.earliest).toLocaleString()) + ' → ' + esc(new Date(c.live.sync.latest).toLocaleString()) : ''}${c.diag.passes ? '<br>passes: ' + c.diag.passes : ''}${c.diag.lastMeta ? '<br>last batch marker: ' + esc(c.diag.lastMeta) : ''}${c.diag.historyReply ? '<br>download request: ' + esc(c.diag.historyReply) : ''}</span></div>
      ${c.diag.console.length ? `<div class="col"><span class="muted">Band log (newest first)</span><span style="font-family:monospace;font-size:11px;word-break:break-word;line-height:1.4">${c.diag.console.map(esc).join('<br>')}</span></div>` : ''}
      <div class="between"><span class="muted">Band battery</span><span>${c.s.band.strapBattery != null ? c.s.band.strapBattery + '%' : 'asking…'}</span></div>
      <div class="between"><span class="muted">Band clock synced</span><span>${esc(c.diag.clockSynced || 'not yet')}</span></div>
      <div class="between"><span class="muted">Command channel</span><span style="color:${c.diag.cmdChar ? 'var(--lime)' : 'var(--amber)'}">${c.diag.cmdChar ? 'Found' : c.diag.customService === false ? 'Not found' : 'Checking'}</span></div>
      <div class="col"><span class="muted">Services seen</span><span style="word-break:break-all;font-family:monospace;font-size:11px">${esc(c.diag.services.join(', ') || 'none listed')}</span></div>
      <div class="col"><span class="muted">Last command</span><span style="word-break:break-all;font-family:monospace;font-size:11px">${esc(c.diag.lastSent || '–')}</span><span>${esc(c.diag.lastResult || '')}</span></div>
      <div class="col"><span class="muted">Band replies</span><span style="word-break:break-all;font-family:monospace;font-size:11px">${esc(c.diag.replies.join(' | ') || 'none yet')}</span></div>
      <div class="col"><span class="muted">Test packet for nRF Connect (buzz 60 s from now)</span><span style="word-break:break-all;font-family:monospace;font-size:11px;user-select:all">${c.testPacket}</span></div>
    </div>` : ''}
    ${syncCard(c, false)}
    <div class="note warn small">Never connect this band to the official Whoop app. A firmware update could stop it working with TEMPO.</div>
    <div class="card" style="padding:4px 16px;gap:0">
      <a class="list-row" href="#/alarm"><span style="flex:1;font-size:14px">Alarm</span><span class="small muted">${clock(new Date(2000, 0, 1, ah, am))}</span>${icon('next', 16, 'var(--quiet)')}</a>
      <label class="list-row"><span style="flex:1;font-size:14px">Max heart rate</span><input data-action="profile" data-k="maxHr" type="number" inputmode="numeric" value="${s.profile.maxHr}" style="width:72px;background:transparent;border:1px solid var(--chip);border-radius:10px;color:var(--ink);padding:8px;text-align:right;font:inherit"></label>
      <label class="list-row"><span style="flex:1;font-size:14px">Resting heart rate</span><input data-action="profile" data-k="restHr" type="number" inputmode="numeric" value="${s.profile.restHr}" style="width:72px;background:transparent;border:1px solid var(--chip);border-radius:10px;color:var(--ink);padding:8px;text-align:right;font:inherit"></label>
    </div>
    <div class="card" style="padding:4px 16px;gap:0">
      ${toggle('autoDetect', 'Auto-detect workouts', 'Asks you when your heart rate stays raised')}
      ${toggle('lowBattery', 'Low battery warning', 'Shows on Today when the band is under 20%')}
      ${toggle('health', 'Apple Health', 'Needs the iPhone App Store version', true)}
      ${toggle('strava', 'Strava matching', 'Coming in a later update', true)}
    </div>
    <div class="card" style="padding:4px 16px;gap:0">
      <button class="list-row" data-action="mode" style="background:none;border:0;border-bottom:1px solid var(--rule);text-align:left;cursor:pointer;min-height:48px"><span style="flex:1;font-size:14px">${s.mode === 'demo' ? 'Use my band data' : 'Show sample data'}</span></button>
      <button class="list-row" data-action="export" style="background:none;border:0;border-bottom:1px solid var(--rule);text-align:left;cursor:pointer;min-height:48px"><span style="flex:1;font-size:14px">Export my data (CSV)</span></button>
      <button class="list-row" data-action="reset" style="background:none;border:0;text-align:left;cursor:pointer;min-height:48px;color:var(--coral)"><span style="flex:1;font-size:14px">Erase all TEMPO data</span></button>
    </div>
    <span class="tiny muted" style="text-align:center">TEMPO · made by TM · data stays on this phone</span>
  </main>`;
}

/* ---------- Alarm ---------- */
export function alarm(c) {
  const a = c.s.alarm, h = Math.floor(a.mins / 60), m = a.mins % 60;
  const names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return `<main class="screen no-tabs">
    ${back('settings', 'Settings')}
    <div class="col"><h1>Alarm</h1><span class="small muted">Your band vibrates. It also sets your bedtime suggestion.</span></div>
    <div class="card big" style="flex-direction:row;justify-content:space-between">
      <button class="chip" style="flex:none;width:52px;height:52px;font-size:24px" data-action="alarm-step" data-v="-15" aria-label="15 minutes earlier">−</button>
      <span class="num" style="font-size:40px;white-space:nowrap">${clock(new Date(2000, 0, 1, h, m))}</span>
      <button class="chip" style="flex:none;width:52px;height:52px;font-size:24px" data-action="alarm-step" data-v="15" aria-label="15 minutes later">+</button>
    </div>
    <span style="font-size:13px;font-weight:600">Repeat</span>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${names.map((n, i) => `<button class="chip ${a.days[i] ? 'on' : ''}" style="border-radius:12px;min-height:44px;${a.days[i] ? 'background:var(--lime);border-color:var(--lime)' : ''}" data-action="alarm-day" data-v="${i}" aria-pressed="${a.days[i]}">${n}</button>`).join('')}</div>
    ${c.s.band.alarmSet && c.s.band.alarmSet > Date.now() ? `<div class="note good small">On your band: ${new Date(c.s.band.alarmSet).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div>` : ''}
    ${c.alarmMsg ? `<div class="note info small">${esc(c.alarmMsg)}</div>` : ''}
    <div style="flex:1"></div>
    ${c.live.connected ? `<button class="btn ghost" data-action="buzz-test">Test buzz now</button>
    <button class="btn" data-action="alarm-send">Send alarm to band</button>`
    : `<div class="note warn small">Connect your band to set its alarm. <a href="#/settings" style="text-decoration:underline">Go to settings</a></div>`}
    <span class="tiny muted" style="text-align:center;line-height:1.45">The band holds one alarm at a time, so send it again each evening. Keep a phone alarm as a backup until you trust it.</span>
  </main>`;
}
