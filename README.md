# SatScope Zahra

SatScope is a mobile web application that shows the position of every active satellite in Earth orbit in real time. It works offline after the first use.

**Live app:** https://fatima-tu-zahrah.github.io/satscope/

**Current version:** SatScope Zahra 2.0 (December 2026): exact rise and set times, a rough margin for each pass, and support for satellites with 6-digit catalog numbers.

## Screenshots

| 3D globe | Satellite details | Launch information | 2D map | Filters |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/globe.png" width="170" alt="3D globe with all active satellites"> | <img src="docs/screenshots/details-live.png" width="170" alt="Live position of the ISS"> | <img src="docs/screenshots/details-launch.png" width="170" alt="Launch information of the ISS"> | <img src="docs/screenshots/map-2d.png" width="170" alt="2D world map"> | <img src="docs/screenshots/filters.png" width="170" alt="Filters panel"> |

The screenshots show real data for 15,759 active satellites.

## Features

- Shows more than 10,000 active satellites on a 3D globe or a 2D world map.
- Updates the position of each satellite every second.
- Shows the details of a satellite when you tap it:
  - Current position: the country or ocean below it, latitude and longitude, altitude and speed.
  - Launch information: launch date, time in orbit, launch site, country or owner, and international designator.
  - Orbit information: orbit type, altitude range, orbital period, inclination and radar size.
  - The ground track of the orbit and the area of the Earth that can see the satellite.
  - The next times the satellite passes over your location, to the second, with a rough margin based on the age of the orbit data.
- Search by satellite name or NORAD catalog number.
- Filters by satellite type, orbit type, country or operator, and satellites above your location.
- Day and night shading on the Earth.
- Works offline. The satellite positions are calculated on the device.
- Can be installed on an Android phone from the browser.

## How to Use

1. Open the live app link in Google Chrome on your phone.
2. Open the browser menu and select **Install app** or **Add to Home screen**.
3. Open the app once while connected to the internet. The app saves the data for offline use.
4. Drag the map to move it. Use two fingers to zoom.
5. Tap a satellite to see its details.
6. Use the location button to show your position and to calculate passes over you.

## How It Works

![How SatScope gets and shows its data](docs/images/overview.svg)

The app uses orbital elements in the OMM format, which describe the orbit of each satellite. OMM replaces the older Two-Line Element (TLE) format, which cannot hold the 6-digit catalog numbers given to satellites since July 2026. The app calculates the position of each satellite from these elements with the SGP4 orbit model. Because the calculation runs on the device, no internet connection is needed to show the satellites.

A GitHub Actions workflow downloads new orbit data and catalog data from CelesTrak twice a day and publishes the app to GitHub Pages. When the phone is online, the app gets the new data automatically.

The accuracy of the positions decreases slowly as the data gets older. The app shows the age of the data and gives a warning when the data is more than seven days old.

### Pass Times

Rise and set times are the moments when the satellite crosses the geometric horizon (0°). They agree with the [Skyfield](https://rhodesmill.org/skyfield/) library within 0.25 seconds for the same orbit data. Hills, buildings and the bending of light near the horizon are not included.

The "±" margin is a rough estimate, not a guarantee. It is three times the median error that [one study of Starlink satellites](https://arxiv.org/abs/2605.19850) found for orbit data of the same age. It does not cover satellites that change their orbit, and it is shown only for low Earth orbit and data up to seven days old.

## Project Structure

| File | Purpose |
| --- | --- |
| `index.html` | Main page of the app |
| `css/style.css` | Styles |
| `js/app.js` | Map drawing, user input, search, filters and the details panel |
| `js/worker.js` | Calculates the positions of all satellites in a background thread |
| `js/orbit.js` | Reads the orbital elements, finds passes and estimates their margin |
| `js/catalog.js` | Converts catalog codes into country names, launch site names and status text |
| `sw.js` | Service worker that stores the app and the data for offline use |
| `manifest.webmanifest` | Settings for installing the app on a phone |
| `scripts/build-data.mjs` | Downloads and prepares the satellite data |
| `test/` | Checks the pass times against reference values from Skyfield |
| `.github/workflows/deploy.yml` | Updates the data and publishes the app |

## Run Locally

Node.js 18 or later is required.

```bash
node scripts/build-data.mjs
python3 -m http.server 8080
```

Then open http://localhost:8080 in a browser.

To run the tests:

```bash
node --test
```

## Data Sources and Libraries

- Orbit data and satellite catalog: [CelesTrak](https://celestrak.org)
- Orbit calculation: [satellite.js](https://github.com/shashwatak/satellite-js)
- Map projection: [d3-geo](https://github.com/d3/d3-geo) and [topojson-client](https://github.com/topojson/topojson-client)
- Map data: [Natural Earth](https://www.naturalearthdata.com/) through [world-atlas](https://github.com/topojson/world-atlas)

## License

This project is available under the MIT License.

## Author

Fatima Tu Zahra, Electrical Engineering undergraduate, Namal University.
