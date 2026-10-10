'use strict';
// MadriConnect sync server — CouchDB-compatible, works with the app's PouchDB.
// Run:  cd sync-server | npm install | npm start
// Then open Fauxton: http://127.0.0.1:5984/_utils
var express = require('express');
var cors = require('cors');
var PouchDB;
try {
  PouchDB = require('pouchdb');
} catch (_) {
  PouchDB = require('express-pouchdb/node_modules/pouchdb');
}

var app = express();
app.use(cors());
app.use('/', require('express-pouchdb')(PouchDB, {
  mode: 'fullCouchDB',
  overrideMode: { include: ['routes/fauxton'] },
}));

var PORT = process.env.PORT || 5984;
app.listen(PORT, function () {
  console.log('[sync-server] running at http://127.0.0.1:' + PORT + '/');
  console.log('[sync-server] Fauxton UI at http://127.0.0.1:' + PORT + '/_utils');
  console.log('[sync-server] DB for app: http://127.0.0.1:' + PORT + '/madriconnect_shops');
  console.log('[sync-server] For phones on same WiFi, use your LAN IP, e.g. http://192.168.1.10:' + PORT + '/madriconnect_shops');
});
