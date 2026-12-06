"""
whoop_buzz.py - make a Whoop 4.0 vibrate from a Windows PC.

It sets the band's alarm a few seconds ahead, so the band buzzes almost right away.
The band holds one alarm at a time, so this replaces whatever alarm was set.

Setup:
  pip install bleak
  python tools/whoop_buzz.py            # buzz in about 10 seconds
  python tools/whoop_buzz.py 60         # buzz in 60 seconds

Alarm packet: aa 10 00 57 | 23 | counter | 42 01 | unix time (UTC, little-endian) | 00000000 | CRC-32
The CRC is zlib.crc32 over every byte from index 4 on, little-endian. The self-test below
rebuilds a documented alarm packet to prove it.
"""

import asyncio
import struct
import sys
import time
import zlib

from bleak import BleakClient, BleakScanner

CMD_TO_STRAP = "61080002-8d6d-82b8-614a-1c8cb0f8dcc6"


def build_alarm(counter: int, unix_seconds: int) -> bytes:
    body = bytes([0xAA, 0x10, 0x00, 0x57, 0x23, counter & 0xFF, 0x42, 0x01]) + struct.pack("<I", unix_seconds) + bytes(4)
    return body + struct.pack("<I", zlib.crc32(body[4:]) & 0xFFFFFFFF)


def self_test() -> None:
    got = build_alarm(0x6D, 0x666536D0).hex()
    assert got == "aa100057236d4201d036656600000000f62deb81", got
    print("Self-test passed.")


async def main() -> None:
    delay = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    self_test()
    print("Scanning for the band (10 s)...")
    devices = await BleakScanner.discover(timeout=10)
    band = next((d for d in devices if d.name and d.name.upper().startswith("WHOOP")), None)
    if band is None:
        print("No Whoop found. Charge it, keep it close, and disconnect it from your phone.")
        return
    async with BleakClient(band) as client:
        when = int(time.time()) + delay
        await client.write_gatt_char(CMD_TO_STRAP, build_alarm(1, when), response=True)
        print(f"Alarm sent to {band.name}. It should buzz in about {delay} seconds.")
        await asyncio.sleep(min(delay + 5, 30))


if __name__ == "__main__":
    asyncio.run(main())
