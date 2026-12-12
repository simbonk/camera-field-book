# Field Book · Analog Camera Field Inspector

An offline-first Progressive Web App for inspecting and buying used 35mm cameras on site: estate sales, basements, antique malls. No backend and no build step; it is vanilla HTML, CSS and JavaScript (ES modules).

## Run it

Any static file server works. Service workers and sensors need HTTPS or `localhost`.

```sh
npx http-server -p 8080 .
# open http://localhost:8080
```

To use it on a phone, host the folder on any HTTPS static host (GitHub Pages works), open it in Safari or Chrome, and use **Add to Home Screen**. After the first load it works with no signal.

## Deploy on Vercel

Import the repo in Vercel and keep the defaults: Framework Preset **Other**, no build command, output directory = project root. `vercel.json` sets the headers the PWA needs (no-cache on `sw.js` and `index.html`, manifest content type, and a Permissions-Policy that allows mic, camera and motion sensors). Vercel serves HTTPS, which the service worker and sensors require.

Updates: the page is fetched network-first (with a 2.5 s fallback to the cached copy), and other files are served from cache and refreshed in the background, so a new deploy shows up within a launch or two. Bump `VERSION` in `sw.js` when you want to drop old caches outright.

## What's in it

| Area | Status |
| --- | --- |
| Garage: session cards with camera icon, finish, serial, date/location, price, shutter badge, status; Owned / Passed / All filter | Done |
| Baseline calibration of a purchased body (1s–1/30s + 1/60s), shown as a ghost trace in later tests of the same model | Done |
| New inspection: 12 built-in models, finish, finder/variant, asking price, serial, location | Done |
| Field checklist: model quirks sorted by frequency (common expanded, moderate amber, rare collapsed) + universal checklist; pass / fail / note | Done |
| Shutter Lab A: mic + accelerometer fusion, 2.5 s rolling buffer, auto-trigger, SNR fallback, draggable cursors, ms / speed / stop error | Done |
| Shutter Lab B: slow-mo clip analyser (3 gate zones, open frames, speed, capping flag, filmstrip) | Done (seek-based decode) |
| Field tools: light table, EV reference + meter comparison, loupe with max zoom, contrast, invert, torch, freeze | Done |
| Light meter: scene EV from a sample photo's EXIF (iPhone and Android) or live via manual exposure (Chrome on Android), suggested shutter/aperture for your film ISO, per-phone calibration offset | Done |
| BYO-LLM importer: prompt copy, JSON paste, validation, SVG sanitising, live preview, override built-ins + reset | Done |
| Camera editor: edit basics, add / edit / reorder / delete quirks, replace each finish’s icon (sanitised, live preview), reset to default | Done |
| Wrap-up: outcome, price paid, notes | Done |
| Backup / restore of all local data to a JSON file | Done (extra) |

## Layout

```
index.html, manifest.webmanifest, sw.js   App shell, install manifest, offline cache
css/app.css                               Design system
js/app.js                                 Router, Garage, Setup, Workspace, Wrap-up
js/cameras.js                             12-model database and quirks
js/silhouettes.js                         Hand-drawn front-view icons for the 12 bodies
js/icons.js                               SVG sanitiser for imported icons
js/exif.js                                EXIF exposure reader for the light meter
js/analysis.js                            Shutter signal analysis (pure functions)
js/sensors.js, js/capture-worklet.js      Mic + accelerometer capture
js/store.js, js/db.js                     IndexedDB persistence
js/views/*.js                             Checklist, Shutter Lab, Slow-mo, Tools, Importer, Editor
```

## Privacy and storage

Sessions, checklists, test results, baselines and custom profiles are stored in IndexedDB on the device. Raw audio, accelerometer arrays and video clips stay in memory only. Audio is reduced to an envelope right after analysis, and video object URLs are revoked when the analysis finishes.

## Known limits

- The live test times the gap between the two shutter clicks. That is reliable from 1s to about 1/30s. 1/60s is a reference against your own baseline, not a verdict.
- Microphone and accelerometer clocks are aligned from callback timestamps, which is accurate to a few milliseconds. The accelerometer is only used to gate which clicks count, so this does not affect the measured time.
- Slow-mo decoding seeks frame by frame through a `<video>` element instead of WebCodecs, so it works on iOS Safari. Clips are capped at 2,400 frames (10 s at 240 fps); trim them first.
- Some phones save high-fps clips as slowed-down 30 fps files. Choose "Slowed-down file" for those.
- The light meter is a reflected, centre-weighted estimate (about ±1 stop until calibrated). Live mode needs manual exposure control, which only Chrome on Android exposes; iPhone Safari uses the photo mode.
- Not yet tested on physical iOS and Android devices.

## Design

Matte black surfaces, restrained sans-serif type, fine engraved-style white markings and a dial-scale tick strip, with a single thin red accent line. Tap targets are 48–64 px, primary actions sit at the bottom in thumb reach, and body text is high-contrast white on black for daylight use.
