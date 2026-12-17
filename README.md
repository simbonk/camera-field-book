# Field Book

A pocket inspection kit for buying used film cameras. Field Book walks you through a camera's known faults, times the shutter, checks the light meter, and keeps notes on what you bought or passed on. It runs in the phone's browser, works offline once loaded, and keeps everything on the device.

**Live app:** https://camera-field-book.vercel.app

## Install it on your phone

Open the live link, then add it to the Home Screen. It then opens full screen, works with no signal, and its data is safer from browser clean-ups.

- **iPhone / iPad (iOS 26):** in Safari tap the three-line menu button at the left of the address bar, then **Share**, then **View More**, then **Add to Home Screen**, and tap **Add**.
- **iPhone / iPad (iOS 18 and earlier):** in Safari tap **Share** in the toolbar, then **Add to Home Screen**, then **Add**.
- **Android (Chrome):** tap **⋮**, then **Add to Home screen** or **Install app**.

The Home Screen app keeps its own data, separate from the browser tab. If you started in the browser, back up there and restore in the installed app.

## What it does

- **Garage.** Every camera you've looked at, filtered by All, Owned, Considering or Skipped. Each card shows checklist progress and the shutter and meter results.
- **Inspection.** Pick a camera (12 built in, sorted A–Z with a filter box), set the finish and finder, and note the serial, asking price and where you found it.
  - **Overview:** status, prices, serial, variant, finish, notes and the test results.
  - **Checklist:** the shutter and light meter tests first, then the model's known faults (most common first), then general checks. Each item has Pass, Fail, N/A and a note. Red means failed, amber means take care, green means passed.
  - **Tools:** the two tests, plus a light table, an EV reference and a loupe.
- **Shutter test.**
  - *Microphone:* step-by-step, one firing per run, timing 1s to 1/30 (1/60 is a rough check).
  - *Slow-mo video:* counts the frames of light from a Slo-Mo clip of the open film gate, and compares three zones of the gate to spot capping.
  - The verdict fills itself in from the results, and you can change it.
- **Light meter test.** Upload a photo taken in the phone's Camera app. Field Book reads its exposure data and works out the scene's brightness (EV), then suggests linked ISO, aperture and shutter settings to compare against the camera's meter. Readings can be saved to the inspection.
- **Quick tools.** The shutter test and other tools for any camera, without starting an inspection.
- **Your own cameras.** Copy a prompt into any AI chat (ChatGPT, Gemini, Claude) and paste its reply back. Field Book checks it and adds the camera with its known faults, an icon, and which standard checks it can skip (a fixed-lens camera has no mount to check). Those checks are hidden from its checklist, score and seller report, and can be switched on or off under Edit. Any camera's faults and icon can be edited, built-ins can be reset, and cameras you added can be deleted.
- **Backup and restore.** Everything goes into one JSON file. For active users, a small save icon appears on Home after 10 new cameras, or after 3 months with at least 2 hours in the app. Use time is counted on the phone only.

## Privacy

- No account and no server-side storage. Inspections, test results and custom cameras live in IndexedDB on the device.
- Audio and video are analysed in memory and never stored or uploaded.
- Vercel Web Analytics and Speed Insights count anonymous page views and performance. Routes are sent without camera or inspection ids (for example `/s/[id]/checklist`), and no inspection content leaves the phone.
- Browsers can clear website data. Safari may do this after about a week without a visit (installed Home Screen apps are exempt), and deleting the app always does. Back up from the ••• menu.

## Report an issue

Open an issue at https://github.com/simbonk/camera-field-book/issues. Say which phone and browser you use and what you tapped. A screenshot helps. The ••• menu and the Help page link there too.

## Development

Vanilla HTML, CSS and JavaScript (ES modules). There is no build step and no dependencies.

```sh
npx http-server -p 8080 -c-1 .
# open http://localhost:8080
```

The microphone, camera and service worker need HTTPS or `localhost`. The Vercel analytics scripts return 404 locally; that's expected.

```
index.html, manifest.webmanifest, sw.js   App shell, install manifest, offline cache
css/app.css                               Styles
js/app.js                                 Router and screens: Garage, menu, Help, picker, setup, Overview, test screens
js/store.js, js/db.js                     IndexedDB data, backup bookkeeping
js/cameras.js, js/checklist.js            Built-in cameras, their faults, and the general checklist
js/camera-icons.js, js/silhouettes.js     Camera icons
js/tests.js                               Shutter and meter summaries and verdicts
js/analysis.js                            Shutter timing maths
js/sensors.js, js/capture-worklet.js      Microphone capture
js/exif.js                                Exposure data reader for the light meter
js/icons.js                               SVG sanitiser for imported icons
js/views/                                 Checklist, shutter, slow-mo, tools, meter, importer, editor
```

Routes are hash based, for example `#/s/<id>/checklist`, `#/s/<id>/test/shutter`, `#/quick/tools?open=ev` and `#/help?s=meter`.

## Deploy

Vercel deploys every push to `main` (Framework Preset **Other**, no build command, output = repo root). `vercel.json` sets no-cache on `sw.js` and `index.html` and allows the microphone and camera.

- **Updates:** the page loads network-first with a 2.5 s fallback to the cache, and other files are refreshed in the background, so a deploy shows up within a launch or two. Bump `VERSION` in `sw.js` with every release so old caches are dropped.
- **Analytics:** Web Analytics and Speed Insights are switched on in the Vercel project and loaded from `/_vercel/insights/script.js` and `/_vercel/speed-insights/script.js` in `index.html`. The service worker never caches `/_vercel/`.

## Known limits

- Sound timing is reliable from 1s to about 1/30. Use slow-mo for faster speeds.
- Slow-mo decoding seeks frame by frame, so long clips are slow. Trim to the firing.
- The light meter is a reflected, average estimate from the photo's exposure data. Within about 1 stop is normal for an old meter.
- iOS does not let a web page hide the "Take Photo" option in the upload menu. Photos taken that way have no exposure data, so Field Book asks for Photo Library instead.
