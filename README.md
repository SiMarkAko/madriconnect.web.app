# MadriFinder

**Find Local Services in Madridejos, Cebu, Philippines**

MadriFinder is a mobile directory app that helps residents and visitors of Madridejos quickly find local service providers — mobile repair shops, laptop repair shops, and printing services — all in one app.

Built with **Apache Cordova** for Android.

> Developer: **Mark Argie R. Sarraga** — BSIT 3rd Year, IT Student, Madridejos, Cebu

---

## Features

- **Home Directory** – Browse 11 pre-listed local shops
- **Search** – Search shops and services by name
- **Barangay Filter** – Filter by All + 14 barangays of Madridejos with counts:
  Bunakan, Kangwayan, Kaongkod, Kodia, Maalat, Malbago, Mancilang, Pili, Poblacion, San Agustin, Tabagak, Talangnan, Tarong, Tugas
- **Category Filter** – Mobile Repair / Laptop Repair / Printing Services
- **Nearby You** – Geolocation-based nearby shops with distance (GPS)
- **Interactive Map** – Leaflet.js map with shop pins, search, recenter, and legend
- **Shop Details** – Address, contact, status, price range, description, directions
- **Opening Hours** – Optional open/close times with overnight support and computed Open now / Closed now badges
- **Ratings & Reviews** – Star summary and device-local reviews per shop
- **Share & Report** – Share shop details and report incorrect information
- **Pull to Refresh** – Pull down on Home to refresh listings and trigger sync
- **Settings** – Theme, language, storage management, privacy policy, about and developer info
- **Guest Mode** – Continue without login (browse, search, view map)
- **Login Roles** – Admin / Guest only
  - Admin can Add, Edit, Delete shops + Set Location (tap-to-drop pin)
  - Guest can browse, search, view map (same as old User role)
- **Add Shop** – Name, category, barangay, address, phone, status, hours, price, description, GPS coords, image upload or URL
- **Offline-first** – Bootstrap, Bootstrap Icons, Leaflet and PouchDB are bundled locally; the app works without internet using local data
- **Bottom Tabs** – Home / Map / Settings pages

## Tech Stack

- Apache Cordova 12 + cordova-android 15
- HTML / CSS / JS
- Bootstrap 5.3.2 + Bootstrap Icons
- Leaflet.js 1.9.4 (OpenStreetMap)
- Plugins:
  - `cordova-plugin-geolocation`
  - `cordova-plugin-statusbar`
  - `cordova-plugin-inappbrowser`

## Screenshots

Add your screenshots to `screenshots/` and update these links:

```
screenshots/home.png
screenshots/map.png
screenshots/detail.png
```

Example:
```md
![Home](screenshots/home.png)
![Map](screenshots/map.png)
```

## Project Structure

```
madrifinder/
├── www/
│   ├── index.html          # Main UI (intro, login, home, map, settings, detail, modals)
│   ├── css/style.css       # App styling
│   ├── js/
│   │   ├── app.js              # Main logic
│   │   ├── auth-config.js      # Demo admin hash
│   │   ├── sync-config.js      # CouchDB sync endpoint
│   │   └── unverified-shops.js # Seed / extra data
│   └── img/                # Logo, splash, shop photos
├── config.xml              # Cordova config (id: com.madrifinder.app)
├── package.json
├── docs/                   # Privacy, Data Safety, release guide
├── res/
│   ├── icon/android/       # Launcher + adaptive icon set
│   ├── screen/             # Splash notes
│   └── xml/                # Network security config (demo only)
└── sync-server/            # Demo CouchDB-compatible server
```

## Getting Started

### Requirements

- Node.js 18+
- Java JDK 11 or 17
- Android Studio + Android SDK Platform 36
- Gradle

### 1. Install dependencies

```bash
npm install
npm install -g cordova
```

### 2. Add Android platform (already added in this repo, skip if `platforms/android` exists)

```bash
npm run platform-add
# or: cordova platform add android
```

### 3. Run in browser (quick test)

Just open `index.html` in a browser, or:

```bash
cordova platform add browser
cordova run browser
```

> Note: Geolocation and some Cordova plugins only work on device/emulator.

### 4. Build & Run on Android

```bash
npm run build-android
npm run run-android

# or directly:
# cordova build android
# cordova run android
```

The APK will be at:
```
platforms/android/app/build/outputs/apk/debug/app-debug.apk
```

To make a signed release APK/AAB, follow `docs/RELEASING.md`:
```bash
npm run build-android-release
# or: cordova build android --release --buildConfig build.json
```

## Demo Accounts

Admin login is hash-based — no plaintext password in the repo.
Hash lives in `www/js/auth-config.js` (`ADMIN_HASH` = SHA-256 of `email:password`).

| Role  | How to login |
|-------|--------------|
| Admin | Use the admin email + password given during defense/demo |
| Guest | Continue as Guest button (no login needed) |

> To change credentials, generate a new hash with `node -e "console.log(require('crypto').createHash('sha256').update('email'.toLowerCase()+':'+'password').digest('hex'))"` (email lowercased, password as typed) and replace `ADMIN_HASH`, then rebuild the APK.

## Configuration

`config.xml` highlights:

- App ID: `com.madrifinder.app`
- Name: `MadriFinder`
- Orientation: portrait
- Min SDK: 23, Target/Compile SDK: 36
- Adaptive launcher icons from `res/icon/android/`
- Allowed intents: `tel:*`, `sms:*`, `mailto:*`, `geo:*`
- Map tiles allowed: OpenStreetMap / ArcGIS

## Permissions (Android)

- Location (GPS_REQUIRED) – for Nearby + Use My Location
- Internet – for map tiles, optional web fonts, geocoding and sync (app UI libraries are bundled locally)

## Privacy & Release

- In-app policy: Settings > Privacy Policy
- Full policy: `docs/PRIVACY.md`
- Play Console Data Safety answers: `docs/DATA_SAFETY.md`
- Signing and release steps: `docs/RELEASING.md`

## Roadmap / TODO

- [ ] Real backend (Firebase / Supabase) instead of device-local reviews/reports
- [ ] Server-side admin authorization
- [ ] HTTPS sync endpoint and removal of demo cleartext rules
- [ ] Favorites / bookmarks
- [ ] Play Store listing assets and first signed release

## Author

**Mark Argie R. Sarraga**
Madridejos, Cebu, Philippines
© 2025 MadriFinder

Made with passion for Madridejos.

## License

MIT – see `LICENSE` (or add one if missing).
