'use strict';

const STATE = {
  isAdmin: false,
  isGuest: false,
  userRole: null, // 'admin' | 'guest'
  userEmail: null,
  currentShopId: null,
  currentTab: 'home',
  filterMunicipality: 'all', // legacy, kept for migration
  filterBarangay: 'all',
  filterCategory: 'all',
  searchQuery: '',
  map: null,
  mapInitialized: false,
  userLat: null,
  userLng: null,
  userAcc: null, // accuracy (meters) of the latest fix; null = unknown
  userMarker: null,
  mapSearchQuery: '',
};

// No plaintext credentials in this file. Admin hash lives in js/auth-config.js (ADMIN_HASH).
// Login hashes the input with SHA-256 and compares hashes only.

// Global hang protection: never let an uncaught error freeze the app
window.addEventListener('error', e => console.error('[GlobalError]', e.message, e.error));
window.addEventListener('unhandledrejection', e => { console.error('[UnhandledRejection]', e.reason); e.preventDefault(); });

// Pure-JS SHA-256 (sync, no WebCrypto needed — works on file:// WebView, ASCII input)
function sha256HexSync(ascii) {
  function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
  var mathPow = Math.pow;
  var maxWord = mathPow(2, 32);
  var i, j;
  var result = '';
  var words = [];
  var asciiBitLength = ascii.length * 8;
  var hash = [];
  var k = [];
  var primeCounter = 0;
  var isComposite = {};
  for (var candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) { isComposite[i] = candidate; }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  ascii += '\x80';
  while (ascii.length % 64 - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (j = 0; j < words.length;) {
    var w = words.slice(j, j += 16);
    var oldHash = hash.slice(0, 8);
    hash = hash.slice(0, 8);
    for (i = 0; i < 64; i++) {
      var w15 = w[i - 15], w2 = w[i - 2];
      var a = hash[0], e = hash[4];
      var temp1 = hash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & hash[5]) ^ ((~e) & hash[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
      var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (i = 0; i < 8; i++) { hash[i] = (hash[i] + oldHash[i]) | 0; }
  }
  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      var b = (hash[i] >> (j * 8)) & 255;
      result += ((b < 16) ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

// ===== Admin auth (hash compare, no plaintext passwords anywhere) =====
function initUsers() {
  // Legacy plaintext store (qc_users) removed — wipe it so no password remains on device.
  try { localStorage.removeItem('qc_users'); } catch (e) {}
}
function getUsers() { return []; }
// Hash check — returns admin role only on exact hash match
function backendAuth(email, pass) {
  try {
    const norm = String(email || '').trim().toLowerCase();
    const expected = (typeof ADMIN_HASH === 'string' ? ADMIN_HASH : '').toLowerCase();
    if (!norm || !expected) return null;
    const hash = sha256HexSync(norm + ':' + String(pass));
    if (hash && hash === expected) {
      const name = (typeof ADMIN_NAME === 'string' && ADMIN_NAME) ? ADMIN_NAME : 'Admin';
      return { role: 'admin', name: name, email: norm };
    }
  } catch (e) {}
  return null;
}

// Bootstrap-safe helpers - if CDN failed (offline), fall back to no-modal behavior
function safeModalShow(el) {
  try {
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
      let m = bootstrap.Modal.getInstance(el);
      if (!m) m = new bootstrap.Modal(el);
      m.show();
      return m;
    }
  } catch(err) { console.warn('Modal show failed:', err); }
  // Fallback: just make element visible
  if (el) { el.style.display = 'block'; el.classList.add('show'); }
  return null;
}
function safeModalHide(el) {
  try {
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
      const m = bootstrap.Modal.getInstance(el);
      if (m) { m.hide(); return; }
    }
  } catch(err) { console.warn('Modal hide failed:', err); }
  if (el) { el.style.display = 'none'; el.classList.remove('show'); }
}

// (Admin auth is hash-based above — no plaintext user store.)

const BARANGAYS = ["Bunakan","Kangwayan","Kaongkod","Kodia","Maalat","Malbago","Mancilang","Pili","Poblacion","San Agustin","Tabagak","Talangnan","Tarong","Tugas"];

function normalizeBarangay(v) {
  if (!v) return '';
  const t = String(v).trim();
  const found = BARANGAYS.find(b => b.toLowerCase() === t.toLowerCase());
  return found || t;
}

function inferBarangayFromAddress(address) {
  if (!address) return '';
  const lower = String(address).toLowerCase();
  for (const b of BARANGAYS) {
    if (lower.includes(b.toLowerCase())) return b;
  }
  // Sitio Kulo -> Mancilang area fallback, generic Madridejos -> Poblacion
  if (lower.includes('sitio kulo')) return 'Mancilang';
  if (lower.includes('poblacion')) return 'Poblacion';
  if (lower.includes('mancilang')) return 'Mancilang';
  if (lower.includes('san agustin')) return 'San Agustin';
  return 'Poblacion';
}

function getShopBarangay(shop) {
  if (shop.barangay && BARANGAYS.includes(normalizeBarangay(shop.barangay))) return normalizeBarangay(shop.barangay);
  if (shop.barangay) return normalizeBarangay(shop.barangay);
  return inferBarangayFromAddress(shop.address) || 'Poblacion';
}

// ============================================================================
// Device-local extras: opening hours, ratings & reviews, reports, sharing.
// Reviews and reports are stored in localStorage on this device only — they
// are NOT synced to CouchDB yet. A real backend is required for shared,
// tamper-resistant reviews (see README roadmap).
// ============================================================================
const QC_KEYS = {
  reviews: 'qc_reviews',
  reports: 'qc_reports',
  device: 'qc_device_id',
};

function getDeviceId() {
  try {
    let id = localStorage.getItem(QC_KEYS.device);
    if (!id) {
      id = 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(QC_KEYS.device, id);
    }
    return id;
  } catch (_) { return 'dev_unknown'; }
}

function readJsonArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch (_) { return []; }
}

function writeJsonArray(key, arr) {
  try { return safeSetItem(key, JSON.stringify(arr)); }
  catch (_) { return false; }
}

// ---------- Opening hours ----------
function parseHHMM(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

function isShopOpenNow(shop) {
  const open = parseHHMM(shop && shop.openTime);
  const close = parseHHMM(shop && shop.closeTime);
  if (open === null || close === null) return null;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  if (open === close) return true;
  if (open < close) return cur >= open && cur < close;
  return cur >= open || cur < close; // overnight (e.g. 20:00–02:00)
}

function shopStatus(shop) {
  const open = isShopOpenNow(shop);
  if (open === null) {
    if (!shop || !shop.status) return null;
    return { text: shop.status, cls: shop.status === 'Open' ? 'open' : 'closed' };
  }
  return { text: open ? 'Open now' : 'Closed now', cls: open ? 'open' : 'closed' };
}

function formatHHMM(value) {
  const mins = parseHHMM(value);
  if (mins === null) return '';
  const h24 = Math.floor(mins / 60), m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return h12 + ':' + String(m).padStart(2, '0') + ' ' + ampm;
}

function formatShopHours(shop) {
  const open = formatHHMM(shop && shop.openTime);
  const close = formatHHMM(shop && shop.closeTime);
  if (!open || !close) return '';
  return open + ' – ' + close;
}

// ---------- Ratings & reviews ----------
function getReviews(shopId) {
  const all = readJsonArray(QC_KEYS.reviews);
  return shopId ? all.filter(r => String(r.shopId) === String(shopId)) : all;
}

function getMyReview(shopId) {
  const did = getDeviceId();
  return getReviews(shopId).find(r => r.deviceId === did) || null;
}

function getRatingSummary(shopId) {
  const list = getReviews(shopId);
  if (!list.length) return { avg: 0, count: 0 };
  const sum = list.reduce((total, r) => total + (Number(r.rating) || 0), 0);
  return { avg: Math.round((sum / list.length) * 10) / 10, count: list.length };
}

function starIcons(rating, max) {
  max = max || 5;
  let html = '';
  for (let i = 1; i <= max; i++) {
    if (rating >= i) html += '<i class="bi bi-star-fill" aria-hidden="true"></i>';
    else if (rating >= i - 0.5) html += '<i class="bi bi-star-half" aria-hidden="true"></i>';
    else html += '<i class="bi bi-star" aria-hidden="true"></i>';
  }
  return html;
}

function formatReviewDate(ts) {
  try {
    return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch (_) { return ''; }
}

function saveReview(shopId, rating, name, text) {
  const all = readJsonArray(QC_KEYS.reviews);
  const did = getDeviceId();
  const idx = all.findIndex(r => String(r.shopId) === String(shopId) && r.deviceId === did);
  const entry = {
    id: idx !== -1 ? all[idx].id : 'rev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    shopId: String(shopId),
    deviceId: did,
    name: String(name || '').trim().slice(0, 40) || 'Guest',
    rating: Math.max(1, Math.min(5, Math.round(Number(rating) || 0))),
    text: String(text || '').trim().slice(0, 500),
    ts: Date.now(),
  };
  if (idx !== -1) all[idx] = entry; else all.push(entry);
  return writeJsonArray(QC_KEYS.reviews, all);
}

function deleteReview(id) {
  const all = readJsonArray(QC_KEYS.reviews).filter(r => r.id !== id);
  writeJsonArray(QC_KEYS.reviews, all);
  if (STATE.currentShopId) refreshReviewsCard(STATE.currentShopId);
  renderShopList();
  showToast('Review removed.', 'success');
}

function setReviewRating(n) {
  STATE.reviewRating = Math.max(1, Math.min(5, Number(n) || 0));
  document.querySelectorAll('#starInput button').forEach(btn => {
    const value = Number(btn.getAttribute('data-star'));
    btn.classList.toggle('active', value <= STATE.reviewRating);
    btn.setAttribute('aria-pressed', String(value <= STATE.reviewRating));
  });
}

function submitReview(event) {
  if (event) event.preventDefault();
  const shopId = STATE.currentShopId;
  if (!shopId) return;
  const rating = Number(STATE.reviewRating) || 0;
  if (!rating) { showToast('Please choose a star rating.', 'danger'); return; }
  const nameEl = document.getElementById('reviewName');
  const textEl = document.getElementById('reviewText');
  const ok = saveReview(shopId, rating, nameEl ? nameEl.value : '', textEl ? textEl.value : '');
  if (!ok) { showToast('Could not save review.', 'danger'); return; }
  refreshReviewsCard(shopId);
  renderShopList();
  showToast('Thanks for your review!', 'success');
}

function refreshReviewsCard(shopId) {
  const card = document.getElementById('reviewsCard');
  if (!card) return;
  const shop = getShops().find(s => String(s.id) === String(shopId));
  if (!shop) return;
  STATE.reviewRating = 0;
  card.innerHTML = renderReviewsInner(shop);
}

function renderReviewsInner(shop) {
  const list = getReviews(shop.id).slice().sort((a, b) => b.ts - a.ts);
  const summary = getRatingSummary(shop.id);
  const mine = getMyReview(shop.id);
  const did = getDeviceId();
  STATE.reviewRating = mine ? mine.rating : 0;

  const items = list.map(r => {
    const canDelete = STATE.isAdmin || r.deviceId === did;
    return `
      <div class="review-item">
        <div class="review-head">
          <span class="review-author">${escapeHtml(r.name || 'Guest')}</span>
          <span class="review-date">${escapeHtml(formatReviewDate(r.ts))}</span>
        </div>
        <div class="rating-stars">${starIcons(Number(r.rating) || 0)}</div>
        ${r.text ? `<div class="review-text">${escapeHtml(r.text)}</div>` : ''}
        ${canDelete ? `<button class="review-delete" data-action="delete-review" data-id="${escapeHtml(r.id)}" aria-label="Delete review"><i class="bi bi-trash-fill" aria-hidden="true"></i></button>` : ''}
      </div>`;
  }).join('');

  const myRating = mine ? mine.rating : 0;
  let starButtons = '';
  for (let i = 1; i <= 5; i++) {
    starButtons += `<button type="button" class="${myRating >= i ? 'active' : ''}" data-star="${i}" onclick="setReviewRating(${i})" aria-label="${i} star${i > 1 ? 's' : ''}" aria-pressed="${myRating >= i}"><i class="bi bi-star-fill" aria-hidden="true"></i></button>`;
  }

  return `
    <div class="detail-info-label"><i class="bi bi-star-fill" aria-hidden="true"></i> Ratings &amp; Reviews (${summary.count})</div>
    <div class="rating-summary">
      <div class="rating-score">${summary.count ? summary.avg.toFixed(1) : '—'}</div>
      <div>
        <div class="rating-stars">${starIcons(summary.avg)}</div>
        <div class="rating-count">${summary.count ? summary.count + ' review' + (summary.count > 1 ? 's' : '') : 'No reviews yet'}</div>
      </div>
    </div>
    ${list.length ? `<div class="review-list">${items}</div>` : '<div class="review-empty">Be the first to review this shop.</div>'}
    <form class="review-form" onsubmit="submitReview(event)">
      <div class="form-label" style="font-size:12px;font-weight:700;color:var(--text-muted);">${mine ? 'Update your review' : 'Write a review'}</div>
      <div class="star-input" id="starInput" role="group" aria-label="Your rating">${starButtons}</div>
      <input type="text" class="form-control mb-2" id="reviewName" maxlength="40" placeholder="Your name (optional)" value="${mine ? escapeHtml(mine.name || '') : ''}" aria-label="Your name" />
      <textarea class="form-control mb-2" id="reviewText" rows="2" maxlength="500" placeholder="Share your experience..." aria-label="Your review">${mine ? escapeHtml(mine.text || '') : ''}</textarea>
      <button type="submit" class="btn btn-save w-100"><i class="bi bi-send-fill me-1" aria-hidden="true"></i>${mine ? 'Update review' : 'Post review'}</button>
    </form>`;
}

// ---------- Reports (wrong info) ----------
function getReports() { return readJsonArray(QC_KEYS.reports); }

function openReportModal() {
  const shop = getShops().find(s => String(s.id) === String(STATE.currentShopId));
  if (!shop) return;
  const nameEl = document.getElementById('reportShopName');
  if (nameEl) nameEl.textContent = shop.name;
  const reasonEl = document.getElementById('reportReason');
  const notesEl = document.getElementById('reportNotes');
  if (reasonEl) reasonEl.value = '';
  if (notesEl) notesEl.value = '';
  safeModalShow(document.getElementById('reportModal'));
}

function submitReport() {
  const shopId = STATE.currentShopId;
  const shop = getShops().find(s => String(s.id) === String(shopId));
  if (!shop) return;
  const reasonEl = document.getElementById('reportReason');
  const notesEl = document.getElementById('reportNotes');
  const reason = reasonEl ? reasonEl.value : '';
  const notes = notesEl ? notesEl.value.trim().slice(0, 500) : '';
  if (!reason) { showToast('Please choose what is wrong.', 'danger'); return; }

  const all = getReports();
  const did = getDeviceId();
  const idx = all.findIndex(r => String(r.shopId) === String(shopId) && r.deviceId === did && r.status !== 'resolved');
  const entry = {
    id: idx !== -1 ? all[idx].id : 'rep_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    shopId: String(shopId),
    shopName: shop.name,
    reason: reason,
    notes: notes,
    deviceId: did,
    status: 'open',
    ts: Date.now(),
  };
  if (idx !== -1) all[idx] = entry; else all.push(entry);
  writeJsonArray(QC_KEYS.reports, all);
  safeModalHide(document.getElementById('reportModal'));
  updateReportsBadge();
  showToast('Report sent. Thank you!', 'success');
}

function updateReportsBadge() {
  const btn = document.getElementById('reportsBtn');
  const badge = document.getElementById('reportsBadge');
  if (!btn || !badge) return;
  if (!STATE.isAdmin) { btn.classList.add('d-none'); return; }
  const count = getReports().filter(r => r.status !== 'resolved').length;
  btn.classList.remove('d-none');
  badge.textContent = count > 99 ? '99+' : String(count);
  badge.classList.toggle('d-none', count === 0);
  btn.setAttribute('aria-label', count ? 'View shop reports (' + count + ' new)' : 'View shop reports');
}

function openReportsModal() {
  if (!STATE.isAdmin) return;
  renderReportsList();
  safeModalShow(document.getElementById('reportsModal'));
}

function renderReportsList() {
  const listEl = document.getElementById('reportsList');
  if (!listEl) return;
  const reports = getReports().slice().sort((a, b) => b.ts - a.ts);
  if (!reports.length) {
    listEl.innerHTML = '<div class="report-empty"><i class="bi bi-check2-circle me-1" aria-hidden="true"></i>No reports. Everything looks good.</div>';
    return;
  }
  listEl.innerHTML = reports.map(r => `
    <div class="report-item">
      <div class="report-item-head">
        <span class="report-item-shop">${escapeHtml(r.shopName || 'Unknown shop')}</span>
        <span class="report-item-time">${escapeHtml(formatReviewDate(r.ts))}</span>
      </div>
      <div class="report-item-reason">${escapeHtml(r.reason || 'Report')}</div>
      ${r.notes ? `<div class="report-item-notes">${escapeHtml(r.notes)}</div>` : ''}
      <div class="report-item-actions">
        <button class="report-resolve" data-action="view-report" data-id="${escapeHtml(String(r.shopId || ''))}"><i class="bi bi-eye-fill me-1" aria-hidden="true"></i>View shop</button>
        <button class="report-resolve" data-action="resolve-report" data-id="${escapeHtml(String(r.id))}"><i class="bi bi-check-lg me-1" aria-hidden="true"></i>Mark resolved</button>
      </div>
    </div>`).join('');
}

function viewReportedShop(shopId) {
  safeModalHide(document.getElementById('reportsModal'));
  openDetail(shopId);
}

function resolveReport(id) {
  const all = getReports().filter(r => String(r.id) !== String(id));
  writeJsonArray(QC_KEYS.reports, all);
  renderReportsList();
  updateReportsBadge();
  showToast('Report marked resolved.', 'success');
}

// ---------- Share ----------
function shareShop() {
  const shop = getShops().find(s => String(s.id) === String(STATE.currentShopId));
  if (!shop) return;
  const coords = getDisplayCoords(shop);
  let text = shop.name + '\n' + shop.category + ' · Brgy. ' + getShopBarangay(shop);
  if (shop.address) text += '\n' + shop.address;
  if (shop.phone) text += '\n' + shop.phone;
  if (coords) text += '\nhttps://www.google.com/maps/search/?api=1&query=' + coords.lat + ',' + coords.lng;
  text += '\n\nShared from MadriFinder';

  if (navigator.share) {
    navigator.share({ title: shop.name, text: text }).catch(() => {});
    return;
  }
  copyToClipboard(text);
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast('Shop details copied.', 'success'),
      () => fallbackCopy(text)
    );
    return;
  }
  fallbackCopy(text);
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    showToast(ok ? 'Shop details copied.' : 'Could not copy.', ok ? 'success' : 'danger');
  } catch (_) { showToast('Could not share.', 'danger'); }
}

// ---------- Pull to refresh ----------
function refreshHome() {
  // Same real sync check as the top-bar button, without the full-screen spinner.
  try { refreshBusinessListings({ spinner: false }); } catch (_) {}
}

function initPullToRefresh() {
  const pane = document.getElementById('tab-home');
  const pill = document.getElementById('ptrPill');
  const textEl = document.getElementById('ptrText');
  const iconEl = document.getElementById('ptrIcon');
  if (!pane || !pill || pane._ptrReady) return;
  pane._ptrReady = true;
  const THRESHOLD = 64;
  let startY = 0, dist = 0, tracking = false, busy = false;

  function setPill(d) {
    pill.style.transform = 'translateY(' + (d - 52) + 'px)';
    pill.style.opacity = String(Math.max(0, Math.min(1, d / THRESHOLD)));
  }
  function resetPill() {
    pill.style.transform = '';
    pill.style.opacity = '';
    pill.classList.remove('loading');
    if (iconEl) iconEl.className = 'bi bi-arrow-clockwise';
    if (textEl) textEl.textContent = 'Pull to refresh';
  }

  pane.addEventListener('touchstart', function (e) {
    if (busy || pane.scrollTop > 0 || !e.touches || !e.touches.length) { tracking = false; return; }
    tracking = true;
    startY = e.touches[0].clientY;
    dist = 0;
  }, { passive: true });

  pane.addEventListener('touchmove', function (e) {
    if (!tracking || busy) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0) { dist = 0; resetPill(); return; }
    dist = Math.min(dy * 0.5, 96);
    if (dist > 6 && e.cancelable) e.preventDefault();
    setPill(dist);
    if (textEl) textEl.textContent = dist >= THRESHOLD ? 'Release to refresh' : 'Pull to refresh';
  }, { passive: false });

  pane.addEventListener('touchend', function () {
    if (!tracking) return;
    tracking = false;
    if (busy) return;
    if (dist >= THRESHOLD) {
      busy = true;
      pill.classList.add('loading');
      if (iconEl) iconEl.className = 'bi bi-arrow-repeat';
      if (textEl) textEl.textContent = 'Refreshing…';
      setPill(THRESHOLD);
      setTimeout(function () {
        try { refreshHome(); } catch (_) {}
        busy = false;
        resetPill();
      }, 450);
    } else {
      resetPill();
    }
    dist = 0;
  });
}

