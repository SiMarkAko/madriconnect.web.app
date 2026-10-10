'use strict';
/* ============================================================================
   MadriConnect — offline-first PouchDB sync layer.
   Pattern from hollyschinsky/PouchDB-Sample, adapted to this app:
     LOCAL PouchDB ('madriconnect_shops')  <->  REMOTE CouchDB (SYNC_CONFIG)
   UI keeps calling getShops()/saveShops() synchronously (localStorage mirror),
   while this module mirrors every write into PouchDB and applies remote
   changes back into localStorage + re-renders. No existing UI code breaks if
   PouchDB or the server is unreachable — app just stays local-only.
   ============================================================================ */

var PouchSync = (function () {
  var localDb = null;
  var remoteDb = null;
  var handler = null;
  var started = false;
  var status = 'local'; // local | syncing | live | paused | offline | error
  var listeners = [];

  function cfg() {
    try {
      if (typeof SYNC_CONFIG !== 'undefined' && SYNC_CONFIG) return SYNC_CONFIG;
    } catch (_) {}
    return { enabled: false, remoteUrl: '' };
  }

  function emit(s, info) {
    status = s;
    try {
      var el = document.getElementById('syncDot');
      if (el) {
        el.className = 'sync-dot sync-' + s;
        el.title = 'Sync: ' + s;
        var lbl = document.getElementById('syncLabel');
        if (lbl) {
          lbl.textContent =
            s === 'live' ? 'Synced' :
            s === 'syncing' ? 'Syncing…' :
            s === 'paused' ? 'Paused' :
            s === 'offline' ? 'Offline' :
            s === 'error' ? 'Sync error' : 'Local';
        }
      }
    } catch (_) {}
    listeners.forEach(function (fn) { try { fn(s, info); } catch (_) {} });
  }

  function onStatus(fn) { if (typeof fn === 'function') listeners.push(fn); }

  // PouchDB doc _id for a shop. Preloaded numeric ids -> 'shop_1', new ids kept.
  function docIdFor(shop) {
    var id = String(shop.id || '');
    if (!id) return null;
    return id.indexOf('shop_') === 0 ? id : 'shop_' + id;
  }
  function shopIdFromDoc(_id) {
    if (!_id) return '';
    return _id.indexOf('shop_') === 0 ? _id.slice(5) : _id;
  }

  function stripForDoc(shop) {
    // Never replicate huge base64 photos — same rule as saveShops().
    // Keep http(s) URLs and small local paths, drop large data: URLs.
    var copy = {};
    try {
      copy = JSON.parse(JSON.stringify(shop));
    } catch (_) { copy = Object.assign({}, shop); }
    if (copy.image && copy.image.indexOf('data:') === 0 && copy.image.length > 200000) {
      copy.image = '';
      copy._imageStripped = true;
    }
    return copy;
  }

  function readLocalMirror() {
    try { return JSON.parse(localStorage.getItem('qc_shops')) || []; }
    catch (_) { return []; }
  }
  function writeLocalMirror(shops) {
    try {
      // Use the app's own safe writer when available (handles quota).
      if (typeof safeSetItem === 'function') return safeSetItem('qc_shops', JSON.stringify(shops));
      localStorage.setItem('qc_shops', JSON.stringify(shops));
      return true;
    } catch (_) { return false; }
  }

  function refreshUI() {
    try { if (typeof renderBarangayChips === 'function') renderBarangayChips(); } catch (_) {}
    try { if (typeof renderShopList === 'function') renderShopList(); } catch (_) {}
    try { if (typeof refreshMapMarkers === 'function' && STATE && STATE.mapInitialized) refreshMapMarkers(); } catch (_) {}
  }

  // Seed local PouchDB from the localStorage mirror on first run.
  function seedFromMirror() {
    var shops = readLocalMirror();
    if (!shops.length || !localDb) return Promise.resolve();
    return localDb.allDocs({ limit: 1 }).then(function (res) {
      if (res.rows.length > 0) return; // already seeded
      var docs = shops.map(function (s) {
        var d = stripForDoc(s);
        d._id = docIdFor(s);
        d.type = 'shop';
        d.updatedAt = d.updatedAt || Date.now();
        return d;
      }).filter(function (d) { return !!d._id; });
      if (!docs.length) return;
      return localDb.bulkDocs(docs).catch(function (e) {
        console.warn('[Sync] seed failed:', e);
      });
    }).catch(function (e) { console.warn('[Sync] seed check failed:', e); });
  }

  // Apply a set of PouchDB docs -> localStorage mirror + UI.
  function applyRemoteDocs() {
    if (!localDb) return Promise.resolve();
    return localDb.allDocs({ include_docs: true }).then(function (res) {
      var shops = [];
      res.rows.forEach(function (r) {
        var d = r.doc;
        if (!d || d._id.indexOf('_design') === 0) return;
        if (d._deleted) return;
        if (d.type && d.type !== 'shop') return;
        var s = Object.assign({}, d);
        delete s._id; delete s._rev;
        s.id = shopIdFromDoc(r.id);
        delete s._imageStripped;
        shops.push(s);
      });
      // Merge: remote is source of truth for docs it has; keep any local-only
      // shops not yet pushed (e.g. just created offline) to avoid data loss.
      var remoteIds = {};
      shops.forEach(function (s) { remoteIds[String(s.id)] = true; });
      var localOnly = readLocalMirror().filter(function (s) { return !remoteIds[String(s.id)]; });
      var merged = shops.concat(localOnly);
      // Keep stable order: preloaded numeric ids first, then newest last.
      merged.sort(function (a, b) {
        var an = parseInt(a.id, 10), bn = parseInt(b.id, 10);
        var aNum = !isNaN(an) && String(an) === String(a.id).split('_')[0];
        var bNum = !isNaN(bn) && String(bn) === String(b.id).split('_')[0];
        if (aNum && bNum) return an - bn;
        if (aNum) return -1;
        if (bNum) return 1;
        return String(a.id).localeCompare(String(b.id));
      });
      writeLocalMirror(merged);
      // Debounced re-render so a bulk replication doesn't redraw 20x.
      if (!applyRemoteDocs._t) {
        applyRemoteDocs._t = setTimeout(function () {
          applyRemoteDocs._t = null;
          refreshUI();
        }, 400);
      }
    }).catch(function (e) { console.warn('[Sync] apply failed:', e); });
  }

  function startReplication() {
    var c = cfg();
    if (!localDb || !c.remoteUrl) return;
    stopReplication();
    var isAdmin = false;
    try { isAdmin = !!(typeof STATE !== 'undefined' && STATE.isAdmin); } catch (_) {}
    var guestReadOnly = !!(c.guestPushDisabled) && !isAdmin;
    var opts = { live: c.live !== false, retry: c.retry !== false };

    try { remoteDb = new PouchDB(c.remoteUrl); }
    catch (e) { console.warn('[Sync] bad remote URL:', e); emit('error'); return; }

    emit('syncing');
    console.log('[Sync] starting as ' + (guestReadOnly ? 'GUEST(pull-only)' : 'ADMIN(push+pull)') + ' -> ' + c.remoteUrl);

    if (guestReadOnly) {
      handler = localDb.replicate.from(remoteDb, opts);
    } else {
      handler = localDb.sync(remoteDb, opts);
    }
    handler
      .on('change', function (change) {
        console.log('[Sync] change:', JSON.stringify(change).slice(0, 300));
        emit('syncing', change);
        applyRemoteDocs().then(function () { emit('live'); });
        try { if (typeof showToast === 'function' && change && change.direction === 'pull') {
          // Only toast on visible pull updates, throttled.
          var now = Date.now();
          if (!startReplication._lastToast || now - startReplication._lastToast > 8000) {
            startReplication._lastToast = now;
            showToast('Shop list updated from server ✓', 'success');
          }
        } } catch (_) {}
      })
      .on('paused', function () { emit(navigator.onLine === false ? 'offline' : 'paused'); })
      .on('active', function () { emit('syncing'); })
      .on('denied', function (e) { console.warn('[Sync] denied:', e); emit('error', e); })
      .on('error', function (e) {
        console.warn('[Sync] error:', e);
        emit(navigator.onLine === false ? 'offline' : 'error', e);
      });
  }

  function stopReplication() {
    try { if (handler && handler.cancel) handler.cancel(); } catch (_) {}
    handler = null;
  }

  // Push the whole localStorage mirror into PouchDB (called after every save).
  function pushMirror() {
    if (!localDb) return Promise.resolve();
    var shops = readLocalMirror();
    return localDb.allDocs().then(function (res) {
      var revOf = {};
      res.rows.forEach(function (r) { revOf[r.id] = r.value.rev; });
      var ops = [];
      shops.forEach(function (s) {
        var id = docIdFor(s);
        if (!id) return;
        var d = stripForDoc(s);
        d._id = id;
        d.type = 'shop';
        d.updatedAt = Date.now();
        if (revOf[id]) d._rev = revOf[id];
        ops.push(localDb.put(d).catch(function (e) {
          // 409 = someone else updated first — fetch + retry once.
          if (e && e.status === 409) {
            return localDb.get(id).then(function (cur) {
              d._rev = cur._rev;
              return localDb.put(d);
            });
          }
          console.warn('[Sync] put failed for', id, e);
        }));
      });
      // Handle deletes: docs in PouchDB but missing from mirror -> remove.
      var mirrorIds = {};
      shops.forEach(function (s) { var id = docIdFor(s); if (id) mirrorIds[id] = true; });
      res.rows.forEach(function (r) {
        if (r.id.indexOf('shop_') !== 0) return;
        if (!mirrorIds[r.id]) {
          ops.push(
            localDb.get(r.id).then(function (doc) { return localDb.remove(doc); })
              .catch(function () {})
          );
        }
      });
      return Promise.all(ops);
    }).catch(function (e) { console.warn('[Sync] pushMirror failed:', e); });
  }

  function init() {
    if (started) return Promise.resolve();
    started = true;
    var c = cfg();
    if (c.enabled === false) { console.log('[Sync] disabled in sync-config.js'); emit('local'); return Promise.resolve(); }
    if (typeof PouchDB === 'undefined') {
      console.warn('[Sync] PouchDB lib not loaded — running local-only.');
      emit('local');
      return Promise.resolve();
    }
    try {
      localDb = new PouchDB('madriconnect_shops');
    } catch (e) {
      console.warn('[Sync] local DB failed:', e);
      emit('local');
      return Promise.resolve();
    }
    emit('syncing');
    return seedFromMirror()
      .then(function () { return applyRemoteDocs(); })
      .then(function () {
        if (c.remoteUrl) startReplication();
        else emit('local');
        // Re-evaluate role on login/logout (guest pull-only vs admin sync).
        document.addEventListener('online', function () { if (c.remoteUrl) startReplication(); refreshUI(); });
        document.addEventListener('offline', function () { emit('offline'); });
      })
      .catch(function (e) { console.warn('[Sync] init failed:', e); emit('local'); });
  }

  // Call after login/logout so replication mode switches correctly.
  function refreshRole() {
    var c = cfg();
    if (!started || !localDb || !c.remoteUrl) return;
    startReplication();
  }

  return {
    init: init,
    pushMirror: pushMirror,
    applyRemoteDocs: applyRemoteDocs,
    refreshRole: refreshRole,
    startReplication: startReplication,
    onStatus: onStatus,
    getStatus: function () { return status; },
  };
})();
