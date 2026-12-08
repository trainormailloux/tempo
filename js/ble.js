// Talks to a Whoop 4.0 over Web Bluetooth (Chrome on a computer or Android, Bluefy/WebBLE on iPhone).
import { UUID, CATEGORY, CMD, PACKET, META, buildCommand, buildAlarm, buildSetClock, buildGetBattery, parseResponse, parseHeartRate, buildStartHistory, buildAbortHistory, buildHistoryAck, FrameAssembler, parseHistoryRecord } from './protocol.js';
import { store, logSample, flushMinute, minuteKey } from './store.js';

const live = { hr: null, rr: [], connected: false, status: 'idle', error: null };
// What the band connection actually found, shown in Settings → Band diagnostics.
export const diag = { frames: {}, versions: {}, skips: {}, passes: 0, lastMeta: null, console: [], customService: null, cmdChar: false, services: [], lastSent: null, lastResult: null, replies: [] };
const hex = (dv) => Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength), (b) => b.toString(16).padStart(2, '0')).join('');
const subs = new Set();
let device = null, server = null, cmdChar = null, counter = 1;

/* ---------- Downloading the band's stored data ---------- */
// The band records about one reading per second to its own memory, even when the phone is away.
// Sending SEND_HISTORY makes it stream those records on the data channel in batches. After each
// batch (HISTORY_END) we save the readings, then acknowledge it so the band moves on.
const sync = { active: false, records: 0, batches: 0, skipped: 0, unknown: 0, latest: null, status: 'idle', error: null };
let assembler = null, agg = new Map(), idleTimer = null;
export const hasDevice = () => !!device;

function addReading(r) {
  const k = minuteKey(new Date(r.ts * 1000));
  let m = agg.get(k);
  if (!m) { m = { sum: 0, n: 0, rr: [] }; agg.set(k, m); }
  m.sum += r.hr; m.n++;
  if (m.rr.length < 200) m.rr.push(...r.rr);
}

function commitReadings() {
  if (!agg.size) return;
  const batch = agg; agg = new Map();
  store.update((s) => {
    for (const [k, m] of batch) s.minutes[k] = { hr: Math.round(m.sum / m.n), rr: m.rr.slice(0, 200) };
    s.band.lastSync = Date.now();
  });
}

let batchSeen = 0, batchKept = 0;
function onDataFrame(f) {
  const type = f[4];
  if (type === PACKET.CONSOLE) {
    // The band's own log lines, e.g. "PullStats: Data: 0" or "RTC timestamp ... is invalid".
    const text = Array.from(f.slice(7, f.length - 4)).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ' ')).join('').replace(/\s+/g, ' ').trim();
    if (text) diag.console = [text, ...diag.console].slice(0, 12);
    emitSoon();
    return; // log lines don't count as download activity
  }
  diag.frames[type] = (diag.frames[type] || 0) + 1;
  if (type === PACKET.METADATA) diag.lastMeta = Array.from(f.slice(0, 26), (b) => b.toString(16).padStart(2, '0')).join('');
  if (type === PACKET.HISTORY) {
    batchSeen++;
    const r = parseHistoryRecord(f);
    if (!r) return;
    if (r.unknown) { sync.unknown++; diag.versions[r.version] = (diag.versions[r.version] || 0) + 1; return; }
    diag.versions[r.version] = (diag.versions[r.version] || 0) + 1;
    const now = Date.now() / 1000;
    const why = r.ts < 1577836800 || r.ts > now + 3600 ? 'badTime' : !r.hr ? 'noHr' : !r.onWrist ? 'offWrist' : null;
    if (why) { sync.skipped++; diag.skips[why] = (diag.skips[why] || 0) + 1; return; }
    if (!sync.earliest || r.ts * 1000 < sync.earliest) sync.earliest = r.ts * 1000;
    addReading(r);
    batchKept++;
    sync.records++;
    if (!sync.latest || r.ts * 1000 > sync.latest) sync.latest = r.ts * 1000;
  } else if (type === PACKET.METADATA) {
    const sub = f[6];
    if (sub === META.END && f.length >= 25) {
      commitReadings();
      sync.batches++;
      // Safety: if this batch had readings but TEMPO couldn't use any of them, don't confirm it,
      // so the band keeps that data until TEMPO can read it.
      if (batchSeen > 0 && batchKept === 0) {
        sync.held = (sync.held || 0) + 1;
        finishSync('held');
        return;
      }
      batchSeen = 0; batchKept = 0;
      write(buildHistoryAck(counter++, Array.from(f.slice(17, 25)))).catch((e) => { sync.error = e.message; });
    } else if (sub === META.COMPLETE) {
      commitReadings();
      finishSync('complete');
      return;
    }
  }
  if (sync.active) { clearTimeout(idleTimer); idleTimer = setTimeout(() => finishSync('done'), 25000); }
  emitSoon();
}