// Delegated click handling for dynamically rendered review/report buttons.
function initDelegatedActions() {
  const detail = document.getElementById('detailContent');
  if (detail && !detail._delegated) {
    detail._delegated = true;
    detail.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const id = btn.getAttribute('data-id') || '';
      if (action === 'delete-review') deleteReview(id);
      else if (action === 'share-shop') shareShop();
      else if (action === 'report-shop') openReportModal();
    });
  }
  const reports = document.getElementById('reportsList');
  if (reports && !reports._delegated) {
    reports._delegated = true;
    reports.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const id = btn.getAttribute('data-id') || '';
      if (action === 'view-report') viewReportedShop(id);
      else if (action === 'resolve-report') resolveReport(id);
    });
  }
}

const PRELOADED_SHOPS = [
  {"id":"1","name":"Soll Tech Cellphone and Accessories Shop","category":"Mobile Repair","municipality":"Madridejos","barangay":"Poblacion","address":"J.D. Villacarlos St., Poblacion, Madridejos, Cebu","plusCode":"7PWJ+8G","lat":"11.295789","lng":"123.731388","latlngSource":"listing","status":"Open","description":"Mobile phone repair, screen replacement, battery and accessories.","image":"img/shops/Soll Tech Cellphone and Accessories Shop.jpg","price":"₱150–₱800","phone":"09481764999","isPreloaded":true},
  {"id":"2","name":"MOBILECARE","category":"Mobile Repair","municipality":"Madridejos","barangay":"Poblacion","address":"T. Alonzo St., Poblacion, Madridejos, Cebu","lat":"11.293291","lng":"123.731363","latlngSource":"listing","status":"Open","description":"Cellphone repair, unlocking, charging port and water damage services.","image":"img/shops/MOBILECARE.jpg","price":"₱200–₱900","phone":"09054407252","isPreloaded":true},
  {"id":"3","name":"Cloyd Computer Services","category":"Laptop Repair","municipality":"Madridejos","barangay":"Poblacion","address":"J.D. Villacarlos St., Poblacion, Madridejos, Cebu","plusCode":"7PWJ+8X","lat":"11.296051","lng":"123.732490","latlngSource":"manual","status":"Open","description":"Laptop and desktop repair, hardware upgrade, OS installation.","image":"img/shops/Cloyd Computer Services.jpg","price":"₱300–₱1500","phone":"09759708490","isPreloaded":true},
  {"id":"4","name":"gendacs computer shop","category":"Laptop Repair","municipality":"Madridejos","barangay":"Poblacion","address":"Poblacion, Madridejos, Cebu","plusCode":"7PWM+QFV","lat":"11.296951","lng":"123.733731","latlngSource":"listing","status":"Open","description":"Computer sales, laptop repair and Pisonet setup.","image":"img/shops/gendacs computer shop.jpg","price":"₱250–₱1200","phone":"09123456789","isPreloaded":true},
  {"id":"5","name":"JRBA DIGITAL PRINT & SERVICES","category":"Printing Services","municipality":"Madridejos","barangay":"Poblacion","address":"T. Alonzo St., Brgy. Poblacion, Madridejos, Cebu","plusCode":"7PWJ+89","lat":"11.295789","lng":"123.731013","latlngSource":"listing","status":"Open","description":"Digital printing, tarpaulin, photocopy and document services.","image":"img/shops/JRBA DIGITAL PRINT & SERVICES.jpg","price":"₱5–₱500","phone":"0324397399","isPreloaded":true},
  {"id":"6","name":"Combat Design and Printing Services","category":"Printing Services","municipality":"Madridejos","barangay":"Tarong","address":"Sitio Kulo, Tarong, Madridejos, Cebu","plusCode":"7PMW+3R","lat":"11.282664","lng":"123.747138","latlngSource":"listing","status":"Open","description":"Tarpaulin, signage, t-shirt printing and layout design.","image":"img/shops/Combat Design and Printing Services.jpg","price":"₱20–₱800","phone":"09187654321","isPreloaded":true},
  {"id":"7","name":"Pasil Printing Services","category":"Printing Services","municipality":"Madridejos","barangay":"Mancilang","address":"Subdivision Mancilang, Mancilang, Madridejos, Cebu","plusCode":"7PRR+Q57","lat":"11.291876","lng":"123.740594","latlngSource":"listing","status":"Open","description":"Printing, photocopy, lamination and school supplies.","image":"img/shops/Pasil Printing Services.jpg","price":"₱5–₱300","phone":"09107307401","isPreloaded":true},
  {"id":"11","name":"JFITS PISONET AND PRINTING CAFE","category":"Printing Services","municipality":"Madridejos","barangay":"San Agustin","address":"San Agustin, Madridejos, Cebu","plusCode":"7P4X+6VG","lat":"11.255920","lng":"123.750591","latlngSource":"manual","status":"Open","description":"Pisonet, printing, photocopy and computer services.","image":"img/shops/JFITS PISONET AND PRINTING CAFE.jpg","price":"₱10–₱400","phone":"09234567890","isPreloaded":true},
  {"id":"13","name":"Xhanxie Cellshoppe & Accessories","category":"Mobile Repair","municipality":"Madridejos","barangay":"Poblacion","address":"385 J.D. Villacarlos St., Poblacion, Madridejos, Cebu","plusCode":"7PWJ+8F","lat":"11.295789","lng":"123.731263","latlngSource":"listing","status":"Open","description":"Cellphone accessories, tempered glass, cases, chargers and basic phone repair.","image":"img/shops/Oppo.jpg","price":"₱50–₱600","phone":"09181234567","isPreloaded":true},
  {"id":"26","name":"MANDING MOBILE STORE","category":"Mobile Repair","municipality":"Madridejos","barangay":"Maalat","address":"Purok Gemilina, Maalat, Madridejos, Cebu","plusCode":"7PCC+FM8","lat":"11.271151","lng":"123.7217","latlngSource":"listing","status":"Open","description":"","image":"img/shops/7PCC+FM8.png","price":"","phone":"","isPreloaded":true},
  {"id":"27","name":"Maalat, Madridejos, Cebu","category":"Mobile Repair","municipality":"Madridejos","barangay":"Maalat","address":"Maalat, Madridejos, Cebu","plusCode":"7PGG+H4J","lat":"11.276466","lng":"123.725252","latlngSource":"listing","status":"Open","description":"Mobile home supply store","image":"img/shops/7PCC+FM8.png","price":"","phone":"","isPreloaded":true},
  {"id":"30","name":"D Pcs Hardware","category":"Laptop Repair","municipality":"Madridejos","barangay":"Poblacion","address":"Mangubat St., Poblacion, Madridejos, Cebu","plusCode":"7PWJ+W2","lat":"","lng":"","latlngSource":"","status":"Open","description":"","image":"img/shops/D Pcs Hardware.jpg","price":"","phone":"09171094003","isPreloaded":true},
  {"id":"31","name":"Kc Internet & Printing Hub","category":"Printing Services","municipality":"Madridejos","barangay":"Poblacion","address":"Poblacion, Madridejos, Cebu","plusCode":"7PWH+5R","lat":"11.295414","lng":"123.729638","latlngSource":"listing","status":"Open","description":"","image":"img/shops/Kc Internet & Printing Hub.jpg","price":"","phone":"","isPreloaded":true},
  {"id":"32","name":"CINELAWIS VIDEO PRODUCTION AND PRINT HAUZ","category":"Printing Services","municipality":"Madridejos","barangay":"Maalat","address":"7P7F+7F7, Madridejos, Cebu","plusCode":"7P7F+7F7","lat":"11.263126","lng":"123.723794","latlngSource":"listing","status":"","description":"","image":"img/shops/printing.jpg","price":"","phone":"","isPreloaded":true}
];

let _appInitialized = false;

document.addEventListener('deviceready', onDeviceReady, false);
document.addEventListener('DOMContentLoaded', init, false);

function onDeviceReady() {
  try {
    if (window.StatusBar) {
      // Edge-to-edge: draw behind status bar, CSS safe-area padding handles offset.
      // Topbar is white, so use dark icons for visibility.
      StatusBar.overlaysWebView(true);
      StatusBar.backgroundColorByHexString('#FFFFFF');
      StatusBar.styleDefault();
      try { applyTheme(document.body.classList.contains('dark-mode')); } catch (_) {}
    }
  } catch (_) {}
  document.addEventListener('resume', () => {
    document.body.style.position = '';
    document.body.style.width = '';
    window.scrollTo(0, 0);
    document.getElementById('loadingSpinner')?.classList.add('d-none');
    setTimeout(function () {
      try { refreshBusinessListings({ spinner: false, toast: false }); } catch (_) {}
    }, 1200);
  }, false);
  init();
}

// Register hardware back early (before deviceready) so first press is caught
document.addEventListener('backbutton', onBackButton, false);

let _lastBackPress = 0;
function onBackButton(e) {
  try { if (e && e.preventDefault) e.preventDefault(); } catch(_) {}
  // 1. Full image viewer
  const viewer = document.getElementById('fullImageViewer');
  if (viewer) { viewer.remove(); return; }

  // 2. Any Bootstrap modal open - close topmost
  const openModal = document.querySelector('.modal.show');
  if (openModal) {
    try { safeModalHide(openModal); } catch(_) { openModal.classList.remove('show'); openModal.style.display='none'; }
    // also clear backdrop if fallback left one
    document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    return;
  }
  // Fallback modal visibility via display:block (offline fallback)
  const fallbackModal = Array.from(document.querySelectorAll('.modal')).find(m => m.style.display === 'block');
  if (fallbackModal) { safeModalHide(fallbackModal); return; }

  // 3. Settings info pages (full-screen) - back to main/settings
  const infoScreen = Array.from(document.querySelectorAll('.screen.info-screen')).find(s => s.classList.contains('active'));
  if (infoScreen) { closeInfoPage(); return; }

  // 4. Screen-specific back
  const detailActive = document.getElementById('screen-detail')?.classList.contains('active');
  if (detailActive) { closeDetail(); return; }

  const loginActive = document.getElementById('screen-login')?.classList.contains('active');
  if (loginActive) { showScreen('screen-intro'); return; }

  const mainActive = document.getElementById('screen-main')?.classList.contains('active');
  if (mainActive) {
    // If not on home tab, go back to home first
    if (STATE.currentTab && STATE.currentTab !== 'home') { switchTab('home'); return; }
    // On home tab - double press to exit
    const now = Date.now();
    if (now - _lastBackPress < 2000) {
      // second press within 2s -> exit app
      if (navigator.app && navigator.app.exitApp) navigator.app.exitApp();
      else if (window.cordova && window.cordova.plugins && window.cordova.plugins.exit) window.close();
      // fallback: do nothing (stay)
      return;
    }
    _lastBackPress = now;
    showToast('Press back again to exit', 'primary');
    return;
  }

  const introActive = document.getElementById('screen-intro')?.classList.contains('active');
  if (introActive) {
    const now = Date.now();
    if (now - _lastBackPress < 2000) {
      if (navigator.app && navigator.app.exitApp) navigator.app.exitApp();
      return;
    }
    _lastBackPress = now;
    showToast('Press back again to exit', 'primary');
    return;
  }

  // Default: go to intro if nothing matched
  try { showScreen('screen-intro'); } catch(_) {}
}

function init() {
  if (_appInitialized) return;
  _appInitialized = true;
  try {
    initUsers();
    const s = localStorage.getItem('qc_session');
    if (s && s.includes('meah@gmail.com')) localStorage.removeItem('qc_session');
    initStorage();
  } catch(e) { console.error('init failed:', e); }
  try { renderBarangayChips(); } catch(e) {}
  try { initSettings(); } catch(e) { console.warn('Settings init skipped:', e); }
  try { restoreSession(); } catch(e) { console.error('restoreSession failed:', e); try { showScreen('screen-intro'); } catch(_){} }
  try { requestUserLocation(); } catch(e) {}
  try { playBoot(); } catch(e) {}
  try { initDelegatedActions(); } catch(e) {}
  try { initPullToRefresh(); } catch(e) {}
  try { updateReportsBadge(); } catch(e) {}
  // Offline-first sync: local PouchDB mirrors localStorage, replicates to
  // CouchDB when online (see js/sync-config.js + js/db-sync.js).
  try { if (typeof PouchSync !== 'undefined') PouchSync.init(); } catch(e) { console.warn('Sync init skipped:', e); }
  document.addEventListener('online', function () {
    document.getElementById('loadingSpinner')?.classList.add('d-none');
    setTimeout(function () {
      try { refreshBusinessListings({ spinner: false, toast: false }); } catch (_) {}
    }, 1500);
  }, false);
  // Fallback: if for any reason no screen is active after boot finishes, force intro
  // (must fire after playBoot's 2.5s + 0.6s fade so it never cuts the splash early)
  setTimeout(() => {
    try {
      const anyActive = document.querySelector('.screen.active');
      if (!anyActive) showScreen('screen-intro');
      document.getElementById('loadingSpinner')?.classList.add('d-none');
      // Safety: never trap user behind boot splash
      document.getElementById('bootSplash')?.classList.add('hide');
      document.getElementById('screen-intro')?.classList.add('ready');
    } catch(e) {}
  }, 3500);
}

// Branded opening: global boot overlay covers native splash, then reveals intro with stagger
let _bootPlayed = false;
function playBoot() {
  if (_bootPlayed) return;
  _bootPlayed = true;
  const boot = document.getElementById('bootSplash');
  const intro = document.getElementById('screen-intro');
  if (!boot) { intro?.classList.add('ready'); return; }
  // Start intro entrance slightly before boot fades for a seamless handoff
  // (~2.5s visible boot: logo pop + title/sub stagger + loader sweeps ~2x, then 0.6s CSS fade)
  setTimeout(() => { try { intro?.classList.add('ready'); } catch(_) {} }, 2000);
  setTimeout(() => {
    try {
      boot.classList.add('hide');
      intro?.classList.add('ready');
      setTimeout(() => { try { boot.remove(); } catch(_) {} }, 600);
    } catch(_) {}
  }, 2500);
}

function restoreSession() {
  const session = localStorage.getItem('qc_session');
  if (!session) {
    showScreen('screen-intro');
    return;
  }
  try {
    const data = JSON.parse(session);
    const expectedSig = btoa(String(data.isAdmin) + '|' + String(data.isGuest) + '|' + String(data.userRole||'') + '|' + String(data.userEmail||'') + '|madriconnect-v1');
    if (data.sig && data.sig !== expectedSig) {
      localStorage.removeItem('qc_session');
      showScreen('screen-intro');
      return;
    }
    const { isAdmin, isGuest, userRole, userEmail } = data;
    // Support legacy sessions (pre-role)
    if (isAdmin || userRole === 'admin') {
      STATE.isAdmin = true; STATE.isGuest = false;
      STATE.userRole = 'admin'; STATE.userEmail = userEmail || '';
      enterMain();
    } else if (userRole === 'user') {
      // Legacy User role removed — same permissions as Guest, convert to Guest
      STATE.isAdmin = false; STATE.isGuest = true;
      STATE.userRole = 'guest'; STATE.userEmail = null;
      enterMain();
    } else if (isGuest || userRole === 'guest') {
      STATE.isAdmin = false; STATE.isGuest = true;
      STATE.userRole = 'guest'; STATE.userEmail = null;
      enterMain();
    } else {
      showScreen('screen-intro');
    }
  } catch(e) {
    localStorage.removeItem('qc_session');
    showScreen('screen-intro');
  }
}

function ensureBarangayField(shops) {
  let changed = false;
  shops.forEach(s => {
    if (!s.barangay || !BARANGAYS.includes(normalizeBarangay(s.barangay))) {
      const inferred = inferBarangayFromAddress(s.address);
      if (inferred && s.barangay !== inferred) {
        s.barangay = inferred;
        changed = true;
      }
    } else {
      const norm = normalizeBarangay(s.barangay);
      if (s.barangay !== norm) { s.barangay = norm; changed = true; }
    }
    if (!s.municipality) s.municipality = 'Madridejos';
  });
  return changed;
}

function initStorage() {
  const version = '5.5';
  const storedVer = localStorage.getItem('qc_version');
  if (!storedVer || storedVer !== version) {
    const existing = localStorage.getItem('qc_shops');
    let shops = [];
    try { shops = existing ? JSON.parse(existing) : []; } catch(e) { shops = []; }

    // Detect old preloaded test dataset (Bantayan/Santa Fe only, no Madridejos)
    const hasMadridejos = shops.some(s => s.municipality === 'Madridejos');
    const onlyOldMunicipalities = shops.length > 0 && shops.every(s => s.municipality === 'Bantayan' || s.municipality === 'Santa Fe');

    let userShops = [];
    if (onlyOldMunicipalities && !hasMadridejos) {
      // Old preloaded test dataset detected — replace entirely with new Madridejos preload
      userShops = [];
    } else {
      // Preserve user-created shops (those without isPreloaded flag)
      // Remove any old preloaded shops (isPreloaded: true) from previous versions
      // Also remove any shops from Bantayan/Santa Fe municipalities (old preloaded data)
      userShops = shops.filter(s => s.isPreloaded !== true && s.municipality !== 'Bantayan' && s.municipality !== 'Santa Fe');
    }

    // Carry over any manually-set coordinates from previously stored preloaded shops,
    // so admin-verified locations survive version bumps / data refills.
    const carriedCoords = {};
    shops.forEach(s => {
      if (s.isPreloaded && s.id) carriedCoords[s.id] = s;
    });
    const preloads = PRELOADED_SHOPS.map(p => {
      const old = carriedCoords[p.id];
      // For 3.3 we replace all preloaded coords with new exact OSM barangay/street positions.
      // Only carry admin-manually-picked coords that were edited after 3.2 (detected via latlngSetAt).
      const isExactUpgrade = storedVer === '3.2';
      if (!isExactUpgrade && old && old.lat && old.lng && !isNaN(parseFloat(old.lat)) && !isNaN(parseFloat(old.lng))) {
        // Preserve only truly user-picked locations (had latlngSetAt), not the 3.2 approximations
        if (old.latlngSetAt) {
          return { ...p, lat: old.lat, lng: old.lng, latlngSource: old.latlngSource || 'manual', latlngSetAt: old.latlngSetAt };
        }
      }
      return p;
    });

    const merged = [...userShops, ...preloads];
    ensureBarangayField(merged);
    const ok = safeSetItem('qc_shops', JSON.stringify(merged));
    if (ok) {
      localStorage.setItem('qc_version', version);
    }
  } else {
    // Same version but ensure barangay field exists for shops created before 3.1
    try {
      const shops = JSON.parse(localStorage.getItem('qc_shops')) || [];
      if (ensureBarangayField(shops)) {
        safeSetItem('qc_shops', JSON.stringify(shops));
      }
    } catch(e) {}
  }
}

