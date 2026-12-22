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
- `js/world.js` — per-circuit environments (sky, water, terrain, cities, landmarks)
- `tools/build-lite-assets.mjs` — makes the small car model and sound clips the game downloads
- `audio/`, `models/` — third-party recordings and 3D car model, see their `CREDITS.md`

## Credits

- Engine, tyre and race-start recordings: Edvvc (Ed Pond), Wikimedia Commons, CC BY-SA 3.0 — `audio/CREDITS.md`
- Car model "F1 2022 {FREE!!}": 3dblender_1, Sketchfab, CC BY 4.0 — `models/CREDITS.md`
- three.js (MIT), loaded from jsDelivr

Unofficial fan project, not affiliated with Formula 1, the FIA or any team.
