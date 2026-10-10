// MadriConnect — PouchDB sync configuration.
// ---------------------------------------------------------------------------
// Admin edits on one phone sync to a central CouchDB, then down to all guests.
// Works offline-first: app always reads/writes the LOCAL PouchDB first,
// and replicates to REMOTE_URL whenever internet is available.
//
// HOW TO USE:
//  1. Run a CouchDB-compatible server (see sync-server/README.md):
//       npm install -g pouchdb-server
//       pouchdb-server -p 5984
//     then create DB `madriconnect_shops` (Fauxton UI at http://127.0.0.1:5984/_utils)
//  2. Put your server URL below. For thesis demo on same WiFi use the laptop IP:
//       remoteUrl: 'http://192.168.1.10:5984/madriconnect_shops'
//  3. Rebuild the APK. Guests get admin changes automatically when online,
//     and keep working offline from the local copy.
//
// Set `enabled: false` to run pure-localStorage mode (old behavior).
var SYNC_CONFIG = {
  enabled: true,
  // CHANGE THIS to your CouchDB / pouchdb-server / Cloudant URL:
  remoteUrl: 'http://10.247.152.88:5984/madriconnect_shops',
  // Live retry sync (like hollyschinsky/PouchDB-Sample). Do not turn off.
  live: true,
  retry: true,
  // Guests only pull, admin pushes+pulls. Prevents guests overwriting admin.
  // Admin = full sync(), Guest = replicate.from() only.
  guestPushDisabled: true
};