// Safe localStorage setter — handles quota exceeded gracefully
function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch(e) {
    // Storage quota exceeded — try to free space by compressing images
    console.error('localStorage quota exceeded:', e);
    return false;
  }
}

function getShops() {
  try {
    const shops = JSON.parse(localStorage.getItem('qc_shops')) || [];
    // In-memory fix for rendering before next storage write
    shops.forEach(s => { if (!s.barangay) s.barangay = getShopBarangay(s); });
    return shops;
  } catch(e) {
    return [];
  }
}

function renderBarangayChips() {
  const wrap = document.getElementById('filterChips');
  if (!wrap) return;
  const shops = getShops();
  const counts = {};
  BARANGAYS.forEach(b => counts[b] = 0);
  shops.forEach(s => {
    const b = getShopBarangay(s);
    if (counts[b] !== undefined) counts[b]++;
  });
  // Sort barangays by shop count desc, then alphabetical.
  // Responsive: on narrow screens show top 2 + More; on wider screens top 3 + More.
  const sorted = [...BARANGAYS].sort((a,b) => (counts[b]-counts[a]) || a.localeCompare(b));
  const wrapWidth = wrap.clientWidth || 0;
  const visibleCount = (wrapWidth > 0 && wrapWidth < 380) ? 2 : 3;
  const topVisible = sorted.slice(0, visibleCount);
  const rest = sorted.slice(visibleCount);
  const active = STATE.filterBarangay || 'all';
  const moreActive = rest.includes(active);
  const moreLabel = moreActive ? active : 'More';
  // Build tabs: All + top barangays + More dropdown
  // Scrollable row handles swipe; More button stays fixed outside so dropdown is never clipped by overflow
  let chipsHtml = `<button class="chip ${active==='all'?'active':''}" onclick="setBarangayFilter('all',this)">All <span class="chip-count">${shops.length}</span></button>`;
  topVisible.forEach(b => {
    const c = counts[b] || 0;
    chipsHtml += `<button class="chip ${active===b?'active':''}" onclick="setBarangayFilter('${escapeHtml(b)}',this)">${escapeHtml(b)} <span class="chip-count">${c}</span></button>`;
  });
  const moreHtml = `<div class="chip-dropdown-wrap" id="brgyMoreWrap">
    <button class="chip ${moreActive?'active':''}" id="brgyMoreBtn" onclick="toggleBarangayMore(event)">${escapeHtml(moreLabel)} <i class="bi bi-chevron-down" style="font-size:10px;margin-left:4px;"></i></button>
    <div class="chip-dropdown" id="brgyMoreDrop">
      ${rest.map(b => `<button class="chip-drop-item ${active===b?'active':''}" onclick="setBarangayFilter('${escapeHtml(b)}',null);closeBarangayMore();">${escapeHtml(b)} <span class="chip-count">${counts[b]||0}</span></button>`).join('')}
    </div>
  </div>`;
  wrap.innerHTML = `<div class="barangay-chip-scroll" id="brgyScrollRow">${chipsHtml}</div>${moreHtml}`;
  // Keep active chip fully in view (horizontal only — never jump the page vertically)
  try {
    const row = document.getElementById('brgyScrollRow');
    const activeEl = row?.querySelector('.chip.active');
    if (row && activeEl) {
      const targetLeft = activeEl.offsetLeft - 8;
      if (targetLeft < row.scrollLeft) row.scrollLeft = targetLeft;
      else if (activeEl.offsetLeft + activeEl.offsetWidth > row.scrollLeft + row.clientWidth) {
        row.scrollLeft = activeEl.offsetLeft + activeEl.offsetWidth - row.clientWidth + 8;
      }
    }
  } catch(_) {}
}

// Re-evaluate visible chip count on rotation/resize (only re-render when count tier changes)
let _brgyTier = null;
window.addEventListener('resize', () => {
  try {
    const wrap = document.getElementById('filterChips');
    if (!wrap || !wrap.clientWidth) return;
    const tier = wrap.clientWidth < 380 ? 2 : 3;
    if (_brgyTier === null) { _brgyTier = tier; return; }
    if (tier !== _brgyTier) { _brgyTier = tier; renderBarangayChips(); }
  } catch(_) {}
  // Keep Leaflet sized correctly after rotation / window resize.
  try { if (STATE.map) STATE.map.invalidateSize(); } catch(_) {}
});

function toggleBarangayMore(e) {
  if (e) e.stopPropagation();
  const drop = document.getElementById('brgyMoreDrop');
  if (!drop) return;
  drop.classList.toggle('open');
}
function closeBarangayMore() {
  const drop = document.getElementById('brgyMoreDrop');
  if (drop) drop.classList.remove('open');
}
document.addEventListener('click', (e) => {
  const wrap = document.getElementById('brgyMoreWrap');
  const drop = document.getElementById('brgyMoreDrop');
  if (!wrap || !drop) return;
  if (!wrap.contains(e.target)) drop.classList.remove('open');
});

// Geocoding cache for address -> lat/lng
const GEOCODE_CACHE_KEY = 'qc_geocoded_shops';
const GEOCODE_CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days

function getGeocodeCache() {
  try {
    return JSON.parse(localStorage.getItem(GEOCODE_CACHE_KEY)) || {};
  } catch(e) {
    return {};
  }
}

function setGeocodeCache(cache) {
  try {
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
    return true;
  } catch(e) {
    console.error('Geocode cache save failed:', e);
    return false;
  }
}

function getCachedCoordinates(shopId, address) {
  const cache = getGeocodeCache();
  const key = shopId || address;
  const entry = cache[key];
  if (entry && entry.lat && entry.lng && entry.address === address) {
    if (Date.now() - (entry.timestamp || 0) < GEOCODE_CACHE_TTL) {
      return { lat: entry.lat, lng: entry.lng, source: entry.source || 'geocode', fromCache: true };
    }
  }
  return null;
}

function setCachedCoordinates(shopId, address, lat, lng, source) {
  const cache = getGeocodeCache();
  const key = shopId || address;
  cache[key] = { lat, lng, address, source: source || 'geocode', timestamp: Date.now() };
  setGeocodeCache(cache);
}

// Build a Nominatim query. Never duplicates "Madridejos, Cebu" when the
// stored address already contains it;
// "J.D. Villacarlos St., Poblacion, Madridejos, Cebu" →
// "J.D. Villacarlos St., Poblacion, Madridejos, Cebu, Philippines".
function buildGeocodeQuery(address) {
  const a = (address || '').trim().replace(/\s+/g, ' ');
  if (!a) return '';
  const lower = a.toLowerCase();
  if (lower.includes('philippines')) return a;
  if (lower.includes('madridejos') && lower.includes('cebu')) return a + ', Philippines';
  return a + ', Madridejos, Cebu, Philippines';
}

// Geocode address using OpenStreetMap Nominatim (free, no API key required)
// Hardened: 8s abort timeout so offline/slow network never hangs the map.
async function geocodeAddress(address) {
  const query = buildGeocodeQuery(address);
  if (!query) return null;
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1&addressdetails=1&countrycodes=ph`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const response = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: controller ? controller.signal : undefined
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (data && data.length > 0) {
      const first = data[0];
      const pType = String(first.type || '').toLowerCase();
      const pName = String(first.name || first.display_name || '').toLowerCase();
      if (pType === 'town' || pType === 'city' || pType === 'municipality' || pType === 'administrative') {
        if (pName.includes('madridejos')) {
          return null;
        }
      }
      return { lat: parseFloat(first.lat), lng: parseFloat(first.lon) };
    }
  } catch(e) {
    if (e && e.name === 'AbortError') {
      console.warn('Geocoding timeout for:', query);
    } else {
      console.error('Geocoding failed:', e);
    }
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
  return null;
}

let _geocodeQueue = Promise.resolve();

// Geocode shops that need it, with rate limiting and single-flight execution.
// Every refreshMapMarkers() geocoding request is serialized so search typing,
// tab switches or repeated refreshes NEVER fire duplicate Nominatim batches.
// After the first batch finishes, successful results are cached in
// localStorage and later batches make zero network requests.
async function ensureShopCoordinates(shops) {
  const run = _geocodeQueue.then(() => runGeocodeBatch(shops));
  _geocodeQueue = run.catch(() => {});
  return run;
}

function runGeocodeBatch(shops) {
  const toGeocode = shops.filter(s => {
    const hasCoords = s.lat && s.lng && !isNaN(parseFloat(s.lat)) && !isNaN(parseFloat(s.lng));
    if (hasCoords) return false;
    const cached = getCachedCoordinates(s.id, s.address);
    if (cached) {
      s._cachedLat = cached.lat;
      s._cachedLng = cached.lng;
      return false;
    }
    if (!s.address && !s.plusCode) return false;
    return true;
  });

  if (toGeocode.length === 0) return Promise.resolve(shops);

  console.log(`[Map] Resolving ${toGeocode.length} shop address(es) via Nominatim...`);
  return (async () => {
    for (let i = 0; i < toGeocode.length; i++) {
      const shop = toGeocode[i];
      let result = null;
      try {
        if (shop.plusCode && (!shop.address || /^madridejos/iu.test(shop.address.trim()))) {
          result = null;
        } else if (shop.address) {
          result = await geocodeAddress(shop.address);
        }
      } catch(e) {
        console.warn('Geocode batch error for', shop.name, e);
        result = null;
      }
      if (result) {
        shop._cachedLat = result.lat;
        shop._cachedLng = result.lng;
        try { setCachedCoordinates(shop.id, shop.address, result.lat, result.lng, 'geocode'); } catch(e) {}
        console.log(`Geocoded "${shop.name}": ${result.lat}, ${result.lng}`);
      } else {
        console.warn(`Geocoding failed for "${shop.name}" (${shop.address || shop.plusCode})`);
      }
      if (i < toGeocode.length - 1) {
        await new Promise(r => setTimeout(r, 1100));
      }
    }
    return shops;
  })().catch(e => {
    console.error('Geocode batch fatal:', e);
    return shops; // never reject - prevents map hang
  });
}

function saveShops(shops) {
  const json = JSON.stringify(shops);
  const ok = safeSetItem('qc_shops', json);
  if (!ok) {
    // Retry with images stripped to data-URLs that are too large
    const stripped = shops.map(s => {
      if (s.image && s.image.startsWith('data:') && s.image.length > 200000) {
        return { ...s, image: '' }; // drop oversized base64 images
      }
      return s;
    });
    const ok2 = safeSetItem('qc_shops', JSON.stringify(stripped));
    if (!ok2) {
      showToast('Storage full! Remove some shop images to free space.', 'danger');
      return false;
    }
    showToast('Image too large to save — shop saved without image.', 'warning');
  }
  // Mirror to local PouchDB so live sync pushes it to CouchDB when online.
  // Fire-and-forget: never blocks the UI, never fails the save.
  try { if (typeof PouchSync !== 'undefined') PouchSync.pushMirror(); } catch(e) {}
  return true;
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(id);
  if (target) target.classList.add('active');
  // After first boot, intro should appear already-revealed (no re-splash)
  if (id === 'screen-intro' && typeof _bootPlayed !== 'undefined' && _bootPlayed) {
    target?.classList.add('ready');
  }
}

function showAdminLogin() {
  showScreen('screen-login');
  document.getElementById('loginEmail').value = '';
  document.getElementById('loginPassword').value = '';
  document.getElementById('loginError').classList.add('d-none');
}

function guestMode() {
  STATE.isGuest = true;
  STATE.isAdmin = false;
  STATE.userRole = 'guest';
  STATE.userEmail = null;
  enterMain();
}

function enterMain() {
  // Persist session so reopening the app resumes where the user left off
  // Include simple integrity tag to detect manual tampering (not cryptographically secure – server auth required for true security)
  const payload = { isAdmin: STATE.isAdmin, isGuest: STATE.isGuest, userRole: STATE.userRole, userEmail: STATE.userEmail, ts: Date.now() };
  payload.sig = btoa(String(payload.isAdmin) + '|' + String(payload.isGuest) + '|' + String(payload.userRole||'') + '|' + String(payload.userEmail||'') + '|madriconnect-v1');
  localStorage.setItem('qc_session', JSON.stringify(payload));

  const badge = document.getElementById('userBadge');
  if (STATE.isAdmin) badge.textContent = 'Admin';
  else badge.textContent = 'Guest';
  if (STATE.userEmail) badge.title = STATE.userEmail;

  const fab = document.getElementById('fabAdd');
  if (STATE.isAdmin) fab.classList.remove('d-none');
  else fab.classList.add('d-none');
  updateReportsBadge();

  renderBarangayChips();
  switchTab('home');
  showScreen('screen-main');
  renderShopList();
  // Switch replication mode: admin = push+pull, guest = pull-only.
  try { if (typeof PouchSync !== 'undefined') PouchSync.refreshRole(); } catch(_) {}
}

function doLogout() {
  STATE.isAdmin = false;
  STATE.isGuest = false;
  STATE.userRole = null;
  STATE.userEmail = null;
  STATE.filterMunicipality = 'all';
  STATE.filterBarangay = 'all';
  STATE.filterCategory = 'all';
  STATE.searchQuery = '';
  if (STATE.map) {
    STATE.map.remove();
    STATE.map = null;
    STATE.mapInitialized = false;
  }
  // Location cleanup: no watcher may survive logout and keep writing STATE,
  // markers, or navigation UI. Bumping the epoch also drops any in-flight
  // one-shot callbacks. (Auth behavior otherwise unchanged.)
  try { stopNavWatch(); } catch(_) {}
  try { NAV.epoch = (NAV.epoch || 0) + 1; NAV.dest = null; NAV.lastPos = null; } catch(_) {}
  // Clear saved session so next open shows the intro screen
  localStorage.removeItem('qc_session');
  // Back to guest: pull-only sync instead of admin push+pull.
  try { if (typeof PouchSync !== 'undefined') PouchSync.refreshRole(); } catch(_) {}
  try { updateReportsBadge(); } catch(_) {}
  showScreen('screen-intro');
}

function togglePass() {
  const input = document.getElementById('loginPassword');
  const icon = document.getElementById('eyeIcon');
  if (input.type === 'password') {
    input.type = 'text';
    icon.className = 'bi bi-eye-slash-fill';
  } else {
    input.type = 'password';
    icon.className = 'bi bi-eye-fill';
  }
}

function doAdminLogin() { return doLogin(); }
function doLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass  = document.getElementById('loginPassword').value;
  const err   = document.getElementById('loginError');

  if (!email || !pass) {
    err.textContent = 'Please fill in all fields.';
    err.classList.remove('d-none');
    return;
  }

  // Backend check – admin only (User role removed, Guest needs no login)
  const auth = backendAuth(email, pass);
  if (auth && auth.role === 'admin') {
    err.classList.add('d-none');
    STATE.isAdmin = true; STATE.isGuest = false;
    STATE.userRole = 'admin'; STATE.userEmail = auth.email;
    enterMain();
    showToast('Welcome Admin!', 'success');
  } else {
    err.textContent = 'Invalid email or password.';
    err.classList.remove('d-none');
    shakeElement(document.querySelector('.login-card'));
  }
}

function shakeElement(el) {
  el.style.animation = 'none';
  el.offsetHeight;
  el.style.animation = 'shake 0.4s ease';
  setTimeout(() => { el.style.animation = ''; }, 400);
}

function switchTab(tab) {
  STATE.currentTab = tab;
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active-tab'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  document.getElementById('tab-' + tab).classList.add('active-tab');
  document.getElementById('nav' + tab.charAt(0).toUpperCase() + tab.slice(1)).classList.add('active');

  if (tab === 'map') setTimeout(initMap, 100);
}

function renderShopList() {
  const shops = getShops();
  const q     = STATE.searchQuery.toLowerCase();
  const brgy  = STATE.filterBarangay || 'all';
  const cat   = STATE.filterCategory;

  let filtered = shops.filter(s => {
    const b = getShopBarangay(s);
    const matchSearch = !q ||
      s.name.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      b.toLowerCase().includes(q) ||
      (s.address && s.address.toLowerCase().includes(q));
    const matchBrgy = brgy === 'all' || b === brgy;
    const matchCat  = cat === 'all'  || s.category === cat;
    return matchSearch && matchBrgy && matchCat;
  });

  const list  = document.getElementById('shopList');
  const noRes = document.getElementById('noResults');
  const stats = document.getElementById('shopStats');

  const catLabel = cat !== 'all' ? ` · ${cat}` : '';
  const brgyLabel = brgy !== 'all' ? ` · Brgy. ${brgy}` : '';
  stats.textContent = `${filtered.length} shop${filtered.length !== 1 ? 's' : ''} found${brgyLabel}${catLabel}`;

  if (filtered.length === 0) {
    list.innerHTML = '';
    noRes.classList.remove('d-none');
    return;
  }
  noRes.classList.add('d-none');
  list.innerHTML = filtered.map((s, i) => buildShopCard(s, i)).join('');
  try { renderNearby(); } catch(_) {}

  // Inject images safely after DOM is rendered (avoids base64/onerror bugs)
  filtered.forEach(s => {
    if (!s.image) return;
    const slot = list.querySelector(`.shop-card-img-slot[data-shop-id="${s.id}"]`);
    if (!slot) return;
    const catColor = getCatColor(s.category);
    const catIcon  = getCatIcon(s.category);
    const catKey   = getCatKey(s.category);
    const img = document.createElement('img');
    img.alt = s.name;
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
    img.onerror = function() {
      // Image failed — show placeholder just like no-image shops
      slot.classList.add('no-img', `no-img-${catKey}`);
      slot.innerHTML = `
        <div class="shop-no-img-placeholder">
          <div class="shop-no-img-icon-wrap" style="box-shadow:0 4px 18px ${catColor}33;">
            <i class="${catIcon}" style="color:${catColor};"></i>
          </div>
          <span class="shop-no-img-label" style="color:${catColor};">${escapeHtml(s.category)}</span>
        </div>`;
    };
    img.src = s.image;
    slot.appendChild(img);
  });
}

function buildShopCard(s, i) {
  const catClass = getCatClass(s.category);
  const catIcon  = getCatIcon(s.category);
  const delay    = Math.min(i * 50, 300);
  const catColor = getCatColor(s.category);

  // Use a placeholder div always; image is injected via JS after render
  const imgSlot = s.image
    ? `<div class="shop-card-img-slot" data-shop-id="${s.id}"></div>`
    : `<div class="shop-card-img-slot no-img no-img-${getCatKey(s.category)}">
        <div class="shop-no-img-placeholder">
          <div class="shop-no-img-icon-wrap" style="box-shadow:0 4px 14px ${catColor}33;">
            <i class="${catIcon}" style="color:${catColor};"></i>
          </div>
          <span class="shop-no-img-label" style="color:${catColor};">${escapeHtml(s.category)}</span>
        </div>
       </div>`;

  const adminBar = STATE.isAdmin ? `
    <div class="shop-admin-bar" onclick="event.stopPropagation()">
      <button class="shop-admin-edit" onclick="openEditFromCard('${s.id}')">
        <i class="bi bi-pencil-fill"></i> Edit
      </button>
      <button class="shop-admin-delete" onclick="openDeleteFromCard('${s.id}')">
        <i class="bi bi-trash-fill"></i> Delete
      </button>
    </div>` : '';

  // Never render empty fields — omit instead of showing dominant empty boxes
  const st = shopStatus(s);
  const statusBadge = st
    ? `<span class="status-badge ${st.cls}">${escapeHtml(st.text)}</span>`
    : '';
  const rating = getRatingSummary(s.id);
  const ratingTag = rating.count
    ? `<span class="meta-tag rating"><i class="bi bi-star-fill" aria-hidden="true"></i> ${rating.avg.toFixed(1)} <span style="opacity:.7">(${rating.count})</span></span>`
    : '';

  const locText = s.address || (s.municipality ? s.municipality + ', Cebu' : '');

  const phoneHtml = s.phone
    ? `<div class="shop-card-phone"><i class="bi bi-telephone-fill"></i> ${escapeHtml(s.phone)}</div>`
    : '';
  const priceHtml = s.price
    ? `<div class="shop-card-price"><i class="bi bi-tag-fill"></i>${escapeHtml(s.price)}</div>`
    : '';

  return `
    <div class="shop-card" style="animation-delay:${delay}ms" onclick="openDetail('${s.id}')">
      <div class="shop-card-media">${imgSlot}</div>
      <div class="shop-card-body">
        <div class="shop-card-top">
          <div class="shop-card-name">${escapeHtml(s.name)}</div>
          ${statusBadge}
        </div>
        <div class="shop-card-meta">
          <span class="meta-tag cat cat-bg-${catClass.replace('cat-','')}">
            <i class="${catIcon}"></i> ${escapeHtml(s.category)}
          </span>
          <span class="meta-tag muni">
            <i class="bi bi-geo-alt-fill"></i> Brgy. ${escapeHtml(getShopBarangay(s))}
          </span>
          ${ratingTag}
        </div>
        <div class="shop-card-addr"><i class="bi bi-geo-alt-fill"></i> ${escapeHtml(locText)}</div>
        ${phoneHtml}
        ${priceHtml ? `<div class="shop-card-foot">${priceHtml}</div>` : ''}
        ${adminBar}
      </div>
    </div>
  `;
}

function openEditFromCard(id) {
  STATE.currentShopId = id;
  editCurrentShop();
}

function openDeleteFromCard(id) {
  STATE.currentShopId = id;
  deleteCurrentShop();
}

// Nearby / recommended stores on Home: closest shops to the user.
// Call it "Nearby you" — standard name, clearer than suggestion/recommendation.
function getShopDistanceKm(s) {
  try {
    if (STATE.userLat == null || STATE.userLng == null) return Infinity;
    let loc = null;
    try { loc = getResolvedLocation(s); } catch(_) { return Infinity; }
    if (!loc || !isValidCoords(loc.lat, loc.lng)) return Infinity;
    return haversineKm(STATE.userLat, STATE.userLng, loc.lat, loc.lng);
  } catch(_) { return Infinity; }
}

function renderNearby() {
  const sec = document.getElementById('nearbySection');
  const list = document.getElementById('nearbyList');
  const hint = document.getElementById('nearbyHint');
  if (!sec || !list) return;
  if (STATE.userLat == null || STATE.userLng == null) { sec.classList.add('d-none'); return; }
  let shops = [];
  try { shops = getShops(); } catch(_) { shops = []; }
  const ranked = shops
    .map(s => ({ s, km: getShopDistanceKm(s) }))
    .filter(x => isFinite(x.km))
    .sort((a, b) => a.km - b.km)
    .slice(0, 5);
  if (!ranked.length) { sec.classList.add('d-none'); return; }
  sec.classList.remove('d-none');
  const coarse = !(STATE.userAcc != null && isFinite(STATE.userAcc) && STATE.userAcc <= MAX_GPS_ACCURACY_M);
  if (hint) hint.textContent = coarse ? 'approximate location' : 'sorted by distance';
  list.innerHTML = ranked.map(({ s, km }) => {
    const dist = km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`;
    return `<button class="nearby-card" onclick="openDetail('${s.id}')">`
      + `<b>${escapeHtml(s.name)}</b>`
      + `<small>${escapeHtml(s.category)} · Brgy. ${escapeHtml(getShopBarangay(s))}</small>`
      + `<span><i class="bi bi-geo-alt-fill"></i> ${dist}</span>`
      + `</button>`;
  }).join('');
}

