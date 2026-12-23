# PITWALL — Learn Formula 1

An animated, interactive fan-made guide to Formula 1, from the basics up to engineering detail,
plus a 3D driving game on its own page (`drive.html`).

Serve the folder locally (the driving game needs a web server, not `file://`):

```
python serve.py
```

`serve.py` runs on port 8080 and tells the browser not to cache old files. To play on a phone on the same Wi-Fi, open
`http://<your-PC-IP>:8080` on the phone. Touch controls appear automatically.

## Files

- `index.html` — the learning site (one scrolling page)
- `drive.html` — the 3D driving game on its own page
- `js/data.js` — all site content (teams, tracks, quiz, glossary…)
- `js/main.js` — site animations and interactive sections
- `js/drive.js` — the driving game: track builder, physics, bridges, tunnels, car, audio, HUD
- `js/rivals.js` — AI opponents: racing line, overtaking, contact, finishing order
- `js/world.js` — per-circuit environments (sky, water, terrain, cities, landmarks)
- `tools/build-lite-assets.mjs` — makes the small car model and sound clips the game downloads
- `audio/`, `models/` — third-party recordings and 3D car model, see their `CREDITS.md`

## Android and iOS apps

The apps are the same site wrapped with Capacitor 8. `www/` is made by a script, so edit the normal files, not `www/`.

First time on any computer (needs Node 22 or later): `npm ci`

After every change to the site: `npm run app:sync` (rebuilds `www/` and copies it into both phone projects)

- **Android:** open the `android` folder in Android Studio, plug in a phone with USB debugging on, and press Run.
- **iOS (Mac with Xcode 26 or later):** run `npm ci` and `npm run app:sync`, open `ios/App/App.xcodeproj`, choose your
  team under Signing & Capabilities, and press Run.

App files: `capacitor.config.json` (name and app ID), `app/` (main screen `home.*`, the no-scroll
Learn and Drive screens `pages.*`, and Back button, screen-on and photo sharing in `native.js`),
`tools/build-app.mjs` (makes `www/`), `android/` and `ios/` (phone projects).

## Credits

- Engine, tyre and race-start recordings: Edvvc (Ed Pond), Wikimedia Commons, CC BY-SA 3.0 — `audio/CREDITS.md`
- Car model "F1 2022 {FREE!!}": 3dblender_1, Sketchfab, CC BY 4.0 — `models/CREDITS.md`
- three.js (MIT), loaded from jsDelivr

Unofficial fan project, not affiliated with Formula 1, the FIA or any team.
