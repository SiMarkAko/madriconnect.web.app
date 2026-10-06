# MadriConnect

**Find Local Services in Madridejos, Cebu, Philippines**

MadriConnect is a mobile directory app for finding local shops and service providers in Madridejos, Cebu.

The app currently includes mobile repair, laptop repair, and printing services. Users can search for shops, check their locations, view shop details, and find nearby services using GPS.

Built with Apache Cordova for Android.

**Developer:** Mark Argie R. Sarraga
BSIT 3rd Year
Madridejos, Cebu, Philippines

## Features

* Home directory with 11 local shops
* Search shops and services
* Filter shops by barangay
* Filter shops by category
* Nearby shops using GPS
* Interactive map
* Shop details and contact information
* Open and closed shop status
* Price range and service description
* Guest mode
* Admin and User roles
* Add, edit, and delete shops
* Set shop location using the map
* Add shop images
* Local data storage using localStorage
* Android support through Apache Cordova

### Barangays

* Bunakan
* Kangwayan
* Kaongkod
* Kodia
* Maalat
* Malbago
* Mancilang
* Pili
* Poblacion
* San Agustin
* Tabagak
* Talangnan
* Tarong
* Tugas

### Categories

* Mobile Repair
* Laptop Repair
* Printing Services

## Screenshots

Screenshots can be placed in the `screenshots` folder.

```text
screenshots/
├── home.png
├── map.png
└── detail.png
```

Add them to this README:

```md
![Home](screenshots/home.png)
![Map](screenshots/map.png)
![Shop Details](screenshots/detail.png)
```

## Tech Stack

* Apache Cordova
* HTML5
* CSS3
* JavaScript
* Bootstrap 5.3.2
* Bootstrap Icons
* Leaflet.js 1.9.4
* OpenStreetMap

### Cordova Plugins

* cordova-plugin-geolocation
* cordova-plugin-statusbar
* cordova-plugin-inappbrowser

## Project Structure

```text
madriconnect/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── app.js
│   └── unverified-shops.js
├── img/
├── config.xml
├── package.json
└── res/
```

## Getting Started

### Requirements

* Node.js
* Java JDK 11 or 17
* Android Studio
* Android SDK
* Gradle
* Apache Cordova CLI

### Install

Clone the repository:

```bash
git clone https://github.com/Marc10-Ctrl/madriconnect.web.app.git
cd madriconnect.web.app
```

Install the dependencies:

```bash
npm install
npm install -g cordova
```

### Android

If Android has not been added yet:

```bash
cordova platform add android
```

Build the app:

```bash
cordova build android
```

Run the app:

```bash
cordova run android
```

The debug APK can be found at:

```text
platforms/android/app/build/outputs/apk/debug/app-debug.apk
```

For a release build:

```bash
cordova build android --release
```

### Browser

For browser testing:

```bash
cordova platform add browser
cordova run browser
```

You can also open `index.html` directly in a browser.

Some Cordova features, especially GPS, may require an Android device or emulator.

## Map

The map uses Leaflet.js and OpenStreetMap.

Users can:

* View shop locations
* Search locations
* Use their current location
* Recenter the map
* Select a location when adding a shop

An internet connection may be required to load map tiles and other external resources.

## Data

The current version uses localStorage for local data.

There is no remote database or backend server in the current version.

## Roadmap

* [ ] Add a real backend
* [ ] Add Firebase or Supabase
* [ ] Shop ratings and reviews
* [ ] Favorites
* [ ] Improve app icons
* [ ] Release signing
* [ ] Google Play Store release

## Author

**Mark Argie R. Sarraga**

BSIT 3rd Year
Madridejos, Cebu, Philippines

**MadriConnect**

Made with passion for Madridejos.

## License

This project is for educational and development purposes.