function filterShops() {
  const val = document.getElementById('searchInput').value;
  STATE.searchQuery = val;
  document.getElementById('clearSearch').style.display = val ? 'block' : 'none';
  renderShopList();
}

function clearSearch() {
  document.getElementById('searchInput').value = '';
  STATE.searchQuery = '';
  document.getElementById('clearSearch').style.display = 'none';
  renderShopList();
}

function setFilter(val, el) {
  // Legacy alias – now delegates to barangay filter
  setBarangayFilter(val, el);
}
function setBarangayFilter(val, el) {
  STATE.filterBarangay = val;
  STATE.filterMunicipality = val === 'all' ? 'all' : 'Madridejos';
  renderBarangayChips();
  renderShopList();
  // Map stays independent - always shows all pins (only map search filters it)
}

function setCatFilter(val, el) {
  STATE.filterCategory = val;
  document.querySelectorAll('.chip-cat').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  renderShopList();
  // Map stays independent - always shows all pins
}

function filterMapMarkers() {
  const val = document.getElementById('mapSearchInput').value;
  STATE.mapSearchQuery = val;
  const clearBtn = document.getElementById('mapClearSearch');
  if (clearBtn) clearBtn.classList.toggle('d-none', !val);
  refreshMapMarkers();
}

function clearMapSearch() {
  document.getElementById('mapSearchInput').value = '';
  STATE.mapSearchQuery = '';
  const clearBtn = document.getElementById('mapClearSearch');
  if (clearBtn) clearBtn.classList.add('d-none');
  refreshMapMarkers();
}

function openDetail(id) {
  const shops = getShops();
  const shop  = shops.find(s => s.id === id);
  if (!shop) return;

  STATE.currentShopId = id;
  document.getElementById('detailTitle').textContent = shop.name;

  const adminActions = document.getElementById('detailAdminActions');
  if (STATE.isAdmin) adminActions.classList.remove('d-none');
  else adminActions.classList.add('d-none');

  const catIcon  = getCatIcon(shop.category);
  const catClass = getCatClass(shop.category);

  const catColor2 = getCatColor(shop.category);
  const imgHtml = shop.image
    ? `<img src="${shop.image}" alt="${escapeHtml(shop.name)}" onclick="openFullImage('${shop.image.replace(/'/g,"\\'")}','${escapeHtml(shop.name).replace(/'/g,"\\'")}' )" style="cursor:zoom-in;" />`
    : `<div class="shop-no-img-placeholder detail-placeholder"><div class="shop-no-img-icon-wrap" style="box-shadow:0 4px 18px ${catColor2}33;"><i class="${catIcon}" style="color:${catColor2};"></i></div><span class="shop-no-img-label" style="color:${catColor2};">${escapeHtml(shop.category)}</span></div>`;

  const phoneHtml = shop.phone ? `
    <div class="detail-info-card">
      <div class="detail-info-label"><i class="bi bi-telephone-fill"></i> Contact</div>
      <div class="detail-contact-row">
        <div class="contact-number">${escapeHtml(shop.phone)}</div>
        <button class="btn-call" onclick="callShop('${escapeHtml(shop.phone)}')">
          <i class="bi bi-telephone-fill me-1"></i>Call Now
        </button>
      </div>
    </div>
  ` : '';

  const adminBarHtml = STATE.isAdmin ? `
    <div class="detail-admin-bar">
      <button class="detail-admin-edit" onclick="editCurrentShop()">
        <i class="bi bi-pencil-fill"></i> Edit
      </button>
      <button class="detail-admin-delete" onclick="deleteCurrentShop()">
        <i class="bi bi-trash-fill"></i> Delete
      </button>
    </div>` : '';

  const navCoords = getDisplayCoords(shop);
  const navButton = navCoords
    ? `<button class="btn-navigate mt-2" onclick="openInAppNav(${navCoords.lat}, ${navCoords.lng}, '${escapeHtml(shop.name || '').replace(/'/g, "\\'")}')">
        <i class="bi bi-sign-turn-right-fill"></i> Navigate with Map
       </button>
       <button class="btn-navigate-google mt-2" onclick="navigateTo(${navCoords.lat}, ${navCoords.lng}, '${escapeHtml(shop.address || '').replace(/'/g, "\\'")}')">
        <i class="bi bi-navigation-fill"></i> Google Maps 
       </button>`
    : '';

  const st = shopStatus(shop);
  const hoursText = formatShopHours(shop);
  const hoursHtml = `
      <div class="detail-info-card">
        <div class="detail-info-label"><i class="bi bi-clock-fill" aria-hidden="true"></i> Hours</div>
        <div class="detail-hours-row">
          <span class="detail-hours-text">${hoursText ? escapeHtml(hoursText) : 'Hours not set'}</span>
          ${st ? `<span class="status-badge ${st.cls}">${escapeHtml(st.text)}</span>` : ''}
        </div>
        ${hoursText ? '' : '<div class="detail-hours-muted">Contact the shop to confirm opening hours.</div>'}
      </div>`;

  const html = `
    <div class="detail-image ${shop.image ? 'has-image' : ''}">${imgHtml}</div>
    ${adminBarHtml}
    <div class="detail-body">
      <div class="detail-name">${escapeHtml(shop.name)}</div>
      <div class="detail-badges">
        <span class="meta-tag cat cat-bg-${catClass.replace('cat-','')}">
          <i class="${catIcon}"></i> ${escapeHtml(shop.category)}
        </span>
        <span class="meta-tag muni">
          <i class="bi bi-geo-alt-fill"></i> Brgy. ${escapeHtml(getShopBarangay(shop))} · ${escapeHtml(shop.municipality)}
        </span>
        ${st ? `<span class="status-badge ${st.cls} ms-1">${escapeHtml(st.text)}</span>` : ''}
      </div>

      <div class="detail-price-card">
        <i class="bi bi-tag-fill" aria-hidden="true"></i>
        <div>
          <div class="label">Price Range</div>
          <div class="value">${escapeHtml(shop.price || 'Contact for pricing')}</div>
        </div>
      </div>

      ${hoursHtml}

      ${phoneHtml}

      ${shop.description ? `
      <div class="detail-info-card">
        <div class="detail-info-label"><i class="bi bi-info-circle-fill" aria-hidden="true"></i> About this Shop</div>
        <div class="detail-info-text">${escapeHtml(shop.description)}</div>
      </div>` : ''}

      <div class="detail-info-card" id="reviewsCard">${renderReviewsInner(shop)}</div>

      <div class="detail-info-card">
        <div class="detail-info-label"><i class="bi bi-geo-alt-fill" aria-hidden="true"></i> Location</div>
        <div class="detail-map-row">
          <i class="bi bi-pin-map-fill" style="color:var(--primary);font-size:18px"></i>
          <span>${shop.address ? escapeHtml(shop.address) : escapeHtml(shop.municipality) + ', Cebu'}${navCoords ? `<br/><small style="font-size:11px;color:var(--text-muted)">${shop.latlngSource === 'manual' ? `<span class="pick-saved-tag">Manually placed on map</span>` : navCoords.exact ? 'Exact coordinates available' : 'Address-based location (geocoded)'}</small>` : '<br/><small style="font-size:11px;color:var(--text-muted)">Coordinates not available</small>'}</span>
        </div>
      </div>

      ${navButton}

      <div class="detail-action-row">
        <button class="btn-detail-ghost" data-action="share-shop"><i class="bi bi-share-fill" aria-hidden="true"></i> Share</button>
        <button class="btn-detail-ghost btn-detail-report" data-action="report-shop"><i class="bi bi-flag-fill" aria-hidden="true"></i> Report info</button>
      </div>
    </div>
  `;

  document.getElementById('detailContent').innerHTML = html;
  showScreen('screen-detail');
}

function callShop(phone) {
  const tel = 'tel:' + phone;
  if (window.cordova && window.cordova.InAppBrowser) {
    cordova.InAppBrowser.open(tel, '_system');
  } else {
    window.location.href = tel;
  }
}

function closeDetail() {
  showScreen('screen-main');
}

// Best available display/navigation coordinates for a shop: exact lat/lng
// first, otherwise the geocoded cache from an earlier successful address
// resolution. Display-only — shop.lat / shop.lng are never overwritten with
// guessed coordinates.
function getDisplayCoords(shop) {
  const exactLat = parseFloat(shop.lat);
  const exactLng = parseFloat(shop.lng);
  if (!isNaN(exactLat) && !isNaN(exactLng) && isFinite(exactLat) && isFinite(exactLng)) {
    return { lat: exactLat, lng: exactLng, exact: true };
  }
  if (shop.id && shop.address) {
    const cached = getCachedCoordinates(shop.id, shop.address);
    if (cached) return { lat: cached.lat, lng: cached.lng, exact: false };
  }
  return null;
}

// GPS quality guard: coarse/stale fixes (emulator defaults, cached network
// locations) must never move the user dot or stretch the map framing.
const MAX_GPS_ACCURACY_M = 100;
// Auto-framing includes the user dot only when it is plausibly near the shops.
const MAX_USER_FIT_KM = 50;
function isValidCoords(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!isFinite(lat) || !isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false; // null-island / uninitialized GPS
  return true;
}
// ONE authoritative absolute gate for active user location. A fix is
// authoritative only with valid coordinates AND a finite positive accuracy
// within MAX_GPS_ACCURACY_M. Missing/invalid accuracy NEVER bypasses this:
// an unmeasured fix must not become the navigation origin. (Real phone GPS
// always reports accuracy; the old missing-accuracy bypass is what let
// ±10km-class coarse fixes anchor the route.)
function isAuthoritativeFix(p) {
  try {
    if (!p) return false;
    if (!isValidCoords(p.lat, p.lng)) return false;
    const acc = p.acc;
    if (acc === undefined || acc === null) return false;
    if (typeof acc !== 'number' || !isFinite(acc) || acc <= 0) return false;
    return acc <= MAX_GPS_ACCURACY_M;
  } catch(_) { return false; }
}
function isAcceptableFix(pos) {
  try {
    if (!pos || !pos.coords) return false;
    return isAuthoritativeFix({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      acc: pos.coords.accuracy,
    });
  } catch(_) { return false; }
}
// Keep-best-fix rule for the displayed dot/route: adopt the new fix when
// there is nothing yet, when it is more accurate, or when the user genuinely
// moved and the new fix is not much worse. A transient ±10km network fix
// must never knock a good ±20m GPS dot 100 km away.
// NOTE: every caller must first pass isAuthoritativeFix(np). The
// `!NAV.lastPos → true` branch below is therefore only reached by fixes that
// already passed the absolute accuracy gate — a bad first fix can never win
// merely by arriving first.
function fixAccuracyM(p) {
  return (p && p.acc != null && isFinite(p.acc)) ? p.acc : Infinity;
}
function shouldAdoptFix(np) {
  if (!np || !isValidCoords(np.lat, np.lng)) return false;
  if (!isAuthoritativeFix(np)) return false;
  // No position yet, or only a provisional (approximate) one: any
  // authoritative fix wins immediately — no stickiness to a bad first fix.
  if (!NAV.lastPos || NAV.lastPos.prov) return true;
  const na = fixAccuracyM(np), la = fixAccuracyM(NAV.lastPos);
  if (na + 20 < la) return true;                    // clearly more accurate
  if (la === Infinity && na !== Infinity) return true; // first measured fix wins over unknown
  const movedM = haversineKm(NAV.lastPos.lat, NAV.lastPos.lng, np.lat, np.lng) * 1000;
  if (movedM > 50 && na <= la + 500) return true;    // genuinely moved, not much worse
  if (movedM <= 50 && na <= la) return true;         // same spot, same-or-better
  return false;
}
// Relative keep-best rule for the shared STATE cache (map/boot path), so a
// late-arriving merely-acceptable fix cannot clobber a better cached fix.
// Absolute gate included, same as shouldAdoptFix.
function shouldAdoptState(np) {
  if (!np || !isValidCoords(np.lat, np.lng)) return false;
  if (!isAuthoritativeFix(np)) return false;
  if (STATE.userLat == null || STATE.userLng == null) return true;
  const cur = { lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc };
  const na = fixAccuracyM(np), la = fixAccuracyM(cur);
  if (na + 20 < la) return true;
  let movedM = Infinity;
  try { movedM = haversineKm(cur.lat, cur.lng, np.lat, np.lng) * 1000; } catch(_) {}
  if (movedM > 50 && na <= la + 500) return true;
  if (movedM <= 50 && na <= la) return true;
  return false;
}
// Display keep-best rule for the blue dot. Unlike shouldAdoptState this has
// NO accuracy gate — any valid coords may draw the dot (desktop / indoor
// coarse fixes included). Navigation origin stays authoritative-only via
// isAuthoritativeFix checks in navigateTo / openInAppNav / startNavWatch.
function shouldAdoptDisplay(np) {
  if (!np || !isValidCoords(np.lat, np.lng)) return false;
  if (STATE.userLat == null || STATE.userLng == null) return true;
  const cur = { lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc };
  const na = fixAccuracyM(np), la = fixAccuracyM(cur);
  if (na + 20 < la) return true;
  if (la === Infinity && na !== Infinity) return true;
  let movedM = Infinity;
  try { movedM = haversineKm(cur.lat, cur.lng, np.lat, np.lng) * 1000; } catch(_) {}
  if (movedM > 50 && na <= la + 500) return true;
  if (movedM <= 50 && na <= la) return true;
  return false;
}
// Provisional tier: valid coordinates but poor/missing accuracy (weak GPS,
// indoor/desktop network fix). Shown while there is no authoritative
// position — it never displaces or downgrades a good dot. Draws the blue dot
// with accuracy circle + "unreliable/approximate" banner. The dashed guide
// draws instantly and upgrades to the solid road line via fetchRoadRoute
// whenever OSRM returns a route (banner still flags coarse origins).
// cache and the Google-Maps origin stay authoritative-only. Any later
// authoritative fix displaces the provisional one via shouldAdoptFix.
function adoptProvisionalFix(p, epoch, fitView) {
  try {
    if (epoch !== undefined && epoch !== null && epoch !== NAV.epoch) return false;
    if (!NAV.dest || NAV.simulated) return false;
    if (!p || !isValidCoords(p.lat, p.lng)) return false;
    if (isAuthoritativeFix(p)) return false; // the authoritative path owns these
    if (NAV.lastPos && !NAV.lastPos.prov) return false; // never downgrade a good dot
    const acc = (typeof p.acc === 'number' && isFinite(p.acc) && p.acc > 0) ? p.acc : null;
    NAV.lastPos = { lat: p.lat, lng: p.lng, acc: acc, prov: true };
    try { if (STATE.map) addUserMarker(p.lat, p.lng, acc); } catch(e) {}
    try { updateNavBanner(NAV.lastPos); } catch(e) {}
    // Far-away approximate fix (e.g. PC network location 100km off): still
    // draw the dashed guide so Navigate never looks dead, but keep the view
    // on the destination instead of zooming out to the whole region. The
    // banner already flags it unreliable. Solid road stays authoritative-only.
    let far = false;
    try {
      if (NAV.dest && haversineKm(p.lat, p.lng, NAV.dest.lat, NAV.dest.lng) > MAX_USER_FIT_KM) far = true;
    } catch(_) { far = true; }
    try { drawNavRoute(false, 0); } catch(e) {}
    if (far) {
      try { if (STATE.map && NAV.dest) STATE.map.setView([NAV.dest.lat, NAV.dest.lng], 14); } catch(e) {}
      return true;
    }
    try { if (fitView) drawNavRoute(true, 0); } catch(e) {}
    return true;
  } catch(_) { return false; }
}
// SINGLE authoritative writer for navigation state. Only an accepted fix may
// update STATE.userLat/Lng/Acc, NAV.lastPos, the user marker, banner, and
// route. Rejected fixes change nothing (no STATE poisoning, no marker move,
// no route redraw). Stale-session callbacks pass a captured epoch and are
// dropped when it no longer matches NAV.epoch (see openInAppNav /
// startNavWatch / clearNavRoute).
function adoptNavFix(p, epoch, fitView) {
  try {
    if (epoch !== undefined && epoch !== null && epoch !== NAV.epoch) return false;
    if (!NAV.dest || NAV.simulated) return false;
    if (!shouldAdoptFix(p)) return false; // includes absolute accuracy gate
    STATE.userLat = p.lat; STATE.userLng = p.lng; STATE.userAcc = p.acc;
    NAV.lastPos = { lat: p.lat, lng: p.lng, acc: p.acc };
    try { if (STATE.map) addUserMarker(p.lat, p.lng, p.acc); } catch(e) {}
    try { updateNavBanner(NAV.lastPos); } catch(e) {}
    try { drawNavRoute(!!fitView, 0); } catch(e) {}
    return true;
  } catch(_) { return false; }
}
function haversineKm(aLat, aLng, bLat, bLng) {
  try {
    const R = 6371;
    const dLat = (bLat - aLat) * Math.PI / 180;
    const dLng = (bLng - aLng) * Math.PI / 180;
    const s1 = Math.sin(dLat / 2), s2 = Math.sin(dLng / 2);
    const a = s1 * s1 + Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  } catch(_) { return Infinity; }
}

