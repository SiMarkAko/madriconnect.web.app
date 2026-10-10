# MadriConnect sync server (CouchDB-compatible)

The app is offline-first with PouchDB. Admin changes sync to THIS server,
guests pull from it. No server = each phone stays local-only.

> NOTE: the old `npm install -g pouchdb-server` does NOT work on modern
> Node (it hangs). Use the local server in this folder instead — it is
> already set up and tested.

## Run it (2 minutes)

```powershell
cd sync-server
npm install   # only needed once (already done on this machine)
npm start
```

You will see:

```text
[sync-server] running at http://127.0.0.1:5984/
[sync-server] Fauxton UI at http://127.0.0.1:5984/_utils
```

1. Open `http://127.0.0.1:5984/_utils` in Chrome = **Fauxton**
   (a webpage to see/edit the shared database — like phpMyAdmin for shops).
2. Create database `madriconnect_shops`
   (or it is auto-created the first time the app syncs).
3. Find your laptop LAN IP (`ipconfig` → e.g. `192.168.1.10`).
4. In `www/js/sync-config.js` set:
   `remoteUrl: 'http://192.168.1.10:5984/madriconnect_shops'`
5. Rebuild APK, connect both phones to the same WiFi.
6. Admin adds a shop → guests get "Shop list updated from server" toast
   within seconds when online. Offline still works from the local copy.

> Android 9+ blocks plain `http://` by default (cleartext). For a release
> build use HTTPS (Cloudant / hosted CouchDB) or add a
> `networkSecurityConfig` allowing your IP.

## Free cloud alternative (no laptop needed)

- IBM Cloudant Lite (free) → create instance → create DB
  `madriconnect_shops` → copy HTTPS URL + API key into `sync-config.js`.
- Or self-host CouchDB 3.x on any VPS with HTTPS + CORS enabled.

## How it works in the app

- `www/lib/pouchdb/pouchdb.min.js` — local lib (offline-safe, no CDN).
- `www/js/sync-config.js` — only file you edit (remote URL).
- `www/js/db-sync.js` — `PouchSync` module:
  local PouchDB `madriconnect_shops` <-> remote CouchDB,
  `live: true, retry: true` like hollyschinsky/PouchDB-Sample.
- `www/js/app.js` — `saveShops()` mirrors every write to PouchDB;
  remote changes merge into `qc_shops` localStorage + auto re-render.
- Admin = `sync()` (push+pull). Guest = `replicate.from()` (pull-only),
  so guests can't overwrite admin data. See `guestPushDisabled`.

## First admin device seeds the server

Install the APK on the admin phone first, open once online — the 14
preloaded shops upload automatically. Then install on guest phones.
