// Whoop 4.0 Bluetooth protocol helpers.
// Command layout and UUIDs follow github.com/bWanShiTong/reverse-engineering-whoop-post.
// Checksum: standard CRC-32 (same as zlib.crc32) over every byte from index 4 on,
// appended little-endian. Verified against the four example packets in that write-up.

export const UUID = {
  service: '61080001-8d6d-82b8-614a-1c8cb0f8dcc6',
  cmdToStrap: '61080002-8d6d-82b8-614a-1c8cb0f8dcc6',
  cmdFromStrap: '61080003-8d6d-82b8-614a-1c8cb0f8dcc6',
  events: '61080004-8d6d-82b8-614a-1c8cb0f8dcc6',
  data: '61080005-8d6d-82b8-614a-1c8cb0f8dcc6',
  heartRate: 'heart_rate',
  hrMeasurement: 'heart_rate_measurement',
  battery: 'battery_service',
  batteryLevel: 'battery_level'
};

export const CATEGORY = { HR_BROADCAST: 0x0e };

const HEADER_8 = [0xaa, 0x08, 0x00, 0xa8];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Generic frame: [AA][length LE u16][CRC-8 of length][23][seq][cmd][data...][CRC-32 LE]
// length = payload bytes + 4; CRC-8 uses polynomial 0x07. Matches every documented packet.
function crc8(bytes) {
  let c = 0;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff; }
  return c;
}
const u32le = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
export function buildFrame(seq, cmd, data = []) {
  const payload = [0x23, seq & 0xff, cmd, ...data];
  const len = payload.length + 4;
  const lenBytes = [len & 0xff, (len >>> 8) & 0xff];
  const crc = crc32(payload);
  return new Uint8Array([0xaa, ...lenBytes, crc8(lenBytes), ...payload, ...u32le(crc)]);
}

export const CMD = { SET_CLOCK: 0x0a, GET_BATTERY: 0x1a, ALARM: 0x42 };

export const buildGetBattery = (seq) => buildFrame(seq, CMD.GET_BATTERY, [0x00]);

// Command response (type 0x24): [aa][len][crc8][24][seq][cmd][origin seq][result][body...][crc32]
// result 1 = success. Battery (cmd 0x1a) body = u16le, tenths of a percent.
export function parseResponse(u8) {
  if (u8.length < 13 || u8[0] !== 0xaa || u8[4] !== 0x24) return null;
  const len = u8[1] | (u8[2] << 8);
  const end = Math.min(u8.length - 4, len);
  return { cmd: u8[6], origin: u8[7], result: u8[8], body: u8.slice(9, end) };
}

// Sets the band's clock. A stuck or wrong clock stops alarms from going off.
// Payload: unix time (LE u32) + 0x01 commit byte (a 4-byte payload is silently ignored).
export function buildSetClock(seq, unixSeconds) {
  return buildFrame(seq, CMD.SET_CLOCK, [...u32le(unixSeconds >>> 0), 0x01]);
}

export function buildCommand(counter, category, value) {
  const body = [...HEADER_8, 0x23, counter & 0xff, category, value];
  const crc = crc32(body.slice(4));
  return new Uint8Array([...body, crc & 0xff, (crc >>> 8) & 0xff, (crc >>> 16) & 0xff, (crc >>> 24) & 0xff]);
}

// Alarm: aa 10 00 57 | 23 | counter | 42 01 | unix time (UTC seconds, little-endian) | 00 00 00 00 | CRC-32.
// The band buzzes when its clock reaches that time. Setting it a few seconds ahead = buzz now.
const HEADER_16 = [0xaa, 0x10, 0x00, 0x57];
export function buildAlarm(counter, unixSeconds) {
  const t = unixSeconds >>> 0;
  const body = [...HEADER_16, 0x23, counter & 0xff, 0x42, 0x01, t & 0xff, (t >>> 8) & 0xff, (t >>> 16) & 0xff, (t >>> 24) & 0xff, 0, 0, 0, 0];
  const crc = crc32(body.slice(4));
  return new Uint8Array([...body, crc & 0xff, (crc >>> 8) & 0xff, (crc >>> 16) & 0xff, (crc >>> 24) & 0xff]);
}

export const toHex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');

// Rebuilds the documented packets; returns true when the checksum logic matches.
export function selfTest() {
  const known = [
    [0x07, 0x0e, 0x00, 'aa0800a823070e00c7e40f08'],
    [0x08, 0x0e, 0x01, 'aa0800a823080e016c935474'],
    [0x8c, 0x03, 0x01, 'aa0800a8238c03017d5ec627'],
    [0x8d, 0x03, 0x00, 'aa0800a8238d0300dc040351']
  ];
  const alarmOk = toHex(buildAlarm(0x6d, 0x666536d0)) === 'aa100057236d4201d036656600000000f62deb81'
    && toHex(buildFrame(0x6d, 0x42, [0x01, 0xd0, 0x36, 0x65, 0x66, 0, 0, 0, 0])) === 'aa100057236d4201d036656600000000f62deb81';
  return alarmOk && known.every(([cnt, cat, val, hex]) => toHex(buildCommand(cnt, cat, val)) === hex);
}

// Standard Bluetooth Heart Rate Measurement (0x2A37).
export function parseHeartRate(dataView) {
  const flags = dataView.getUint8(0);
  let i = 1;
  let hr;
  if (flags & 0x01) { hr = dataView.getUint16(i, true); i += 2; } else { hr = dataView.getUint8(i); i += 1; }
  if (flags & 0x08) i += 2; // energy expended
  const rr = [];
  if (flags & 0x10) {
    while (i + 1 < dataView.byteLength) {
      rr.push(Math.round((dataView.getUint16(i, true) / 1024) * 1000));
      i += 2;
    }
  }
  return { hr, rr };
}