function getFreshLocation(timeoutMs = 8000) {
  return new Promise((resolve) => {
    // Use cached first, but try to get fresh for exact route
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      pos => {
        // Reject coarse fixes so a bad origin never builds a wrong route.
        // STATE is updated only when the fix also wins keep-best, so a
        // slightly-worse-but-valid fresh fix can still serve as the Google
        // Maps origin without clobbering a better cached dot.
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
        if (!isAcceptableFix(pos)) { resolve(null); return; }
        if (shouldAdoptState(p)) {
          STATE.userLat = p.lat;
          STATE.userLng = p.lng;
          STATE.userAcc = p.acc;
          if (STATE.map) addUserMarker(STATE.userLat, STATE.userLng, p.acc);
        }
        resolve(p);
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

function navigateTo(lat, lng, address) {
  // Only numeric coordinates may build an exact-map destination URL.
  const hasCoords =
    lat !== undefined && lat !== null && lat !== '' &&
    lng !== undefined && lng !== null && lng !== '' &&
    !isNaN(parseFloat(lat)) && !isNaN(parseFloat(lng)) &&
    isFinite(parseFloat(lat)) && isFinite(parseFloat(lng));

  // Open Google Maps SYNCHRONOUSLY in the click gesture. Awaiting GPS first
  // (old getFreshLocation) delayed window.open by seconds, so PC popup
  // blockers killed it and it looked dead. Cached authoritative origin only;
  // otherwise Google uses the device location itself.
  let origin = null;
  try {
    if (STATE.userLat && STATE.userLng &&
        isAuthoritativeFix({ lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc })) {
      origin = { lat: STATE.userLat, lng: STATE.userLng };
    }
  } catch(_) { origin = null; }

  let url;
  if (hasCoords) {
    const dest = `${parseFloat(lat)},${parseFloat(lng)}`;
    if (origin) {
      const orig = `${origin.lat},${origin.lng}`;
      url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(orig)}&destination=${encodeURIComponent(dest)}&travelmode=driving`;
    } else {
      // No origin – Google will use device location prompt and still show exact dest
      url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=driving`;
    }
  } else if (address) {
    const query = buildGeocodeQuery(address);
    const encoded = encodeURIComponent(query);
    if (origin) {
      const orig = `${origin.lat},${origin.lng}`;
      url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(orig)}&destination=${encoded}&travelmode=driving`;
    } else {
      url = `https://www.google.com/maps/search/?api=1&query=${encoded}`;
    }
  } else {
    showToast('No location available for navigation.', 'warning');
    return;
  }

  if (window.cordova && window.cordova.InAppBrowser) {
    cordova.InAppBrowser.open(url, '_system');
  } else {
    window.open(url, '_blank');
  }
}

/* ============================================================
   IN-APP NAVIGATION — route line on the existing Map tab.
   - Tapping "Navigate" in shop detail jumps to the Map tab and
     draws a dashed route line (user -> shop). Works offline for
     GPS math; only base-map tiles need internet.
   - Opening the Map tab directly shows NO route line.
   - Google Maps remains as an online fallback from the banner.
   ============================================================ */
const NAV = {
  dest: null,       // { lat, lng, name }
  watchId: null,
  epoch: 0,         // navigation session generation: every new session or
                    // cancellation bumps this; stale async callbacks whose
                    // captured epoch no longer matches are dropped
  lastPos: null,
  routeLine: null,
  routeDestMarker: null,
  simulated: false, // true while the clearly-labeled demo dot is active
  roadLine: null,   // solid road-following line (online only, via OSRM)
  roadAltLine: null, // light-blue alternative road (OSRM alternatives, if any)
  roadInfo: null,   // { distanceM, durationS } for the current roadLine
  roadFor: null,     // origin { lat, lng } the roadLine was fetched for
  roadFetching: false,
};

function computeBearing(aLat, aLng, bLat, bLng) {
  const toRad = d => d * Math.PI / 180;
  const toDeg = r => r * 180 / Math.PI;
  const dLng = toRad(bLng - aLng);
  const y = Math.sin(dLng) * Math.cos(toRad(bLat));
  const x = Math.cos(toRad(aLat)) * Math.sin(toRad(bLat)) -
            Math.sin(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function bearingLabel(brg) {
  const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
  return dirs[Math.round(brg / 45) % 8];
}

function formatNavDistance(km) {
  if (!isFinite(km)) return '—';
  const m = km * 1000;
  if (m < 1000) return `${Math.round(m)} m`;
  return `${km.toFixed(km < 10 ? 2 : 1)} km`;
}

// Called from the shop detail "Navigate" button: jumps to the existing
// Map tab and draws the route line there. Opening the Map tab directly
// (bottom nav) never creates a route — only this function does.
// One-shot location for navigation. Returns the best-available fix with
// valid coordinates (authoritative or provisional); callers tier it via
// adoptNavFix first, then adoptProvisionalFix. Truly invalid coordinates
// (NaN, 0,0, out of range) resolve null and never reach the UI.
// Fast-first parallel race: network/cached (1-3s) vs GPS (up to timeoutMs).
// First valid fix wins so Navigate never blocks 20s on a cold GPS lock;
// the live watch upgrades it later. Last failure kept on
// getCoarseLocation.lastErr (1=denied, 2=unavailable, 3=timeout).
async function getCoarseLocation(timeoutMs = 6000) {
  getCoarseLocation.lastErr = null;
  if (!navigator.geolocation) { getCoarseLocation.lastErr = 'unsupported'; return null; }
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    getCoarseLocation.lastErr = 'insecure';
    return null;
  }
  const once = (opts) => new Promise((res) => {
    let done = false;
    try {
      navigator.geolocation.getCurrentPosition(
        pos => {
          if (done) return; done = true;
          try {
            const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
            if (!isValidCoords(p.lat, p.lng)) { getCoarseLocation.lastErr = 'invalid'; return res(null); }
            res(p);
          } catch(e) { res(null); }
        },
        err => {
          if (done) return; done = true;
          if (getCoarseLocation.lastErr == null) getCoarseLocation.lastErr = err && err.code;
          res(null);
        },
        opts
      );
    } catch(e) { if (!done) { done = true; res(null); } }
    setTimeout(() => { if (!done) { done = true; res(null); } }, opts.timeout + 1000);
  });
  return new Promise((resolve) => {
    let settled = false, failed = 0;
    const win = (v) => { if (!settled) { settled = true; resolve(v); } };
    const fail = () => { failed++; if (failed >= 2 && !settled) { settled = true; resolve(null); } };
    once({ enableHighAccuracy: false, timeout: 8000, maximumAge: 30000 }).then(p => { if (p) win(p); else fail(); });
    once({ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }).then(p => { if (p) win(p); else fail(); });
    setTimeout(() => win(null), 16000);
  });
}

async function openInAppNav(lat, lng, name) {
  const dLat = parseFloat(lat), dLng = parseFloat(lng);
  if (!isFinite(dLat) || !isFinite(dLng)) {
    showToast('No coordinates available for navigation.', 'warning');
    return;
  }
  NAV.dest = { lat: dLat, lng: dLng, name: name || 'Shop' };
  NAV.simulated = false;
  // New navigation session: invalidate every pending callback from any
  // previous session. Both the watcher and the one-shot below capture this
  // epoch and are ignored if it goes stale.
  NAV.epoch = (NAV.epoch || 0) + 1;
  const myEpoch = NAV.epoch;
  // New destination = drop any previous road route
  try { if (NAV.roadLine) NAV.roadLine.remove(); } catch(e) {}
  try { if (NAV.roadAltLine) NAV.roadAltLine.remove(); } catch(e) {}
  NAV.roadLine = null; NAV.roadAltLine = null; NAV.roadInfo = null; NAV.roadFor = null; NAV.roadFetching = false;
  // Seed from the cache ONLY when the cached fix is itself authoritative —
  // a stale/coarse cache must not anchor the new route.
  NAV.lastPos = (STATE.userLat && STATE.userLng &&
      isAuthoritativeFix({ lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc }))
    ? { lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc }
    : null;
  try { showScreen('screen-main'); } catch(e) {}
  switchTab('map');
  // Draw immediately (authoritative cached fix or shop marker), then upgrade
  // when live GPS arrives
  updateNavBanner(NAV.lastPos);
  drawNavRoute(true, 0);
  startNavWatch();
  if (!NAV.lastPos) showToast('Getting your location...', 'primary');
  const fresh = await getCoarseLocation(9000);
  if (myEpoch !== NAV.epoch || !NAV.dest) return; // stale session / user cancelled while waiting
  if (fresh) {
    // Authoritative commit first; fall back to a labeled provisional dot so
    // weak-GPS environments still see a location instead of a blank map.
    // On full rejection STATE, marker, NAV.lastPos and route stay untouched.
    if (!adoptNavFix(fresh, myEpoch, true)) {
      if (!adoptProvisionalFix(fresh, myEpoch, true)) updateNavBanner(NAV.lastPos);
    }
  } else if (!NAV.lastPos) {
    updateNavBanner(null);
    drawNavRoute(true, 0);
    // The live watch from startNavWatch() is still running — the fix may
    // arrive seconds later. Say WHY it failed and what to do, no reopen needed.
    const code = getCoarseLocation.lastErr;
    if (code === 1) {
      showToast('Location permission denied. Allow location + Precise ON, then tap refresh.', 'warning');
    } else if (code === 'insecure') {
      showToast('Location blocked: open the app via HTTPS or localhost.', 'warning');
    } else if (code === 'unsupported') {
      showToast('Geolocation not supported on this device.', 'warning');
    } else {
      showToast('Still waiting for GPS — watch is trying. Go outdoors, turn Precise ON, tap refresh.', 'warning');
    }
  }
}

// Backwards-compat alias (old guide screen removed) — clears the route.
function closeInAppNav() {
  clearNavRoute();
  try { showScreen('screen-main'); } catch(e) {}
}

// Remove the route line and banner. Map returns to its normal
// browse state with no route.
function clearNavRoute() {
  // Invalidate all pending location callbacks first so nothing stale can
  // resurrect this session after it is torn down.
  NAV.epoch = (NAV.epoch || 0) + 1;
  NAV.dest = null;
  NAV.lastPos = null;
  NAV.simulated = false;
  try { if (NAV.roadLine) NAV.roadLine.remove(); } catch(e) {}
  try { if (NAV.roadAltLine) NAV.roadAltLine.remove(); } catch(e) {}
  NAV.roadLine = null; NAV.roadAltLine = null; NAV.roadInfo = null; NAV.roadFor = null; NAV.roadFetching = false;
  stopNavWatch();
  try { if (NAV.routeLine) NAV.routeLine.remove(); } catch(e) {}
  try { if (NAV.routeDestMarker) NAV.routeDestMarker.remove(); } catch(e) {}
  NAV.routeLine = null;
  NAV.routeDestMarker = null;
  const banner = document.getElementById('navRouteBanner');
  if (banner) { banner.classList.add('d-none'); banner.classList.remove('unreliable'); }
}

function startNavWatch() {
  stopNavWatch();
  const myEpoch = NAV.epoch || 0;
  // Seed with last known fix so the route shows instantly — but only an
  // authoritative cached fix may seed the route.
  if (STATE.userLat && STATE.userLng &&
      isAuthoritativeFix({ lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc })) {
    NAV.lastPos = { lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc };
    updateNavBanner(NAV.lastPos);
    drawNavRoute();
  }
  if (!navigator.geolocation) {
    updateNavBanner(NAV.lastPos);
    return;
  }
  try {
    NAV.watchId = navigator.geolocation.watchPosition(
      pos => {
        if (myEpoch !== NAV.epoch || !NAV.dest) return; // stale session / cancelled
        if (NAV.simulated) return; // demo dot stays put until toggled off
        // Authoritative fixes commit fully; anything weaker becomes at most an
        // explicitly-labeled provisional (approximate) dot — never silent.
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
        if (!adoptNavFix(p, myEpoch, false)) adoptProvisionalFix(p, myEpoch, false);
      },
      (err) => {
        if (err && err.code === 1) {
          showToast('Location permission denied. Allow location access and try again.', 'warning');
        }
        updateNavBanner(NAV.lastPos);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  } catch(e) {}
}

function stopNavWatch() {
  if (NAV.watchId !== null && navigator.geolocation) {
    try { navigator.geolocation.clearWatch(NAV.watchId); } catch(e) {}
  }
  NAV.watchId = null;
}

function refreshNavGps() {
  if (!NAV.dest) return;
  const myEpoch = NAV.epoch || 0;
  showToast('Getting fresh GPS location... Go outdoors for best accuracy.', 'primary');
  updateNavBanner(NAV.lastPos, true);
  getCoarseLocation(20000).then(fresh => {
    if (myEpoch !== NAV.epoch || !NAV.dest) return; // stale session / cancelled
    if (fresh) {
      if (adoptNavFix(fresh, myEpoch, true)) {
        const accMsg = (fresh.acc != null) ? ` (±${Math.round(fresh.acc)}m)` : '';
        showToast(`Location updated${accMsg}.`, 'success');
      } else if (adoptProvisionalFix(fresh, myEpoch, true)) {
        const accMsg = (fresh.acc != null && isFinite(fresh.acc))
          ? ` (±${fresh.acc >= 1000 ? (fresh.acc / 1000).toFixed(1) + 'km' : Math.round(fresh.acc) + 'm'})` : '';
        showToast(`Approximate location${accMsg} — go outdoors for accurate GPS.`, 'warning');
      } else {
        updateNavBanner(NAV.lastPos);
        showToast('New fix was worse — keeping your current dot.', 'warning');
      }
    } else {
      updateNavBanner(NAV.lastPos);
      showToast('Still no GPS fix. Turn on Location / go outdoors, then retry.', 'warning');
    }
  });
}

// Updates the route banner text (shop name + live distance/direction + GPS accuracy).
function updateNavBanner(pos, refreshing = false) {
  if (!NAV.dest) return;
  const banner = document.getElementById('navRouteBanner');
  const title = document.getElementById('navRouteTitle');
  const sub = document.getElementById('navRouteSub');
  if (banner) banner.classList.remove('d-none');
  if (!pos) {
    if (title) title.textContent = refreshing ? 'Refreshing GPS...' : `Navigating to ${NAV.dest.name}`;
    if (sub) sub.textContent = 'Waiting for GPS signal... Turn on Location and go outdoors.';
    return;
  }
  const simBtn = document.getElementById('navSimBtn');
  if (simBtn) simBtn.classList.toggle('active', !!(pos && pos.sim));
  // Clearly-labeled demo mode for testing on PC/emulator (no GPS there).
  if (pos && pos.sim) {
    const km = haversineKm(pos.lat, pos.lng, NAV.dest.lat, NAV.dest.lng);
    const brg = computeBearing(pos.lat, pos.lng, NAV.dest.lat, NAV.dest.lng);
    if (banner) banner.classList.remove('unreliable');
    if (title) title.textContent = `${formatNavDistance(km)} to ${NAV.dest.name} (SIMULATED)`;
    if (sub) sub.textContent = `Demo dot ~600m away — Head ${bearingLabel(brg)} (${Math.round(brg)}°). Toggle flask icon for live GPS.`;
    return;
  }
  const km = haversineKm(pos.lat, pos.lng, NAV.dest.lat, NAV.dest.lng);
  const brg = computeBearing(pos.lat, pos.lng, NAV.dest.lat, NAV.dest.lng);
  const acc = (pos.acc != null && isFinite(pos.acc)) ? pos.acc : null;
  // A desktop browser has no GPS — its fix can be 100+ km off with ±10km
  // uncertainty. Flag it loudly instead of presenting it as truth.
  const unreliable = (acc != null && acc > 1000) || !!pos.prov;
  if (banner) banner.classList.toggle('unreliable', unreliable);
  const accNote = (acc == null)
    ? ''
    : (acc <= 50 ? ` · GPS ±${Math.round(acc)}m`
      : (acc <= 1000 ? ` · GPS ±${Math.round(acc)}m (weak — go outdoors)`
        : ` · GPS ±${(acc / 1000).toFixed(acc >= 10000 ? 0 : 1)}km (unreliable)`));
  // Prefer the road distance/time when a fresh road route is available
  const roadValid = NAV.roadInfo && NAV.roadFor &&
    (haversineKm(pos.lat, pos.lng, NAV.roadFor.lat, NAV.roadFor.lng) * 1000 < 150);
  if (title) {
    title.textContent = roadValid
      ? `${formatRoadDistance(NAV.roadInfo.distanceM)} by road to ${NAV.dest.name}`
      : `${formatNavDistance(km)} to ${NAV.dest.name}`;
  }
  // Raw browser fix, always visible: one screenshot settles whether the
  // browser or the app is wrong. Compare with your true 11.269322, 123.723572.
  const rawNote = ` · raw ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
  if (sub) {
    if (unreliable) {
      sub.textContent = `Unreliable location — desktop browsers have no GPS. Test on a real phone outdoors.${rawNote}`;
    } else if (km * 1000 < 50) {
      sub.textContent = `You have arrived — look for the shop signage.${accNote}${rawNote}`;
    } else {
      const driveNote = roadValid ? ` · ${formatDriveTime(NAV.roadInfo.durationS)} drive` : '';
      sub.textContent = `Head ${bearingLabel(brg)} (${Math.round(brg)}°)${driveNote}${accNote}${rawNote}`;
    }
  }
}

function formatRoadDistance(m) {
  if (!isFinite(m)) return '—';
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

function formatDriveTime(s) {
  if (!isFinite(s)) return '';
  if (s < 60) return '~1 min';
  const min = Math.round(s / 60);
  if (min < 60) return `~${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `~${h}h ${m}m` : `~${h}h`;
}

// Demo/testing helper: desktop browsers and emulators have no real GPS,
// and indoor tests get coarse fixes. This drops a clearly-labeled
// SIMULATED user dot ~600m from the shop so the whole route UI (banner,
// distance, direction, line) can be tested anywhere — including during an
// indoor thesis defense. The banner always says SIMULATED; toggling off
// resumes live GPS. Never used silently.
function toggleSimLocation() {
  if (!NAV.dest) return;
  if (NAV.simulated) {
    NAV.simulated = false;
    // Leaving sim mode starts a fresh live session: stale sim-era callbacks
    // must not leak in, and only an authoritative cache may reseed the dot.
    NAV.epoch = (NAV.epoch || 0) + 1;
    NAV.lastPos = (STATE.userLat && STATE.userLng &&
        isAuthoritativeFix({ lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc }))
      ? { lat: STATE.userLat, lng: STATE.userLng, acc: STATE.userAcc }
      : null;
    showToast('Simulated location off — back to live GPS.', 'primary');
    startNavWatch();
    updateNavBanner(NAV.lastPos);
    drawNavRoute(true, 0);
    return;
  }
  stopNavWatch();
  NAV.simulated = true;
  const sim = { lat: NAV.dest.lat - 0.0045, lng: NAV.dest.lng - 0.0045, acc: 20, sim: true };
  NAV.lastPos = sim;
  try { if (STATE.map) addUserMarker(sim.lat, sim.lng, sim.acc); } catch(e) {}
  updateNavBanner(sim);
  drawNavRoute(true, 0);
  showToast('SIMULATED location placed near the shop (for testing only).', 'warning');
}

// Draws the route on the MAIN map.
// - Online: tries a SOLID road-following route (free OSRM service, no key).
// - Offline / road lookup fails: keeps the DASHED straight guide line, which
//   needs no internet (pure GPS math). Either way the banner stays live.
// No destination = no line, so plain map browsing stays clean.
// Retries if the map is not ready yet (first-open race with initMap).
function drawNavRoute(fitView = true, _retry = 0) {
  if (!NAV.dest) return;
  if (!STATE.map || typeof L === 'undefined') {
    if (_retry < 6) setTimeout(() => drawNavRoute(fitView, _retry + 1), 500);
    else showToast('Map is still loading. Reopen Navigate.', 'warning');
    return;
  }
  try {
    // No extra blue destination pin: the shop's own marker already marks the
    // destination. The old default Leaflet pin only covered shop pins 9/1.
    if (NAV.routeDestMarker) { try { NAV.routeDestMarker.remove(); } catch(e) {} NAV.routeDestMarker = null; }
    const destLatLng = [NAV.dest.lat, NAV.dest.lng];
    if (NAV.lastPos) {
      const roadFresh = NAV.roadLine && NAV.roadFor &&
        (haversineKm(NAV.lastPos.lat, NAV.lastPos.lng, NAV.roadFor.lat, NAV.roadFor.lng) * 1000 < 500);
      if (!roadFresh) {
        // Solid-first: try the road route before showing any straight line.
        // The straight fallback waits 3.5s (far 196km OSRM takes 2-3s), so
        // solid + light-blue land first with no straight-line flash. Offline
        // / OSRM fail still falls back to straight after the wait.
        if (NAV.routeLine) { try { NAV.routeLine.remove(); } catch(e) {} NAV.routeLine = null; }
        if (NAV.roadLine) { try { NAV.roadLine.remove(); } catch(e) {} NAV.roadLine = null; NAV.roadInfo = null; }
        if (NAV.roadAltLine) { try { NAV.roadAltLine.remove(); } catch(e) {} NAV.roadAltLine = null; }
        const myDest = NAV.dest;
        const myEpoch = NAV.epoch || 0;
        try { fetchRoadRoute(); } catch(_) {}
        setTimeout(() => {
          try {
            if (!NAV.dest || NAV.dest !== myDest) return;
            if ((NAV.epoch || 0) !== myEpoch) return;
            if (!STATE.map || typeof L === 'undefined') return;
            if (NAV.roadLine) return; // solid won — no straight fallback
            if (!NAV.lastPos) return;
            if (NAV.routeLine) return;
            const pts = [[NAV.lastPos.lat, NAV.lastPos.lng], [NAV.dest.lat, NAV.dest.lng]];
            NAV.routeLine = L.polyline(pts, { color: '#0057D8', weight: 5, dashArray: '10 8' }).addTo(STATE.map);
            if (fitView) {
              try { STATE.map.fitBounds(L.latLngBounds(pts).pad(0.35), { maxZoom: 16 }); } catch(e) {}
            }
          } catch(_) {}
        }, 3500);
        if (fitView) {
          try { STATE.map.setView(destLatLng, 14); } catch(e) {}
        }
      } else if (fitView) {
        try { STATE.map.fitBounds(NAV.roadLine.getBounds().pad(0.25), { maxZoom: 16 }); } catch(e) {}
      }
    } else if (fitView) {
      try { STATE.map.setView(destLatLng, 16); } catch(e) {}
    }
  } catch(e) { console.warn('drawNavRoute failed:', e); }
}

// Upgrades the dashed straight line to a solid road-following route using
// the free OSRM demo service (no API key). Only runs when online; any
// failure silently keeps the dashed offline guide.
async function fetchRoadRoute() {
  if (!NAV.dest || !NAV.lastPos || !STATE.map || typeof L === 'undefined') return;
  // Build the SOLID road-following line from any measured fix (authoritative
  // GPS or approximate network). The banner already flags coarse origins as
  // unreliable with raw coords, so a wrong OS origin is visible, not silent.
  // Invalid coords (0,0 / NaN) never reach here: callers tier via
  // adoptNavFix / adoptProvisionalFix which both require isValidCoords.
  if (!isValidCoords(NAV.lastPos.lat, NAV.lastPos.lng)) {
    try { console.log('[Nav] no road: invalid coords'); } catch(_) {}
    return;
  }
  if (navigator.onLine === false || NAV.roadFetching) return;
  const o = { lat: NAV.lastPos.lat, lng: NAV.lastPos.lng };
  const d = NAV.dest;
  try {
    NAV.roadFetching = true;
    const url = `https://router.project-osrm.org/route/v1/driving/${o.lng},${o.lat};${d.lng},${d.lat}?overview=full&geometries=geojson&alternatives=true`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => { try { ctrl.abort(); } catch(e) {} }, 12000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) { try { console.warn('[Nav] OSRM http', res.status); } catch(_) {} return; }
    const data = await res.json();
    if (!NAV.dest || !STATE.map || typeof L === 'undefined') return; // user cancelled meanwhile
    const routes = data && data.routes;
    const route = routes && routes[0];
    const coords = route && route.geometry && route.geometry.coordinates;
    if (!data || data.code !== 'Ok' || !coords || coords.length < 2) {
      try { console.warn('[Nav] OSRM no route:', data && data.code); } catch(_) {}
      return;
    }
    // Light blue = possible road to the store: only a real OSRM alternative
    // road (routes[1]). No straight-line fallback — if OSRM has no 2nd road,
    // only the dark-blue main road shows.
    try { if (NAV.roadAltLine) { NAV.roadAltLine.remove(); } } catch(_) {}
    NAV.roadAltLine = null;
    try {
      const alt = routes[1];
      const altCoords = alt && alt.geometry && alt.geometry.coordinates;
      if (altCoords && altCoords.length >= 2) {
        const altLatLngs = altCoords.map(c => [c[1], c[0]]);
        // Wider + underneath: shared segments show as light-blue halo around
        // dark main, split segments show full light-blue possible road.
        NAV.roadAltLine = L.polyline(altLatLngs, { color: '#7AB8FF', weight: 9, opacity: 0.9 }).addTo(STATE.map);
      }
    } catch(_) {}
    const latLngs = coords.map(c => [c[1], c[0]]);
    NAV.roadLine = L.polyline(latLngs, { color: '#0057D8', weight: 5 }).addTo(STATE.map);
    if (NAV.routeLine) { try { NAV.routeLine.remove(); } catch(e) {} NAV.routeLine = null; }
    NAV.roadFor = o;
    NAV.roadInfo = { distanceM: route.distance, durationS: route.duration };
    updateNavBanner(NAV.lastPos);
    try {
      if (NAV.roadAltLine) STATE.map.fitBounds(L.latLngBounds(latLngs.concat(NAV.roadAltLine.getLatLngs())).pad(0.25), { maxZoom: 16 });
      else STATE.map.fitBounds(NAV.roadLine.getBounds().pad(0.25), { maxZoom: 16 });
    } catch(e) {}
  } catch(e) {
    // Offline / OSRM busy — dashed straight guide stays. Nothing to show.
  } finally {
    NAV.roadFetching = false;
  }
}

function openNavInGoogleMaps() {
  if (!NAV.dest) return;
  navigateTo(NAV.dest.lat, NAV.dest.lng, '');
}

function initMap() {
  if (typeof L === 'undefined') {
    console.warn('Leaflet not loaded - map offline. Will retry.');
    const el = document.getElementById('leafletMap');
    if (el && !el.querySelector('.map-offline-msg')) {
      el.innerHTML = '<div class="map-offline-msg" style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:var(--text-muted);padding:20px;text-align:center;"><i class="bi bi-wifi-off" style="font-size:32px;margin-bottom:8px;"></i><b>Map offline</b><small>Leaflet failed to load. Check internet and reopen Map tab.</small><button onclick="location.reload()" style="margin-top:12px;padding:8px 16px;border-radius:10px;border:1px solid var(--border);background:#fff;font-weight:700;">Retry</button></div>';
    }
    return;
  }
  if (STATE.mapInitialized) {
    // Map already exists — redraw the dot if we have coords (addUserMarker
    // replaces any stale layer), otherwise retry location so granting
    // permission after the first prompt still produces a blue dot.
    try {
      if (STATE.userLat != null && STATE.userLng != null) {
        if (STATE.map) addUserMarker(STATE.userLat, STATE.userLng, STATE.userAcc);
      } else {
        requestUserLocation();
      }
    } catch(_) {}
    refreshMapMarkers();
    setTimeout(() => { try { if (STATE.map) STATE.map.invalidateSize(); } catch(e) {} }, 150);
    return;
  }

  const mapEl = document.getElementById('leafletMap');
  if (!mapEl) return;

  try {
    const map = L.map('leafletMap', {
      center: [11.295, 123.738],
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
      zoomSnap: 0.5,
      worldCopyJump: true,
    });
    map.attributionControl.setPrefix(false);

    const hot = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors, Tiles style by HOT, Hosted by OSM France',
      subdomains: 'abc',
      maxZoom: 19,
    });
    const esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
      maxZoom: 19,
    });
    hot.addTo(map);

    // Auto-fallback to Esri if HOT tiles fail (offline/blocked) — no key needed either way
    let _tileErrs = 0, _fellBack = false;
    map.on('tileerror', () => {
      _tileErrs++;
      if (!_fellBack && _tileErrs > 6) {
        _fellBack = true;
        try { map.removeLayer(hot); esri.addTo(map); } catch(e) {}
      }
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    try { L.control.scale({ position: 'bottomright', imperial: false }).addTo(map); } catch(e) {}

    STATE.map = map;
    STATE.mapInitialized = true;

    setTimeout(() => { try { if (STATE.map) STATE.map.invalidateSize(); } catch(e) {} }, 200);

    if (STATE.userLat && STATE.userLng) {
      addUserMarker(STATE.userLat, STATE.userLng, STATE.userAcc);
    } else {
      requestUserLocation();
    }

    refreshMapMarkers();
  } catch(e) {
    console.error('initMap failed:', e);
    showToast('Map failed to initialize. Try again.', 'danger');
  }
}

function refreshMapMarkers() {
  if (!STATE.map || typeof L === 'undefined') return;

  try {
    if (STATE._shopMarkers) {
      STATE._shopMarkers.forEach(m => { try { m.remove(); } catch(e) {} });
    }
  } catch(e) {}
  STATE._shopMarkers = [];

  let shops = [];
  try { shops = getShops(); } catch(e) { shops = []; }
  const q = (STATE.mapSearchQuery || '').toLowerCase();

  // Map is independent - always counts all shops (only map search filters pins)
  let knownLocated = 0;
  try { knownLocated = shops.filter(s => { try { return !!getResolvedLocation(s); } catch(e) { return false; } }).length; } catch(e) {}
  try { updateMapStatus(shops.length, knownLocated); } catch(e) {}

  // Use async IIFE - always resolved so offline never hangs
  (async () => {
    try {
      await ensureShopCoordinates(shops);
    } catch(e) { console.warn('ensureShopCoordinates failed:', e); }

    let idx = 0;
    const located = [];
    try {
      shops.forEach(shop => {
        let loc = null;
        try { loc = getResolvedLocation(shop); } catch(e) { return; }
        if (!loc) return;
        const brgy = getShopBarangay(shop);
        // Map ignores Home barangay/category filters - only map search (q) filters pins
        const matchSearch = !q ||
          shop.name.toLowerCase().includes(q) ||
          shop.category.toLowerCase().includes(q) ||
          brgy.toLowerCase().includes(q) ||
          (shop.address && shop.address.toLowerCase().includes(q));
        if (!matchSearch) return;
        located.push(shop);
        idx++;
        const color  = getCatColor(shop.category);
        const icon   = getCatIcon(shop.category);
        let marker = null;
        try { marker = createCustomMarker(loc.lat, loc.lng, color, icon, shop, idx); } catch(e) { console.warn('marker failed', e); return; }
        try { marker.addTo(STATE.map); STATE._shopMarkers.push(marker); } catch(e) {}
      });
    } catch(e) { console.error('refreshMapMarkers loop failed:', e); }

    try { updateMapStatus(shops.length, located.length); } catch(e) {}

    if (STATE._shopMarkers.length > 0) {
      // While navigating, the route controls the view — shop refresh must
      // never steal it back to the shops frame and hide the route line.
      if (NAV.dest) return;
      try {
        const group = L.featureGroup(STATE._shopMarkers);
        const frame = group.getBounds().pad(0.18);
        // Include the user dot in auto-framing only when it is plausibly near
        // the shops — a far-away/stale fix must never zoom the map out to the
        // whole region. The dot itself is still drawn (see addUserMarker).
        if (STATE.userLat && STATE.userLng) {
          try {
            const c = frame.getCenter();
            if (haversineKm(c.lat, c.lng, STATE.userLat, STATE.userLng) <= MAX_USER_FIT_KM) {
              frame.extend([STATE.userLat, STATE.userLng]);
            }
          } catch(_) {}
        }
        STATE.map.fitBounds(frame, { maxZoom: 15, animate: true });
      } catch(e) {}
    }
  })().catch(e => console.error('refreshMapMarkers async error:', e));
}

// Best available coordinates for a shop marker:
// 1. Explicit lat/lng on the shop record (admin-entered or manually picked)
// 2. Geocode cache (successful Nominatim results from earlier runs)
function getResolvedLocation(shop) {
  const explicit = getDisplayCoords(shop);
  if (explicit) return explicit;
  if (shop.id && shop.address) {
    const cached = getCachedCoordinates(shop.id, shop.address);
    if (cached) return { lat: cached.lat, lng: cached.lng, exact: false };
  }
  return null;
}

function updateMapStatus(totalShops, locatedCount) {
  const needCount = totalShops - locatedCount;
  const totalEl  = document.getElementById('mapShopTotal');
  const locEl    = document.getElementById('mapLocatedCount');
  const needEl   = document.getElementById('mapNeedCount');
  const badge    = document.getElementById('mapNeedBadge');
  if (totalEl) totalEl.textContent = `${totalShops} Shop${totalShops !== 1 ? 's' : ''}`;
  if (locEl)   locEl.textContent   = `${locatedCount} Located`;
  if (needEl)  needEl.textContent  = `${needCount} Need Location`;
  if (badge) {
    badge.textContent = needCount;
    badge.classList.toggle('done', needCount === 0);
  }
}

function renderNeedLocationPanel(needShops) {
  const listEl = document.getElementById('mapNeedLocList');
  if (!listEl) return;

  if (!needShops.length) {
    listEl.innerHTML = `<div class="map-panel-empty">
      <i class="bi bi-check-circle-fill"></i>
      All shops are located on the map.
    </div>`;
    return;
  }

  const rows = needShops.map(shop => `
    <div class="needloc-item">
      <div class="needloc-info">
        <div class="needloc-name">${escapeHtml(shop.name)} <span style="color:var(--primary);font-weight:700;font-size:10px;">· Brgy. ${escapeHtml(getShopBarangay(shop))}</span></div>
        <div class="needloc-sub">
          ${escapeHtml(shop.address || (shop.municipality + ', Cebu'))}
          ${shop.plusCode ? `<span class="needloc-plus"> · Plus Code ${escapeHtml(shop.plusCode)}</span>` : ''}
        </div>
      </div>
      ${STATE.isAdmin
        ? `<button class="needloc-btn" onclick="openPickLocation('${shop.id}')">
             <i class="bi bi-pin-map-fill"></i> Set Location
           </button>`
        : `<button class="needloc-btn located" disabled>
             <i class="bi bi-people-fill"></i> Admin
           </button>`}
    </div>`).join('');

  listEl.innerHTML = rows;
}

/* ============================================================ MANUAL LOCATION PICKER */
let _pickMap = null;
let _pickMarker = null;
let _pickLatLng = null;
let _pickShopId = null;

function openPickLocation(id) {
  const shops = getShops();
  const shop  = shops.find(s => s.id === id);
  if (!shop) return;
  if (!STATE.isAdmin) {
    showToast('Admin login is required to set a location.', 'warning');
    return;
  }

  _pickShopId = id;
  _pickLatLng = null;

  document.getElementById('pickShopName').textContent = shop.name;
  document.getElementById('pickShopMeta').textContent =
    (shop.address || (shop.municipality + ', Cebu')) + (shop.plusCode ? ` · Plus Code ${shop.plusCode}` : '');
  document.getElementById('pickCoords').classList.remove('visible');
  document.getElementById('pickStatus').classList.add('d-none');

  // Destroy any previous pick map instance so we can rebuild on show
  if (_pickMap) {
    _pickMap.remove();
    _pickMap = null;
    _pickMarker = null;
  }

  const modalEl = document.getElementById('pickLocationModal');
  safeModalShow(modalEl);

  // Leaflet needs the fully-visible modal box to size the map correctly
  setTimeout(() => initPickMap(), 350);
}

function initPickMap() {
  const el = document.getElementById('pickMap');
  if (!el || typeof L === 'undefined') return;

  // Center on Madridejos town so the admin finds the area fast; the actual pin
  // is only created from the admin's explicit tap (never auto-assigned).
  const startLat = 11.2959;
  const startLng = 123.7383;

  _pickMap = L.map(el, {
    center: [startLat, startLng],
    zoom: 16,
    zoomControl: false,
  });
  _pickMap.attributionControl.setPrefix(false);

  L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors, Tiles style by HOT, Hosted by OSM France',
    subdomains: 'abc',
    maxZoom: 19,
  }).addTo(_pickMap);
  L.control.zoom({ position: 'bottomright' }).addTo(_pickMap);

  _pickMap.on('click', function(e) {
    placePickPin(e.latlng.lat, e.latlng.lng);
  });

  setTimeout(() => { if (_pickMap) _pickMap.invalidateSize(); }, 250);
}

function placePickPin(lat, lng) {
  _pickLatLng = { lat, lng };

  const customIcon = L.divIcon({
    html: `<div style="
      width:22px;height:22px;
      background:#0057D8;
      border:3px solid #fff;
      border-radius:50% 50% 50% 0;
      transform:rotate(-45deg);
      box-shadow:0 3px 12px rgba(0,0,0,0.3);
    "></div>`,
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 22],
  });

  if (!_pickMarker) {
    _pickMarker = L.marker([lat, lng], { icon: customIcon, draggable: true }).addTo(_pickMap);
    _pickMarker.on('dragend', e => {
      const ll = e.target.getLatLng();
      placePickPin(ll.lat, ll.lng);
    });
  } else {
    _pickMarker.setLatLng([lat, lng]);
  }

  const coordsEl = document.getElementById('pickCoords');
  if (coordsEl) {
    coordsEl.innerHTML = `<i class="bi bi-pin-map-fill"></i> Selected: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    coordsEl.classList.add('visible');
  }
}

function useMyLocationForPick() {
  const statusEl = document.getElementById('pickStatus');
  statusEl.textContent = 'Getting GPS location...';
  statusEl.className = 'gps-status';
  statusEl.classList.remove('d-none');

  if (!navigator.geolocation) {
    statusEl.textContent = 'Geolocation not supported on this device.';
    statusEl.classList.add('error');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      statusEl.textContent = `Location found: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
      statusEl.className = 'gps-status';
      placePickPin(lat, lng);
      if (_pickMap) _pickMap.setView([lat, lng], 17);
    },
    err => {
      statusEl.textContent = 'Unable to get location. Tap the map instead.';
      statusEl.className = 'gps-status error';
    },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
  );
}

