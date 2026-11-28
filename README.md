# Gym Plan

A small offline-friendly web app for Andrii's 2-session maintenance gym plan (v2): Day A–D, workout mode, set tracker, rest timer and history kept on the phone.

- Plain HTML, CSS and JavaScript — no build step. Open `index.html` through any static server.
- Exercise data lives in `data/plan.json` (sets, reps, rest, cues, demo video, photos, drawings).
- Drawings are SVG files in `sketches/`.
- `sw.js` caches the app for offline use. Bump `VERSION` in `sw.js` after changing files.
- History and last-used weights are stored in the browser's `localStorage` on the device only.

Credits: photos from Pexels (free licence, hotlinked from images.pexels.com); demo videos embedded from YouTube (credit to each channel); drawings made for this plan.

Run locally: `npx serve .` or `python3 -m http.server` in this folder.
