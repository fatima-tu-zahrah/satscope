# 🛰️ SatScope: Live Satellite Tracker

See **every active satellite in real time** (more than 10,000 of them) on a 3D globe or a flat 2D map.
Tap any satellite to see where it is right now, when and where it was launched, which country owns it,
and when it will next pass over you.

**It works offline.** Positions are calculated on your phone from orbit data the app saves,
so after you open it once with internet, you can use it with no connection.

## Features

- 🌍 **3D globe and 2D map** (switch with the toggle). Drag to move, pinch to zoom.
- 🛰️ **All active satellites**, coloured by type: Starlink, OneWeb, GPS/navigation, weather, Earth imaging, space stations and more.
- 👆 **Tap a satellite** to see:
  - Where it is now: which country or ocean it's over, latitude/longitude, altitude, speed
  - Launch date and how long it has been in space, launch site, country/owner, launch ID
  - Orbit type, height, time for one orbit, inclination, size
  - Its orbit path and the area of Earth that can see it
  - **Next passes over your location**
- 🔎 **Search** by name (e.g. `ISS`, `HST`, `NOAA 19`) or NORAD ID.
- 🎛️ **Filters** by type, orbit (LEO / MEO / GEO / HEO), country, or "only satellites above me right now".
- 🌙 Day and night shading on the Earth.
- 📴 **Offline**: installs to your home screen like a normal app.
- 🔄 **Fresh data automatically**: GitHub downloads new orbit data twice a day, and the app picks it up whenever you're online.

## Put it on GitHub and your phone (about 5 minutes)

### 1. Create the repository
1. Go to [github.com/new](https://github.com/new) and create a **public** repository, e.g. `satscope`.
2. Upload the project files. Either:
   - **Easy way:** on the new repo page click **"uploading an existing file"** and drag in *everything inside* the `sat-tracker` folder (including the `.github` folder; on a Mac press `Cmd + Shift + .` in Finder to see hidden folders). Then click **Commit changes**.
   - **With git:**
     ```bash
     cd sat-tracker
     git init
     git add .
     git commit -m "SatScope satellite tracker"
     git branch -M main
     git remote add origin https://github.com/YOUR-USERNAME/satscope.git
     git push -u origin main
     ```

### 2. Turn on GitHub Pages
1. In your repo, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.

### 3. Run it once
1. Open the **Actions** tab, click **"Update data & deploy"**, then **Run workflow**.
2. Wait about a minute for the green tick. Your app is now live at
   **`https://YOUR-USERNAME.github.io/satscope/`**

### 4. Install on your Android phone
1. Open that link in **Chrome** on your phone.
2. Tap **⋮ → Install app** (or "Add to Home screen"). You can also use the **Install app** button in the app's Filters panel.
3. Open it once with internet so it saves the satellite data. After that it **works offline**.

> **Want a real APK file?** Go to [pwabuilder.com](https://www.pwabuilder.com), paste your app's link, and choose **Android → Generate package**. You get an APK you can install or put on the Play Store.

## How it works

| Part | What it does |
| --- | --- |
| `scripts/build-data.mjs` | Downloads orbit data (TLEs) and the satellite catalog from [CelesTrak](https://celestrak.org) and combines them into `data/sats.json` |
| `.github/workflows/deploy.yml` | Runs that script twice a day and publishes the site to GitHub Pages |
| `js/worker.js` | Calculates every satellite's position each second (SGP4 orbit model) in the background |
| `js/app.js` | Draws the globe/map, handles taps, search, filters and the details panel |
| `js/catalog.js` | Turns catalog codes into names (countries, launch sites, status) |
| `sw.js` | Service worker that saves the app and the data on your phone for offline use |

**Accuracy:** positions are very accurate with fresh data and drift slowly as the data ages
(about a few km per day for low satellites). The app shows how old the data is and warns you after a week.

## Run it on your computer

```bash
node scripts/build-data.mjs     # download the latest data (needs Node 18+)
python3 -m http.server 8080     # or: npx serve .
```
Then open http://localhost:8080.

## Credits

- Orbit data and satellite catalog: [CelesTrak](https://celestrak.org) (Dr. T.S. Kelso)
- Orbit maths: [satellite.js](https://github.com/shashwatak/satellite-js)
- Maps: [d3-geo](https://github.com/d3/d3-geo), [topojson](https://github.com/topojson/topojson-client), [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas)

MIT License
