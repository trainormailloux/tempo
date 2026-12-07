# TEMPO

Recovery, strain and sleep for a Whoop 4.0 band, with no subscription. TEMPO is a web app that talks to the band over Bluetooth and keeps all data on your phone.

**Open it:** https://trainormailloux.github.io/tempo/

## Using it

| Device | How |
| --- | --- |
| iPhone | Install the free **Bluefy** browser from the App Store, open the link above in it, then tap Share → Add to Home Screen |
| Android | Open the link in Chrome |
| Computer | Open the link in Chrome or Edge |

1. Charge the band and keep it close. Don't connect it to the official Whoop app.
2. Tap **Connect my band** and pick the WHOOP band from the list.
3. Wear it. Recovery starts after a few nights, once TEMPO has learned your normal.

You can also tap **Try it with sample data** to explore every screen without a band.

## What works

- Downloads the readings stored on the band (about one per second, kept for days), so it doesn't need to stay connected overnight
- Live heart rate and beat-to-beat (RR) intervals while connected
- HRV (RMSSD), resting heart rate, heart-rate zones
- Strain (0–21), recovery (0–100%), sleep performance and sleep need
- Recording workouts, plus auto-detected workouts you can save or dismiss
- 14 and 30 day trends, CSV export, offline use

## Being worked on

- Sleep stages (needs movement data from the stored records)
- Reliable alarm timing (setting it works; testing how consistent it is)
- Apple Health and Strava (need the App Store version)

## How the scores work

- **HRV**: RMSSD of the beat-to-beat intervals, taken from the calmest quarter of the night
- **Recovery**: last night's HRV and resting heart rate compared with your own 30-day normal, adjusted for how much of your needed sleep you got
- **Strain**: heart-rate-reserve training load per minute, squashed onto 0–21 so higher levels take more effort
- **Sleep need**: your baseline, plus extra for yesterday's strain and recent sleep debt

All tuning values live at the top of `js/metrics.js`.

## Project layout

```
index.html            app page and launch screen
css/app.css           styles
js/app.js             routing, actions, workout recording
js/views.js           screens
js/ble.js             Bluetooth connection to the band
js/protocol.js        command format and checksum
js/metrics.js         scoring
js/store.js           on-device storage
js/demo.js            sample data
sw.js                 offline support
```

No build step. To run it locally: `python -m http.server` in this folder, then open http://localhost:8000 in Chrome.

## Credits

The command format and Bluetooth service layout come from the Whoop 4.0 reverse-engineering notes at [bWanShiTong/reverse-engineering-whoop-post](https://github.com/bWanShiTong/reverse-engineering-whoop-post).

## Notes

TEMPO is a personal project and isn't affiliated with or endorsed by WHOOP, Inc. It's a fitness tool, not a medical device.

## PC test script

`tools/whoop_test.py` checks the band from a Windows PC: `pip install bleak`, then `python tools/whoop_test.py`. It turns on the heart-rate broadcast and prints live heart rate for 60 seconds.

`tools/whoop_buzz.py` makes the band vibrate from a PC by setting its alarm a few seconds ahead: `python tools/whoop_buzz.py` (or add a number of seconds).
