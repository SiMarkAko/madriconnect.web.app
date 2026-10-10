# MadriConnect

**Find Local Services in Madridejos, Cebu, Philippines**

MadriConnect is a mobile directory app that helps residents and visitors of Madridejos quickly find local service providers — mobile repair shops, laptop repair shops, and printing services — all in one app.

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
- **Shop Details** – Address, contact, status (Open/Closed), price range, description, directions
- **Guest Mode** – Continue without login (browse, search, view map)
- **Login Roles** – Admin / Guest only
  - Admin can Add, Edit, Delete shops + Set Location (tap-to-drop pin)
  - Guest can browse, search, view map (same as old User role)
- **Add Shop** – Name, category, barangay, address, phone, status, price, description, GPS coords, image upload or URL
- **Offline-safe** – CDN fallback warnings for Bootstrap / Leaflet, localStorage mock backend
- **Bottom Tabs** – Home / Map / Developer pages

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
madriconnect/
├── index.html          # Main UI (intro, login, home, map, dev, detail, modals)
├── css/style.css       # App styling
├── js/
│   ├── app.js              # Main logic (~3000 lines)
│   └── unverified-shops.js # Seed / extra data
├── img/                # Logo, splash, banner, dev photo
├── config.xml          # Cordova config (id: com.quickconnect.app)
├── package.json
└── res/                # Cordova resources
```

## Getting Started

### Requirements

- Node.js 18+
- Java JDK 11 or 17
- Android Studio + Android SDK (API 33+)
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

To make a release APK:
```bash
cordova build android --release
```

## Demo Accounts

Admin login is hash-based — no plaintext password in the repo.
Hash lives in `www/js/auth-config.js` (`ADMIN_HASH` = SHA-256 of `email:password`).

| Role  | How to login |
|-------|--------------|
| Admin | Use the admin email + password given during defense/demo |
| Guest | Continue as Guest button (no login needed) |

> To change credentials, generate a new hash with `node -e "console.log(require('crypto').createHash('sha256').update('email:password'.toLowerCase()).digest('hex'))"` and replace `ADMIN_HASH`, then rebuild the APK.

## Configuration

`config.xml` highlights:

- App ID: `com.quickconnect.app`
- Name: `MadriConnect`
- Orientation: portrait
- Min SDK: 22, Target/Compile SDK: 36
- Allowed intents: `tel:*`, `sms:*`, `mailto:*`, `geo:*`
- Map tiles allowed: OpenStreetMap / ArcGIS

## Permissions (Android)

- Location (GPS_REQUIRED) – for Nearby + Use My Location
- Internet – for map tiles, fonts, CDN

## Roadmap / TODO

- [ ] Real backend (Firebase / Supabase) instead of localStorage
- [ ] Shop ratings & reviews
- [ ] Favorites / bookmarks
- [ ] Proper app icon set (currently single jpg reused for all densities)
- [ ] Play Store release build with signing

## Author

**Mark Argie R. Sarraga**
Madridejos, Cebu, Philippines
© 2025 MadriConnect

Made with passion for Madridejos.

## License

MIT – see `LICENSE` (or add one if missing).