let passRecords = 0;
function finishSync(status) {
  clearTimeout(idleTimer);
  commitReadings();
  if (status === 'complete') status = 'done';
  else if (status === 'done' && sync.active && sync.records > passRecords && diag.passes < 30 && cmdChar && live.connected) {
    // Got data this pass: ask again, in case the band paused at a segment boundary.
    passRecords = sync.records;
    diag.passes++;
    write(buildStartHistory(counter++)).catch(() => {});
    idleTimer = setTimeout(() => finishSync('done'), 25000);
    emit();
    return;
  }
  sync.active = false;
  sync.status = status;
  emit();
  if (cmdChar && live.connected) setTimeout(() => requestBattery().catch(() => {}), 500);
}

export async function startSync() {
  if (!cmdChar) throw new Error('Connect your band first');
  if (sync.active) return;
  Object.assign(sync, { active: true, records: 0, batches: 0, skipped: 0, unknown: 0, latest: null, earliest: null, status: 'syncing', error: null });
  passRecords = 0; diag.passes = 0; batchSeen = 0; batchKept = 0;
  emit();
  await write(buildStartHistory(counter++));
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => finishSync(sync.records ? 'done' : 'empty'), 25000);
}

export async function stopSync() {
  if (!sync.active) return;
  try { await write(buildAbortHistory(counter++)); } catch { /* ignore */ }
  finishSync('stopped');
}

const emit = () => { live.sync = { ...sync }; subs.forEach((f) => f({ ...live })); };
let emitTimer = null;
const emitSoon = () => { if (!emitTimer) emitTimer = setTimeout(() => { emitTimer = null; emit(); }, 500); };
export const onLive = (f) => { subs.add(f); f({ ...live }); return () => subs.delete(f); };
export const liveState = () => ({ ...live });
export const bluetoothAvailable = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

function setStatus(status, error = null) { live.status = status; live.error = error; emit(); }

export async function pickBand() {
  if (!bluetoothAvailable()) throw new Error('This browser has no Bluetooth. On iPhone, open TEMPO in the Bluefy app.');
  setStatus('searching');
  try {
    device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'WHOOP' }, { namePrefix: 'Whoop' }],
      optionalServices: [UUID.service, UUID.heartRate, UUID.battery]
    });
  } catch (e) {
    setStatus('idle', e.name === 'NotFoundError' ? null : e.message);
    throw e;
  }
  store.update((s) => { s.band.name = device.name || 'Whoop band'; s.mode = 'live'; });
  device.addEventListener('gattserverdisconnected', onDisconnect);
  await connect();
}

export async function reconnect() {
  if (!bluetoothAvailable()) return false;
  if (!device && navigator.bluetooth.getDevices) {
    const known = await navigator.bluetooth.getDevices();
    device = known.find((d) => (d.name || '').toUpperCase().startsWith('WHOOP')) || null;
    if (device) device.addEventListener('gattserverdisconnected', onDisconnect);
  }
  if (!device) return false;
  await connect();
  return true;
}