function confirmPickedLocation() {
  if (!_pickShopId) return;
  if (!_pickLatLng) {
    showToast('Tap the map (or use My Location) to set the pin first.', 'warning');
    return;
  }

  const shops = getShops();
  const shop  = shops.find(s => s.id === _pickShopId);
  if (!shop) return;

  // Explicitly save the manually-picked coordinates onto the shop record.
  shop.lat = String(_pickLatLng.lat.toFixed(6));
  shop.lng = String(_pickLatLng.lng.toFixed(6));
  shop.latlngSource = 'manual';
  shop.latlngSetAt = Date.now();

  const saved = saveShops(shops);
  if (saved === false) return;

  // Cleanup the picker
  if (_pickMap) { try { _pickMap.remove(); } catch(e) {} _pickMap = null; _pickMarker = null; }
  const modalEl = document.getElementById('pickLocationModal');
  safeModalHide(modalEl);

  showToast(`Location saved for ${shop.name} ✓`, 'success');
  renderShopList();
  if (STATE.mapInitialized) refreshMapMarkers();
}

function createCustomMarker(lat, lng, color, iconClass, shop, num) {
  const markerHtml = `
    <div style="position:relative;width:44px;height:54px;filter:drop-shadow(0 6px 10px rgba(15,23,42,0.30));animation:mapPinDrop .35s ease both;">
      <div style="
        width:42px;height:42px;
        background:linear-gradient(135deg,${color},${color}CC);
        border-radius:50% 50% 50% 4px;
        transform:rotate(-45deg);
        border:3px solid #fff;
        display:flex;align-items:center;justify-content:center;
      ">
        <i class="${iconClass}" style="transform:rotate(45deg);font-size:15px;color:#fff;"></i>
      </div>
      <div style="
        position:absolute;top:-7px;right:-7px;
        background:#fff;color:${color};
        font-size:10px;font-weight:900;
        min-width:21px;height:21px;padding:0 4px;
        border-radius:11px;
        display:flex;align-items:center;justify-content:center;
        border:2px solid ${color};
        box-shadow:0 2px 8px rgba(15,23,42,0.22);
        line-height:1;
      ">${num}</div>
    </div>
  `;

  const customIcon = L.divIcon({
    html: markerHtml,
    className: '',
    iconSize: [44, 54],
    iconAnchor: [22, 54],
    popupAnchor: [0, -56],
  });

  const marker = L.marker([lat, lng], { icon: customIcon });

  const noImgHtml = `
    <div style="
      width:100%;height:100%;
      background:linear-gradient(135deg,${color}22,${color}44);
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      gap:6px;border-radius:8px;
    ">
      <i class="${iconClass}" style="font-size:32px;color:${color};"></i>
      <span style="font-size:10px;font-weight:700;color:${color};opacity:0.8;">No Photo</span>
    </div>`;

  const imgHtml = shop.image
    ? `<img src="${shop.image}" style="width:100%;height:100%;object-fit:cover;border-radius:8px;" />`
    : noImgHtml;

  const phoneRow = shop.phone
    ? `<div class="popup-phone">
        <i class="bi bi-telephone-fill" style="color:var(--success)"></i>
        <a href="tel:${escapeHtml(shop.phone)}" style="color:var(--success);font-weight:700;text-decoration:none;">${escapeHtml(shop.phone)}</a>
       </div>`
    : '';

  const addrRow = shop.address
    ? `<div class="popup-addr"><i class="bi bi-geo-alt-fill"></i><span>${escapeHtml(shop.address)}</span></div>`
    : '';

  // Markers are only created with valid resolved coordinates, so lat/lng are
  // always numbers here — safe to pass straight to Google Maps navigation.
  const popupHtml = `
    <div class="map-popup">
      <div class="popup-num">#${num} &nbsp;<span style="color:var(--text-muted);font-weight:600;">Brgy. ${escapeHtml(getShopBarangay(shop))}</span> ${shop.latlngSource === 'manual' ? '&nbsp;<span class="pick-saved-tag">Manual</span>' : ''}</div>
      <div class="popup-img">${imgHtml}</div>
      <div class="popup-name">${escapeHtml(shop.name)}</div>
      <div class="popup-meta">
        <i class="${iconClass}" style="color:${color}"></i> ${escapeHtml(shop.category)} &nbsp;
        ${shop.status ? `<span style="color:${shop.status === 'Open' ? '#00B894' : '#E03E3E'};font-weight:700;">${escapeHtml(shop.status)}</span>` : ''}
      </div>
      ${addrRow}
      ${shop.price ? `<div class="popup-price"><i class="bi bi-tag-fill"></i> ${escapeHtml(shop.price)}</div>` : ''}
      ${phoneRow}
      <div class="popup-actions">
        <button class="popup-btn primary" onclick="openDetail('${shop.id}')">
          <i class="bi bi-eye-fill"></i> Details
        </button>
      </div>
    </div>
  `;

  marker.bindPopup(popupHtml, { maxWidth: 240, minWidth: 200 });
  return marker;
}

