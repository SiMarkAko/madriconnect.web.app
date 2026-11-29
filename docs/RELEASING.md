# Signing and Release Guide

This project is configured for an Android release build of MadriFinder. Read this before uploading to Google Play.

## Application identity

- Application ID: `com.madrifinder.app`
- Name: MadriFinder
- `config.xml` version: `1.0.0`
- `package.json` version: `1.0.0`
- In-app version constant: `www/js/app.js` (`APP_VERSION`)
- Android SDK: `minSdkVersion 23`, `targetSdkVersion 36`, `compileSdkVersion 36`

The application ID is permanent once a Play Store app is created. If you already published this app under a different ID (for example `com.quickconnect.app` or `com.madriconnect.app`), changing it creates a different app — revert the `id` in `config.xml` before building a store update.

## Prerequisites

- Node.js 18+
- JDK 17
- Android SDK Platform 36 installed
- Cordova CLI 12+
- A release keystore you control and back up securely

## Version bump checklist

Update all of these together:

1. `config.xml` - `widget version`
2. `package.json` - `version`
3. `www/js/app.js` - `APP_VERSION`
4. `docs/PRIVACY.md` - "Last updated" date if privacy behavior changed
5. `docs/DATA_SAFETY.md` - answers if data behavior changed

## Production blockers before release

The current sync configuration is a thesis demo and is not Play-ready:

1. `www/js/sync-config.js` points to a plain HTTP demo LAN URL (`http://<laptop-LAN-IP>:5984/...`). Replace it with an HTTPS URL you control.
2. `config.xml` sets `android:usesCleartextTraffic="true"` and `res/xml/network_security_config.xml` allows cleartext to demo IPs. Remove those rules for production.
3. Admin login is client-side only (`www/js/auth-config.js`). Before a public release, move authorization to a server; otherwise any user can extract or forge admin access.
4. `README.md` still documents demo credentials; do not ship a public admin password.

## Create a release keystore

Run once, then store the keystore and passwords outside this repository:

```bash
keytool -genkeypair -v \
  -keystore madrifinder-release.jks \
  -alias madrifinder \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

## Configure signing

Copy `build.json.example` to `build.json` in the project root and replace the placeholders with your keystore path, alias, and passwords.

`build.json` is ignored by Git. Never commit the keystore, `build.json`, or real passwords.

## Build the signed release

```bash
npm install
cordova platform add android
cordova plugin save

npm run build-android-release
# equivalent:
cordova build android --release --buildConfig build.json
```

Common outputs:

```text
platforms/android/app/build/outputs/apk/release/app-release.apk
platforms/android/app/build/outputs/bundle/release/app-release.aab
```

If your Cordova/Gradle setup produces only an APK, upload that APK in Play Console. AAB is preferred when available.

## Verify the artifact

```bash
apksigner verify --verbose --print-certs platforms/android/app/build/outputs/apk/release/app-release.apk
jarsigner -verify -verbose -certs platforms/android/app/build/outputs/apk/release/app-release.apk
zipalign -c -v 4 platforms/android/app/build/outputs/apk/release/app-release.apk
```

Confirm the certificate is your release certificate and that the package name is `com.madrifinder.app`.

## Play Console checklist

1. Create the app with package name `com.madrifinder.app`.
2. Upload the signed APK/AAB.
3. Complete the Data Safety form using `docs/DATA_SAFETY.md`.
4. Publish the privacy policy from `docs/PRIVACY.md` at a public URL and paste that URL into the store listing.
5. Declare target API level 36.
6. Add screenshots and a short description.
7. Complete content rating and target audience questions.
8. Remove all demo cleartext sync configuration before publishing.

## Install a release build manually

```bash
adb install -r platforms/android/app/build/outputs/apk/release/app-release.apk
```

If the device already has a debug build with a different application ID or signing certificate, uninstall it first.
