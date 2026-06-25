# 5/3/1 Workout PWA

A self-contained Progressive Web App for running your Wendler 5/3/1 (Boring But Big)
program, generated from `Wendler_531_Improved.xlsx`. Works offline once installed.

## What it does

**Workout tab** — pick the session to run (auto-suggests the next one). Live mode shows
one set at a time with a giant weight readout:

- **Begin** an exercise → shows its first set.
- **Set done** marks the set, starts the rest stopwatch (counts up from 0, no limit), and advances to the next set.
- After the **last set**, it jumps to the next exercise and shows **Begin** again.
- **Prev / Next** jump between exercises any time.
- On the AMRAP top set you log reps; the app estimates your 1RM (Epley) and flags PRs.

**Edit tab** — training maxes (all weights recalculate from these), per-lift increments,
"start next cycle" (auto-applies increments), the assistance editor (per lift & week:
add / remove / reorder / change sets, reps, %TM), bar weight & rounding.

**Progress tab** — best estimated 1RM per lift and a history of finished sessions.

All data is stored locally on the device (`localStorage`). Nothing is sent anywhere.

## Run it on your computer

From this folder:

```sh
python -m http.server 5173
```

Then open <http://localhost:5173>.

## Get it on your iPhone (offline at the gym)

iOS only lets a home-screen app work **offline** if it was first loaded over **HTTPS**
(a plain `http://192.168.x.x` local address is treated as insecure, so the offline cache
won't run — and that address is unreachable at the gym anyway). You load it once from a
free static host; after that it lives on your phone offline forever, no server needed.

**Easiest — Netlify Drop (no account/git):**
1. Go to <https://app.netlify.com/drop>.
2. Drag this whole `WorkoutApp` folder onto the page.
3. Open the URL it gives you in **Safari** on your iPhone.
4. Tap **Share → Add to Home Screen**. Open it once while online so it caches, then it
   works fully offline.

**Free & permanent — GitHub Pages:**
1. Create a repo and push these files (or upload via the web UI).
2. Settings → Pages → deploy from the `main` branch, root folder.
3. Open the `https://<user>.github.io/<repo>/` URL in Safari → Add to Home Screen.

> Local-only (home network) also works as a regular site, but **not** offline on iOS,
> for the reason above.

## After each cycle

When you've finished week 4, go to **Edit → Start next cycle**. It adds your increments
(+5 kg squat/deadlift, +2.5 kg bench/OHP by default) to each training max, bumps the
cycle number, and clears the completed marks so a fresh cycle begins.

## Files

| File | Purpose |
|------|---------|
| `index.html` | App shell + iOS meta tags |
| `js/data.js` | 5/3/1 template, assistance defaults, weight/e1RM math |
| `js/store.js` | State + `localStorage` persistence |
| `js/app.js` | UI, live runner, rest timer |
| `css/styles.css` | Dark, mobile-first styling |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA install + offline caching |

If you change any asset, bump `CACHE` in `sw.js` so installed phones pick up the new version.