async function connect() {
  setStatus('connecting');
  counter = 1;
  try {
    server = await device.gatt.connect();
    // Custom service: turn on the heart-rate broadcast.
    try {
      const all = await server.getPrimaryServices();
      diag.services = all.map((x) => x.uuid);
    } catch { /* listing is optional */ }
    try {
      const svc = await server.getPrimaryService(UUID.service);
      diag.customService = true;
      cmdChar = await svc.getCharacteristic(UUID.cmdToStrap);
      diag.cmdChar = true;
      try {
        const reply = await svc.getCharacteristic(UUID.cmdFromStrap);
        reply.addEventListener('characteristicvaluechanged', (ev) => {
          const v = ev.target.value;
          diag.replies = [hex(v), ...diag.replies].slice(0, 6);
          const r = parseResponse(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
          if (r && r.cmd === CMD.SEND_HISTORY) diag.historyReply = 'result ' + r.result + ' · ' + Array.from(r.body, (b) => b.toString(16).padStart(2, '0')).join('');
          if (r && r.cmd === CMD.GET_BATTERY && r.result === 1 && r.body.length >= 2) {
            const pct = Math.round((r.body[0] | (r.body[1] << 8)) / 10);
            if (pct >= 0 && pct <= 100) store.update((s) => { s.band.strapBattery = pct; s.band.strapBatteryAt = Date.now(); });
          }
          emit();
        });
        await reply.startNotifications();
      } catch { /* replies are optional */ }
      try {
        const dataChar = await svc.getCharacteristic(UUID.data);
        assembler = new FrameAssembler(onDataFrame);
        dataChar.addEventListener('characteristicvaluechanged', (ev) => {
          const v = ev.target.value;
          assembler.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
        });
        await dataChar.startNotifications();
        diag.dataChannel = true;
      } catch (e) { diag.dataChannel = false; console.warn('No data channel', e); }
      try { const ev = await svc.getCharacteristic(UUID.events); await ev.startNotifications(); } catch { /* optional */ }
      // Order matters (from captures of the official app): one confirmed write first,
      // then the clock, then let the link settle before starting the download.
      await requestBattery();
      await syncClock();
      await sendCommand(CATEGORY.HR_BROADCAST, 1);
      await new Promise((r) => setTimeout(r, 1500));
      if (diag.dataChannel) startSync().catch((e) => { sync.error = e.message; });
      clearInterval(batteryTimer);
      batteryTimer = setInterval(() => { if (live.connected) requestBattery().catch(() => {}); }, 10 * 60 * 1000);
    } catch (e) {
      diag.customService = diag.customService || false;
      diag.lastResult = 'Command channel not found: ' + e.message;
      console.warn('Custom service unavailable; using the standard heart-rate service only', e);
    }
    const hrSvc = await server.getPrimaryService(UUID.heartRate);
    const hrChar = await hrSvc.getCharacteristic(UUID.hrMeasurement);
    hrChar.addEventListener('characteristicvaluechanged', (ev) => {
      const { hr, rr } = parseHeartRate(ev.target.value);
      live.hr = hr;
      live.rr = [...live.rr, ...rr].slice(-120);
      logSample(hr, rr);
      emit();
    });
    await hrChar.startNotifications();
    readBattery();
    live.connected = true;
    setStatus('connected');
  } catch (e) {
    live.connected = false;
    setStatus('error', e.name === 'NetworkError' || /connect/i.test(e.message) ? "Couldn't reach the band. Tap Reconnect and pick it again." : e.message);
    throw e;
  }
}

async function readBattery() {
  try {
    const svc = await server.getPrimaryService(UUID.battery);
    const ch = await svc.getCharacteristic(UUID.batteryLevel);
    const v = await ch.readValue();
    store.update((s) => { s.band.battery = v.getUint8(0); });
  } catch { /* the band may not expose battery this way */ }
}

export async function sendCommand(category, value) {
  if (!cmdChar) throw new Error('Not connected to the band');
  await write(buildCommand(counter++, category, value));
}

const SYNC_CMDS = [CMD.SEND_HISTORY, CMD.HISTORY_ACK, CMD.ABORT_HISTORY];
async function write(pkt) {
  if (sync.active && !SYNC_CMDS.includes(pkt[6])) {
    // Any other command mid-download makes the band stop streaming its stored data.
    diag.deferred = (diag.deferred || 0) + 1;
    return;
  }
  diag.lastSent = Array.from(pkt, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    if (cmdChar.writeValueWithResponse) await cmdChar.writeValueWithResponse(pkt);
    else await cmdChar.writeValue(pkt);
    diag.lastResult = 'Sent OK at ' + new Date().toLocaleTimeString();
  } catch (e) {
    diag.lastResult = 'Write failed: ' + e.message;
    emit();
    throw e;
  }
  emit();
}

let batteryTimer = null;
// Asks the band for its own battery level; the answer arrives on the reply channel.
export async function requestBattery() {
  if (!cmdChar) return;
  await write(buildGetBattery(counter++));
}

// Sets the band's clock to the phone's time (UTC seconds).
export async function syncClock() {
  if (!cmdChar) return;
  await write(buildSetClock(counter++, Math.floor(Date.now() / 1000)));
  diag.clockSynced = new Date().toLocaleTimeString();
}

// Sets the band's vibrating alarm for a Date. The band holds one alarm at a time.
export async function setBandAlarm(when) {
  if (!cmdChar) throw new Error(diag.customService === false ? "TEMPO couldn't find the band's command channel (see Band diagnostics)" : 'Connect your band first');
  if (sync.active) await stopSync();
  await syncClock();
  await new Promise((r) => setTimeout(r, 300));
  await write(buildAlarm(counter++, Math.floor(when.getTime() / 1000)));
}

function onDisconnect() {
  flushMinute();
  if (sync.active) finishSync('interrupted');
  live.connected = false; live.hr = null;
  setStatus('disconnected');
}

// Turn the heart-rate broadcast off when TEMPO goes to the background, so the band
// doesn't keep broadcasting (and draining its battery) after the phone drops the connection.
// Turn it back on when TEMPO comes back.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!cmdChar || !live.connected) return;
    sendCommand(CATEGORY.HR_BROADCAST, document.hidden ? 0 : 1).then(() => (document.hidden ? null : requestBattery())).catch(() => {});
  });
  window.addEventListener('pagehide', () => { if (cmdChar && live.connected) sendCommand(CATEGORY.HR_BROADCAST, 0).catch(() => {}); });
}

export async function disconnect() {
  try { if (cmdChar) await sendCommand(CATEGORY.HR_BROADCAST, 0); } catch { /* ignore */ }
  if (device && device.gatt.connected) device.gatt.disconnect();
}