function addUserMarker(lat, lng, acc) {
  if (!STATE.map) return;
  if (STATE.userMarker) { try { STATE.userMarker.remove(); } catch(e) {} STATE.userMarker = null; }
  if (STATE.userAccuracyCircle) { try { STATE.userAccuracyCircle.remove(); } catch(e) {} STATE.userAccuracyCircle = null; }

  const accNum = (acc != null && isFinite(acc) && acc > 0) ? acc : null;
  const isCoarse = !(accNum != null && accNum <= MAX_GPS_ACCURACY_M);
  // Accuracy circle so users can SEE uncertainty (e.g. ±1500m network fix
  // vs ±15m GPS fix). Capped so a bad fix never whites out the map. The
  // popup always shows the TRUE value so a far-off dot is explainable.
  if (accNum != null) {
    try {
      STATE.userAccuracyCircle = L.circle([lat, lng], {
        radius: Math.min(accNum, 50000),
        color: isCoarse ? '#E8930C' : '#0057D8', weight: 1, opacity: 0.5,
        fillColor: isCoarse ? '#E8930C' : '#0057D8', fillOpacity: 0.12,
      }).addTo(STATE.map);
    } catch(e) {}
  }

  const userIcon = L.divIcon({
    html: `<div style="
      width:18px;height:18px;
      background:#0057D8;
      border:3px solid #fff;
      border-radius:50%;
      box-shadow:0 0 0 4px ${isCoarse ? 'rgba(232,147,12,0.45)' : 'rgba(0,87,216,0.25)'};
    "></div>`,
    className: '',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

  const accLabel = accNum != null
    ? (accNum >= 1000 ? `±${(accNum / 1000).toFixed(1)}km accuracy` : `±${Math.round(accNum)}m accuracy`)
    : 'no accuracy reported';
  STATE.userMarker = L.marker([lat, lng], { icon: userIcon })
    .addTo(STATE.map)
    .bindPopup(`<b>Your Location${isCoarse ? ' (approximate)' : ''}</b><br/><small>${accLabel}${isCoarse ? ' — waiting for GPS lock' : ''}</small>`);
}

// Persistent live-dot watch: keeps the blue dot tracking the real device
// while the map is alive. Pauses during active navigation (NAV owns STATE
// then). Any fix passing shouldAdoptDisplay updates STATE + marker, so a
// later accurate GPS lock automatically replaces an early coarse fix.
function ensureLocationWatch() {
  try {
    if (STATE._locWatchId != null) return;
    if (!navigator.geolocation || !navigator.geolocation.watchPosition) return;
    STATE._locWatchId = navigator.geolocation.watchPosition(
      wpos => {
        try {
          if (NAV.dest) return;
          if (!wpos || !wpos.coords) return;
          const wacc = wpos.coords.accuracy;
          const wp = {
            lat: wpos.coords.latitude,
            lng: wpos.coords.longitude,
            acc: (typeof wacc === 'number' && isFinite(wacc) && wacc > 0) ? wacc : null,
          };
          if (!isValidCoords(wp.lat, wp.lng)) return;
          if (!shouldAdoptDisplay(wp)) return;
          const prevAcc = (STATE.userAcc != null && isFinite(STATE.userAcc)) ? STATE.userAcc : Infinity;
          const nextAcc = (wp.acc != null && isFinite(wp.acc)) ? wp.acc : Infinity;
          STATE.userLat = wp.lat; STATE.userLng = wp.lng; STATE.userAcc = wp.acc;
          if (STATE.map) addUserMarker(STATE.userLat, STATE.userLng, STATE.userAcc);
          try { renderNearby(); } catch(_) {}
          if (nextAcc + 20 < prevAcc) {
            try { console.log('[Location] live update:', wp.lat.toFixed(5), wp.lng.toFixed(5), '±' + (wp.acc == null ? 'n/a' : Math.round(wp.acc) + 'm')); } catch(_) {}
          }
        } catch(_) {}
      },
      err => {
        try { console.warn('[Location] watch failed:', err && err.code, err && err.message); } catch(_) {}
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 }
    );
  } catch(_) {}
}

function requestUserLocation() {
  if (!navigator.geolocation) {
    console.warn('[Location] geolocation not supported');
    try { showToast('Geolocation not supported on this device.', 'warning'); } catch(_) {}
    return;
  }
  // Start live tracking immediately so a one-shot GPS timeout (common
  // indoors / PC with enableHighAccuracy:true) never leaves the map with no
  // dot and no watcher. Watch delivers network fixes even when the GPS
  // one-shot times out.
  try { ensureLocationWatch(); } catch(_) {}
  // Insecure origins (plain http:// LAN) block geolocation in Chrome even
  // after Allow — flag it instead of failing silently.
  try {
    if (window.isSecureContext === false) {
      console.warn('[Location] insecure context: use HTTPS or localhost');
      try { showToast('Location blocked: open the app via HTTPS or localhost.', 'warning'); } catch(_) {}
    }
  } catch(_) {}
  // Fast-first parallel: network/cached fix lands in 1-3s for an instant dot,
  // precise GPS refines it in the background. Keep-best guarantees the late
  // accurate fix replaces the early coarse one, never the reverse.
  let fails = 0, deniedTold = false;
  const adopt = (pos, tag) => {
    try {
      // While a navigation session owns location, the watcher/one-shot own
      // STATE — the boot/map probe stays out to avoid cross-path races.
      if (NAV.dest) return;
      if (!pos || !pos.coords) return;
      const rawAcc = pos.coords.accuracy;
      const p = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        acc: (typeof rawAcc === 'number' && isFinite(rawAcc) && rawAcc > 0) ? rawAcc : null,
      };
      if (!isValidCoords(p.lat, p.lng)) {
        console.warn('[Location] invalid coords:', p.lat, p.lng);
        return;
      }
      try { console.log(`[Location] ${tag}:`, p.lat.toFixed(5), p.lng.toFixed(5), '±' + (p.acc == null ? 'n/a' : Math.round(p.acc) + 'm')); } catch(_) {}
      if (!shouldAdoptDisplay(p)) {
        // Ensure a dot exists if STATE has coords but the marker was lost
        // (e.g. map recreated after logout).
        try {
          if (STATE.map && !STATE.userMarker && STATE.userLat != null && STATE.userLng != null) {
            addUserMarker(STATE.userLat, STATE.userLng, STATE.userAcc);
          }
        } catch(_) {}
        return;
      }
      STATE.userLat = p.lat;
      STATE.userLng = p.lng;
      STATE.userAcc = p.acc;
      if (STATE.map) addUserMarker(STATE.userLat, STATE.userLng, STATE.userAcc);
      try { renderNearby(); } catch(_) {}
    } catch(e) { console.warn('[Location] success handler failed:', e); }
  };
  const onErr = (err) => {
    try {
      const code = err && err.code;
      if (code === 1) {
        if (!deniedTold) {
          deniedTold = true;
          console.warn('[Location] permission denied');
          try { showToast('Location permission denied. Allow location + Precise ON, then tap recenter.', 'warning'); } catch(_) {}
        }
        return;
      }
      fails++;
      if (fails >= 2) {
        console.warn('[Location] failed:', code, err && err.message);
        try { showToast('Location unavailable. Turn on Location / go outdoors, then tap recenter.', 'warning'); } catch(_) {}
      }
    } catch(_) {}
  };
  try {
    navigator.geolocation.getCurrentPosition(
      pos => adopt(pos, 'fast'),
      err => onErr(err),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 30000 }
    );
  } catch(_) {}
  try {
    navigator.geolocation.getCurrentPosition(
      pos => adopt(pos, 'gps'),
      err => onErr(err),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  } catch(_) {}
}

function recenterMap() {
  if (!STATE.map) return;
  // Ask for a fresh fix every recenter so a stale coarse dot corrects
  // instead of just flying back to the same wrong spot.
  try { requestUserLocation(); } catch(_) {}
  if (STATE.userLat && STATE.userLng) {
    const coarse = !(STATE.userAcc != null && STATE.userAcc <= MAX_GPS_ACCURACY_M);
    STATE.map.flyTo([STATE.userLat, STATE.userLng], 15, { duration: 0.8 });
    if (coarse) {
      try { showToast('Approximate location — waiting for GPS lock. Go outdoors with Precise location ON.', 'warning'); } catch(_) {}
    }
  } else if (STATE._shopMarkers && STATE._shopMarkers.length) {
    try {
      const group = L.featureGroup(STATE._shopMarkers);
      STATE.map.flyToBounds(group.getBounds().pad(0.18), { maxZoom: 15, duration: 0.8 });
    } catch(e) { STATE.map.flyTo([11.295, 123.738], 14, { duration: 0.8 }); }
  } else {
    STATE.map.flyTo([11.295, 123.738], 14, { duration: 0.8 });
  }
}

function useMyLocation() {
  const statusEl = document.getElementById('gpsStatus');
  statusEl.textContent = 'Getting GPS location...';
  statusEl.className = 'gps-status';
  statusEl.classList.remove('d-none');

  if (!navigator.geolocation) {
    statusEl.textContent = 'Geolocation not supported on this device.';
    statusEl.classList.add('error');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      document.getElementById('shopLat').value = lat;
      document.getElementById('shopLng').value = lng;
      statusEl.textContent = `Location found: ${lat}, ${lng}`;
      statusEl.className = 'gps-status';
    },
    err => {
      statusEl.textContent = 'Unable to get location. Please enter manually.';
      statusEl.className = 'gps-status error';
    },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
  );
}

function openAddShop() {
  document.getElementById('shopModalTitle').textContent = 'Add New Shop';
  document.getElementById('shopId').value = '';
  document.getElementById('shopName').value = '';
  document.getElementById('shopCategory').value = '';
  document.getElementById('shopMunicipality').value = 'Madridejos';
  const brgyEl = document.getElementById('shopBarangay');
  if (brgyEl) brgyEl.value = '';
  document.getElementById('shopAddress').value = '';
  document.getElementById('shopPhone').value = '';
  document.getElementById('shopStatus').value = 'Open';
  const openTimeA = document.getElementById('shopOpenTime');
  const closeTimeA = document.getElementById('shopCloseTime');
  if (openTimeA) openTimeA.value = '';
  if (closeTimeA) closeTimeA.value = '';
  document.getElementById('shopPrice').value = '';
  document.getElementById('shopDesc').value = '';
  document.getElementById('shopLat').value = '';
  document.getElementById('shopLng').value = '';
  document.getElementById('gpsStatus').classList.add('d-none');

  // Fully reset image fields
  const previewImg = document.getElementById('previewImg');
  if (previewImg) previewImg.src = '';
  document.getElementById('imagePreview').classList.add('d-none');
  document.getElementById('shopImage').value = '';
  const urlInputA = document.getElementById('shopImageUrl');
  if (urlInputA) urlInputA.value = '';
  switchImgTab('upload');

  const modalEl = document.getElementById('shopModal');
  try {
    const existing = (typeof bootstrap !== 'undefined' && bootstrap.Modal) ? bootstrap.Modal.getInstance(modalEl) : null;
    if (existing) existing.dispose();
  } catch(e) {}
  safeModalShow(modalEl);
}

function editCurrentShop() {
  const shops = getShops();
  const shop  = shops.find(s => s.id === STATE.currentShopId);
  if (!shop) return;

  const latVal = (shop.lat !== null && shop.lat !== undefined && String(shop.lat) !== 'NaN' && String(shop.lat) !== 'null') ? shop.lat : '';
  const lngVal = (shop.lng !== null && shop.lng !== undefined && String(shop.lng) !== 'NaN' && String(shop.lng) !== 'null') ? shop.lng : '';

  document.getElementById('shopModalTitle').textContent  = 'Edit Shop';
  document.getElementById('shopId').value                = shop.id;
  document.getElementById('shopName').value              = shop.name;
  document.getElementById('shopCategory').value          = shop.category;
  document.getElementById('shopMunicipality').value      = shop.municipality || 'Madridejos';
  const brgyEditEl = document.getElementById('shopBarangay');
  if (brgyEditEl) brgyEditEl.value = getShopBarangay(shop) || '';
  document.getElementById('shopAddress').value           = shop.address || '';
  document.getElementById('shopPhone').value             = shop.phone || '';
  document.getElementById('shopStatus').value            = shop.status || 'Open';
  const openTimeE = document.getElementById('shopOpenTime');
  const closeTimeE = document.getElementById('shopCloseTime');
  if (openTimeE) openTimeE.value = shop.openTime || '';
  if (closeTimeE) closeTimeE.value = shop.closeTime || '';
  document.getElementById('shopPrice').value             = shop.price || '';
  document.getElementById('shopDesc').value              = shop.description || '';
  document.getElementById('shopLat').value               = latVal;
  document.getElementById('shopLng').value               = lngVal;
  document.getElementById('gpsStatus').classList.add('d-none');

  document.getElementById('shopImage').value = '';
  const urlInputE = document.getElementById('shopImageUrl');
  if (shop.image) {
    document.getElementById('previewImg').src = shop.image;
    document.getElementById('imagePreview').classList.remove('d-none');
    if (shop.image.startsWith('http')) {
      if (urlInputE) urlInputE.value = shop.image;
      switchImgTab('url');
    } else {
      if (urlInputE) urlInputE.value = '';
      switchImgTab('upload');
    }
  } else {
    document.getElementById('imagePreview').classList.add('d-none');
    if (urlInputE) urlInputE.value = '';
    switchImgTab('upload');
  }

  const modalEl2 = document.getElementById('shopModal');
  try {
    const existing2 = (typeof bootstrap !== 'undefined' && bootstrap.Modal) ? bootstrap.Modal.getInstance(modalEl2) : null;
    if (existing2) existing2.dispose();
  } catch(e) {}
  safeModalShow(modalEl2);
}

function saveShop() {
  const id    = document.getElementById('shopId').value.trim();
  const name  = document.getElementById('shopName').value.trim();
  const cat   = document.getElementById('shopCategory').value;
  const muni  = document.getElementById('shopMunicipality').value || 'Madridejos';
  const brgyRaw = (document.getElementById('shopBarangay') ? document.getElementById('shopBarangay').value : '').trim();
  const brgy  = normalizeBarangay(brgyRaw);
  const addr  = document.getElementById('shopAddress').value.trim();
  const phone = document.getElementById('shopPhone').value.trim();
  const stat  = document.getElementById('shopStatus').value;
  const openTimeEl = document.getElementById('shopOpenTime');
  const closeTimeEl = document.getElementById('shopCloseTime');
  const openTime = openTimeEl ? openTimeEl.value : '';
  const closeTime = closeTimeEl ? closeTimeEl.value : '';
  if ((openTime && !closeTime) || (!openTime && closeTime)) {
    showToast('Set both opening and closing time, or leave both empty.', 'danger');
    return;
  }
  const price = document.getElementById('shopPrice').value.trim();
  const desc  = document.getElementById('shopDesc').value.trim();
  const latRaw = document.getElementById('shopLat').value.trim();
  const lngRaw = document.getElementById('shopLng').value.trim();
  const latParsed = parseFloat(latRaw);
  const lngParsed = parseFloat(lngRaw);
  const lat = (latRaw === '' || isNaN(latParsed) || !isFinite(latParsed)) ? '' : String(latParsed);
  const lng = (lngRaw === '' || isNaN(lngParsed) || !isFinite(lngParsed)) ? '' : String(lngParsed);
  const imgEl = document.getElementById('previewImg');
  const previewHidden = document.getElementById('imagePreview').classList.contains('d-none');

  if (!name || !cat || !brgy || !addr) {
    showToast('Please fill in all required fields (Barangay is required).', 'danger');
    return;
  }
  if (!BARANGAYS.includes(brgy)) {
    showToast('Invalid barangay selected.', 'danger');
    return;
  }

  if (phone && !/^\d{10,11}$/.test(phone)) {
    showToast('Phone number must be 10 or 11 digits (numbers only).', 'danger');
    return;
  }

  const shops = getShops();
  const image = (imgEl && !previewHidden && imgEl.src && imgEl.src !== window.location.href) ? imgEl.src : '';

  if (id) {
    // EDIT existing shop
    const idx = shops.findIndex(s => s.id === id);
    if (idx !== -1) {
      shops[idx] = { ...shops[idx], name, category: cat, municipality: muni, barangay: brgy, address: addr, status: stat, openTime, closeTime, price, description: desc, lat, lng, image, phone };
    } else {
      showToast('Shop not found. Could not update.', 'danger');
      return;
    }
  } else {
    // ADD new shop — generate a unique ID using timestamp + random suffix
    const newId = String(Date.now()) + '_' + Math.random().toString(36).slice(2, 7);
    shops.push({ id: newId, name, category: cat, municipality: muni, barangay: brgy, address: addr, status: stat, openTime, closeTime, price, description: desc, lat, lng, image, phone });
  }

  const saved = saveShops(shops);
  if (saved === false) return; // saveShops already showed error toast

  // Dismiss modal first, then show toast and refresh
  const modalEl = document.getElementById('shopModal');
  safeModalHide(modalEl);

  showToast(id ? 'Shop updated successfully!' : 'Shop added successfully!', 'success');
  renderBarangayChips();
  renderShopList();
  if (STATE.mapInitialized) refreshMapMarkers();
}

