"""
whoop_test.py - first connection test for a Whoop 4.0 .

What it does:
  1. Finds the band over Bluetooth.
  2. Turns on the heart-rate broadcast with the command documented in
     github.com/bWanShiTong/reverse-engineering-whoop-post
  3. Prints live heart rate + RR intervals (beat-to-beat times) for 60 s.
  4. Turns the broadcast back off.

Setup (Windows PC with Bluetooth):
  pip install bleak
  python whoop_test.py

Checksum: the last 4 bytes of each command are a standard CRC-32 (same as
zlib.crc32) over every byte from index 4 onward, stored little-endian.
This was checked against all four example packets in the write-up; the
self-test below re-checks it every run.
"""

import asyncio
import struct
import zlib

from bleak import BleakClient, BleakScanner

CMD_TO_STRAP = "61080002-8d6d-82b8-614a-1c8cb0f8dcc6"    # write commands here
CMD_FROM_STRAP = "61080003-8d6d-82b8-614a-1c8cb0f8dcc6"  # replies to commands
HEART_RATE = "00002a37-0000-1000-8000-00805f9b34fb"     # standard BLE heart rate

HEADER_8 = bytes.fromhex("aa0800a8")  # header used by the short 8-byte commands
CAT_HR_BROADCAST = 0x0E


def build_command(counter: int, category: int, value: int) -> bytes:
    """Header + 0x23 + counter + category + value + CRC-32 (little-endian)."""
    body = HEADER_8 + bytes([0x23, counter & 0xFF, category, value])
    crc = zlib.crc32(body[4:]) & 0xFFFFFFFF
    return body + struct.pack("<I", crc)


def self_test() -> None:
    """Rebuild the documented packets; stop if the checksum logic is wrong."""
    known = {
        (0x07, 0x0E, 0x00): "aa0800a823070e00c7e40f08",  # HR broadcast off
        (0x08, 0x0E, 0x01): "aa0800a823080e016c935474",  # HR broadcast on
        (0x8C, 0x03, 0x01): "aa0800a8238c03017d5ec627",  # start activity
        (0x8D, 0x03, 0x00): "aa0800a8238d0300dc040351",  # stop activity
    }
    for (cnt, cat, val), expected in known.items():
        got = build_command(cnt, cat, val).hex()
        assert got == expected, f"checksum mismatch: {got} != {expected}"
    print("Self-test passed: checksum matches the documented packets.")


def on_heart_rate(_, data: bytearray) -> None:
    """Parse the standard Heart Rate Measurement format."""
    flags = data[0]
    if flags & 0x01:  # 16-bit heart rate
        hr = int.from_bytes(data[1:3], "little")
        i = 3
    else:             # 8-bit heart rate
        hr = data[1]
        i = 2
    if flags & 0x08:  # energy expended field present, skip it
        i += 2
    rr_ms = []
    if flags & 0x10:  # RR intervals present, units of 1/1024 s
        while i + 1 < len(data):
            rr_ms.append(round(int.from_bytes(data[i:i + 2], "little") / 1024 * 1000))
            i += 2
    print(f"HR {hr:3d} bpm   RR {rr_ms} ms")


def on_reply(_, data: bytearray) -> None:
    print("Band replied:", data.hex())


async def main() -> None:
    self_test()

    print("Scanning for the band (10 s)...")
    devices = await BleakScanner.discover(timeout=10)
    band = next((d for d in devices if d.name and "WHOOP" in d.name.upper()), None)
    if band is None:
        print("No Whoop found. Charge it, keep it close, and make sure it isn't connected to a phone.")
        return
    print(f"Found {band.name} at {band.address}")

    async with BleakClient(band) as client:
        await client.start_notify(CMD_FROM_STRAP, on_reply)
        await client.start_notify(HEART_RATE, on_heart_rate)

        counter = 1
        await client.write_gatt_char(CMD_TO_STRAP, build_command(counter, CAT_HR_BROADCAST, 1), response=True)
        print("Heart-rate broadcast ON. Reading for 60 s...")
        await asyncio.sleep(60)

        counter += 1
        await client.write_gatt_char(CMD_TO_STRAP, build_command(counter, CAT_HR_BROADCAST, 0), response=True)
        print("Heart-rate broadcast OFF. Done.")


if __name__ == "__main__":
    asyncio.run(main())