function deleteCurrentShop() {
  const shops = getShops();
  const shop  = shops.find(s => s.id === STATE.currentShopId);
  if (!shop) return;

  document.getElementById('deleteShopName').textContent = shop.name;
  safeModalShow(document.getElementById('deleteModal'));
}

function confirmDelete() {
  const shops   = getShops();
  const updated = shops.filter(s => s.id !== STATE.currentShopId);
  saveShops(updated);

  const delModalEl = document.getElementById('deleteModal');
  safeModalHide(delModalEl);
  showToast('Shop deleted.', 'danger');
  STATE.currentShopId = null;
  renderBarangayChips();
  renderShopList();
  if (STATE.mapInitialized) refreshMapMarkers();
  setTimeout(() => closeDetail(), 300);
}

function switchImgTab(tab) {
  const uploadDiv = document.getElementById('imgTabUpload');
  const urlDiv    = document.getElementById('imgTabUrl');
  const tabUpload = document.getElementById('tabUpload');
  const tabUrl    = document.getElementById('tabUrl');
  if (tab === 'upload') {
    uploadDiv.classList.remove('d-none');
    urlDiv.classList.add('d-none');
    tabUpload.classList.add('active');
    tabUrl.classList.remove('active');
  } else {
    uploadDiv.classList.add('d-none');
    urlDiv.classList.remove('d-none');
    tabUpload.classList.remove('active');
    tabUrl.classList.add('active');
  }
}

function handleUrlPreview() {
  const url = document.getElementById('shopImageUrl').value.trim();
  if (url) {
    document.getElementById('previewImg').src = url;
    document.getElementById('imagePreview').classList.remove('d-none');
  } else {
    document.getElementById('imagePreview').classList.add('d-none');
  }
}

function removeShopImage() {
  document.getElementById('previewImg').src = '';
  document.getElementById('imagePreview').classList.add('d-none');
  document.getElementById('shopImage').value = '';
  const urlInput = document.getElementById('shopImageUrl');
  if (urlInput) urlInput.value = '';
}

function openFullImage(src, title) {
  // Remove existing viewer if any
  const existing = document.getElementById('fullImageViewer');
  if (existing) existing.remove();

  const viewer = document.createElement('div');
  viewer.id = 'fullImageViewer';
  viewer.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.95);
    z-index: 99999;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    -webkit-tap-highlight-color: transparent;
  `;
  viewer.innerHTML = `
    <button onclick="document.getElementById('fullImageViewer').remove()" style="
      position: absolute;
      top: 16px;
      right: 16px;
      background: rgba(255,255,255,0.15);
      border: none;
      color: #fff;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      font-size: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 1;
    "><i class="bi bi-x-lg"></i></button>
    <img src="${src}" alt="${title}" style="
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      border-radius: 8px;
    " />
    <div style="
      position: absolute;
      bottom: 20px;
      color: rgba(255,255,255,0.7);
      font-size: 13px;
      font-family: var(--font-body);
      text-align: center;
      padding: 0 20px;
    ">${title}</div>
  `;
  viewer.onclick = function(e) {
    if (e.target === viewer) viewer.remove();
  };
  document.body.appendChild(viewer);
}

function handleImageUpload(event) {
  const file = event.target.files[0];
  if (!file) {
    document.body.style.position = '';
    document.body.style.width = '';
    return;
  }

  // Prevent layout shift from status bar appearing during file pick
  document.body.style.position = 'fixed';
  document.body.style.width = '100%';

  function resetBodyPosition() {
    document.body.style.position = '';
    document.body.style.width = '';
  }

  showSpinner(true);
  const reader = new FileReader();
  reader.onload = e => {
    // Compress the image using canvas to keep base64 size manageable
    const img = new Image();
    img.onload = function() {
      try {
        const MAX_W = 800;
        const MAX_H = 800;
        let w = img.width;
        let h = img.height;
        if (w > MAX_W || h > MAX_H) {
          const ratio = Math.min(MAX_W / w, MAX_H / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.75);

        document.getElementById('previewImg').src = compressed;
        document.getElementById('imagePreview').classList.remove('d-none');
      } catch(err) {
        document.getElementById('previewImg').src = e.target.result;
        document.getElementById('imagePreview').classList.remove('d-none');
      } finally {
        showSpinner(false);
        resetBodyPosition();
      }
    };
    img.onerror = function() {
      // Fall back to uncompressed if canvas fails
      document.getElementById('previewImg').src = e.target.result;
      document.getElementById('imagePreview').classList.remove('d-none');
      showSpinner(false);
      resetBodyPosition();
    };
    img.src = e.target.result;
  };
  reader.onerror = () => {
    showSpinner(false);
    resetBodyPosition();
    showToast('Failed to load image.', 'danger');
  };
  reader.readAsDataURL(file);
}

function showToast(msg, type = 'primary') {
  try {
    const toast    = document.getElementById('appToast');
    const toastMsg = document.getElementById('toastMsg');
    if (!toast || !toastMsg) { console.log('[Toast]', type, msg); return; }
    toastMsg.textContent = msg;
    toast.className = `toast align-items-center border-0 text-white bg-${type}`;
    if (typeof bootstrap !== 'undefined' && bootstrap.Toast) {
      const bsToast = new bootstrap.Toast(toast, { delay: 2800 });
      bsToast.show();
    } else {
      toast.classList.add('show');
      toast.style.display = 'block';
      setTimeout(() => { toast.classList.remove('show'); toast.style.display = ''; }, 2800);
    }
  } catch(e) { console.log('[Toast fallback]', msg); }
}

function showSpinner(show) {
  const el = document.getElementById('loadingSpinner');
  if (!el) return;
  el.classList.toggle('d-none', !show);
}

function getCatIcon(cat) {
  const map = {
    'Mobile Repair':    'bi bi-phone-fill',
    'Laptop Repair':    'bi bi-laptop-fill',
    'Printing Services':'bi bi-printer-fill',
    'School Supplies':  'bi bi-book-fill',
  };
  return map[cat] || 'bi bi-shop-fill';
}

function getCatClass(cat) {
  const map = {
    'Mobile Repair':    'cat-mobile',
    'Laptop Repair':    'cat-laptop',
    'Printing Services':'cat-printing',
    'School Supplies':  'cat-supplies',
  };
  return map[cat] || '';
}

function getCatColor(cat) {
  const map = {
    'Mobile Repair':    '#E03E3E',
    'Laptop Repair':    '#2563EB',
    'Printing Services':'#7C3AED',
    'School Supplies':  '#059669',
  };
  return map[cat] || '#64748b';
}

function getCatKey(cat) {
  return cat.toLowerCase().replace(/\s/g, '-');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const _shakeStyle = document.createElement('style');
_shakeStyle.textContent = `
@keyframes shake {
  0%,100% { transform: translateX(0); }
  20%,60% { transform: translateX(-8px); }
  40%,80% { transform: translateX(8px); }
}`;
document.head.appendChild(_shakeStyle);

// Fix Bootstrap modal causing status bar / layout shift on mobile
document.addEventListener('DOMContentLoaded', () => {
  const shopModal = document.getElementById('shopModal');
  if (shopModal) {
    shopModal.addEventListener('show.bs.modal', () => {
      document.body.style.top = '0px';
    });
    shopModal.addEventListener('hidden.bs.modal', () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, 0);
    });
  }

  // Prevent status bar space on file input click
  const shopImageInput = document.getElementById('shopImage');
  if (shopImageInput) {
    shopImageInput.addEventListener('click', () => {
      document.body.style.position = 'fixed';
      document.body.style.width = '100%';
    });
    shopImageInput.addEventListener('change', () => {
      // Fallback reset if handleImageUpload not triggered
      setTimeout(() => {
        if (!document.getElementById('imagePreview').classList.contains('d-none') || shopImageInput.files.length === 0) {
          document.body.style.position = '';
          document.body.style.width = '';
        }
      }, 1000);
    });
  }
});
/* ============================================================ SETTINGS */
const APP_VERSION = '1.0.0';
const SETTINGS_KEYS = { theme: 'qc_theme', language: 'qc_language' };

const SETTINGS_I18N = {
  en: {
    'nav.home': 'Home',
    'nav.map': 'Map',
    'nav.settings': 'Settings',
    'settings.title': 'Settings',
    'settings.subtitle': 'Manage your MadriFinder experience',
    'settings.preferences': 'Preferences',
    'settings.darkMode': 'Dark Mode',
    'settings.darkModeSub': 'Switch between light and dark themes',
    'settings.language': 'Language',
    'settings.languageSub': 'English / Filipino / Cebuano',
    'settings.application': 'Application',
    'settings.refresh': 'Refresh Business Listings',
    'settings.refreshSub': 'Reload locally available shop information',
    'settings.storage': 'Storage Management',
    'settings.storageSub': 'View locally stored application data',
    'settings.privacy': 'Privacy Policy',
    'settings.privacySub': 'Learn how your data is handled',
    'settings.about': 'About',
    'settings.aboutApp': 'About MadriFinder',
    'settings.aboutAppSub': 'Application information and version',
    'settings.developer': 'Developer Information',
    'settings.developerSub': 'Credits, development team and contact',
  },
  fil: {
    'nav.home': 'Home',
    'nav.map': 'Mapa',
    'nav.settings': 'Mga Setting',
    'settings.title': 'Mga Setting',
    'settings.subtitle': 'Pamahalaan ang iyong karanasan sa MadriFinder',
    'settings.preferences': 'Mga Kagustuhan',
    'settings.darkMode': 'Madilim na Tema',
    'settings.darkModeSub': 'Lumipat sa maliwanag o madilim na tema',
    'settings.language': 'Wika',
    'settings.languageSub': 'English / Filipino / Cebuano',
    'settings.application': 'Aplikasyon',
    'settings.refresh': 'I-refresh ang Talaan ng Negosyo',
    'settings.refreshSub': 'I-reload ang lokal na impormasyon ng mga tindahan',
    'settings.storage': 'Pamamahala ng Storage',
    'settings.storageSub': 'Tingnan ang lokal na nakaimbak na data',
    'settings.privacy': 'Patakaran sa Privacy',
    'settings.privacySub': 'Alamin kung paano pinoproseso ang iyong data',
    'settings.about': 'Tungkol',
    'settings.aboutApp': 'Tungkol sa MadriFinder',
    'settings.aboutAppSub': 'Impormasyon at bersyon ng aplikasyon',
    'settings.developer': 'Impormasyon ng Developer',
    'settings.developerSub': 'Mga credit, development team at contact',
  },
  ceb: {
    'nav.home': 'Home',
    'nav.map': 'Mapa',
    'nav.settings': 'Mga Setting',
    'settings.title': 'Mga Setting',
    'settings.subtitle': 'Dumala ang imong kasinatian sa MadriFinder',
    'settings.preferences': 'Mga Gusto',
    'settings.darkMode': 'Ngitngit nga Tema',
    'settings.darkModeSub': 'Pagbalhin tali sa hayag ug ngitngit nga tema',
    'settings.language': 'Pinulongan',
    'settings.languageSub': 'English / Filipino / Cebuano',
    'settings.application': 'Aplikasyon',
    'settings.refresh': 'I-refresh ang mga Listing',
    'settings.refreshSub': 'I-reload ang lokal nga impormasyon sa mga tindahan',
    'settings.storage': 'Pagdumala sa Storage',
    'settings.storageSub': 'Tan-awa ang lokal nga gitipigan nga data',
    'settings.privacy': 'Patakaran sa Privacy',
    'settings.privacySub': 'Mahibal-an kung giunsa pagdumala ang imong data',
    'settings.about': 'Mahitungod',
    'settings.aboutApp': 'Mahitungod sa MadriFinder',
    'settings.aboutAppSub': 'Impormasyon ug bersyon sa aplikasyon',
    'settings.developer': 'Impormasyon sa Developer',
    'settings.developerSub': 'Mga credit, development team ug contact',
  },
};

function initSettings() {
  let theme = 'light';
  try { theme = localStorage.getItem(SETTINGS_KEYS.theme) || 'light'; } catch (_) {}
  applyTheme(theme === 'dark');

  let lang = 'en';
  try { lang = localStorage.getItem(SETTINGS_KEYS.language) || 'en'; } catch (_) {}
  if (!SETTINGS_I18N[lang]) lang = 'en';
  const sel = document.getElementById('languageSelect');
  if (sel) sel.value = lang;
  applyLanguage(lang);

  const version = 'v' + APP_VERSION;
  const sv = document.getElementById('settingsVersion');
  if (sv) sv.textContent = version;
  const av = document.getElementById('aboutVersion');
  if (av) av.textContent = 'Version ' + APP_VERSION;
}

function applyTheme(isDark) {
  document.documentElement.classList.toggle('dark-mode', !!isDark);
  document.body.classList.toggle('dark-mode', !!isDark);
  const toggle = document.getElementById('darkModeToggle');
  if (toggle) toggle.checked = !!isDark;
  try {
    if (window.StatusBar) {
      StatusBar.backgroundColorByHexString(isDark ? '#0B1220' : '#FFFFFF');
      if (isDark && StatusBar.styleLightContent) StatusBar.styleLightContent();
      else if (!isDark && StatusBar.styleDefault) StatusBar.styleDefault();
    }
  } catch (_) {}
}

function setDarkMode(on) {
  try { localStorage.setItem(SETTINGS_KEYS.theme, on ? 'dark' : 'light'); } catch (_) {}
  applyTheme(on);
  showToast(on ? 'Dark mode enabled' : 'Light mode enabled', 'primary');
}

function setLanguage(lang) {
  if (!SETTINGS_I18N[lang]) lang = 'en';
  try { localStorage.setItem(SETTINGS_KEYS.language, lang); } catch (_) {}
  applyLanguage(lang);
  const names = { en: 'English', fil: 'Filipino', ceb: 'Cebuano' };
  showToast('Language set to ' + names[lang], 'success');
}

function applyLanguage(lang) {
  const dict = SETTINGS_I18N[lang] || SETTINGS_I18N.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
  document.documentElement.lang = lang;
}

function refreshBusinessListings(opts) {
  opts = opts || {};
  const useSpinner = opts.spinner !== false;
  if (useSpinner) showSpinner(true);

  try {
    renderBarangayChips();
    renderShopList();
    if (STATE.mapInitialized) refreshMapMarkers();
  } catch (e) {
    console.warn('Refresh listings failed:', e);
  }

  function done() { if (useSpinner) showSpinner(false); }

  if (typeof PouchSync === 'undefined' || typeof PouchSync.refreshNow !== 'function') {
    done();
    if (opts.toast !== false) showToast('Showing saved shops - ' + getShops().length + ' shops', 'primary');
    return Promise.resolve();
  }

  // refreshNow() waits for the one-shot replication instead of just
  // announcing success, so the message matches what really happened.
  return PouchSync.refreshNow().then(function (res) {
    done();
    if (opts.toast === false) return;
    if (res.reason === 'offline') showToast('No internet connection - showing saved shops', 'danger');
    else if (res.reason === 'unavailable') showToast('Update server unavailable - showing saved shops', 'info');
    else if (!res.ok || res.reason === 'error') showToast('Could not check for updates', 'danger');
    else if (res.added > 0) showToast(res.added + ' new shop' + (res.added === 1 ? '' : 's') + ' loaded', 'success');
    else if (res.changed > 0) showToast(res.changed + ' shop' + (res.changed === 1 ? '' : 's') + ' updated', 'success');
    else showToast('You are up to date', 'success');
  }).catch(function () {
    done();
    if (opts.toast !== false) showToast('Could not check for updates', 'danger');
  });
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  const units = ['KB', 'MB', 'GB'];
  let value = n / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
  return (value >= 10 ? Math.round(value) : value.toFixed(1)) + ' ' + units[i];
}

function storageEntrySize(key, value) {
  try { return new Blob([value]).size; } catch (_) { return (key.length + String(value).length) * 2; }
}

function openStorageManager() {
  renderStorageUsage();
  showScreen('screen-storage');
}

function renderStorageUsage() {
  const details = document.getElementById('storageDetails');
  if (!details) return;
  let total = 0;
  const rows = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const value = localStorage.getItem(key) || '';
      const size = storageEntrySize(key, value);
      total += size;
      rows.push({ key: key, size: size });
    }
  } catch (_) {}
  rows.sort((a, b) => b.size - a.size);

  const totalEl = document.getElementById('storageUsedTotal');
  const shopEl = document.getElementById('storageShopCount');
  if (totalEl) totalEl.textContent = formatBytes(total);
  if (shopEl) shopEl.textContent = String(getShops().length);

  const labels = {
    qc_shops: 'Shop listings',
    qc_session: 'Login session',
    qc_version: 'Data version',
    qc_theme: 'Theme preference',
    qc_language: 'Language preference',
    qc_reports: 'Submitted reports',
    qc_reviews: 'Shop reviews',
    qc_device_id: 'Device identifier',
    qc_geocoded_shops: 'Geocode cache',
  };

  details.innerHTML = rows.length
    ? rows.map(r => `
      <div class="storage-item">
        <div class="storage-item-main">
          <div class="storage-item-name">${escapeHtml(labels[r.key] || r.key)}</div>
          <div class="storage-item-key">${escapeHtml(r.key)}</div>
        </div>
        <div class="storage-item-size">${formatBytes(r.size)}</div>
      </div>`).join('')
    : '<div class="storage-empty">No local data stored yet.</div>';

  const note = document.getElementById('storageNote');
  if (note) {
    note.innerHTML = '<i class="bi bi-info-circle me-1"></i>Clearing the cache removes saved reports, reviews and geocode cache. Shop listings and your login are kept.';
  }
}

function clearAppCache() {
  const keys = ['qc_reports', 'qc_reviews', 'qc_geocoded_shops'];
  let removed = 0;
  keys.forEach(k => {
    try {
      if (localStorage.getItem(k) !== null) { localStorage.removeItem(k); removed++; }
    } catch (_) {}
  });
  renderStorageUsage();
  showToast(removed ? 'Cache cleared · ' + removed + ' item' + (removed > 1 ? 's' : '') : 'Nothing to clear', removed ? 'success' : 'primary');
}

function openAboutApp() {
  showScreen('screen-about');
}

function openPrivacyPolicy() {
  showScreen('screen-privacy');
}

function openDeveloperInfo() {
  const count = document.getElementById('devShopCount');
  if (count) count.textContent = String(getShops().length);
  showScreen('screen-developer');
}

function closeInfoPage() {
  showScreen('screen-main');
}
