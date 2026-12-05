/**
 * Fire claim review site API (static site + this Apps Script web app).
 * Runs as the sheet owner. Reads the inventory sheet LIVE on every request.
 *
 * Bound to the inventory sheet. Narrow OAuth scopes only (see appsscript.json):
 *   spreadsheets.currentonly  - this one spreadsheet
 *   drive.file                - only Drive files/folders this script creates (receipts)
 * No UrlFetchApp, no DriveApp, no full Drive or full Sheets access.
 *
 * Never writes to the main tab. Never reads or returns column K.
 * Saves go to the "Site Review" tab, keyed by item # (column A).
 * Receipts go to an add-only folder the script creates; nothing is ever deleted.
 */
var SHEET_ID = '';   // optional safety check: paste your spreadsheet ID here
var MAIN_TAB = 'Fire Damage Inventory - Items';
var REVIEW_TAB = 'Site Review';
var RECEIPTS_FOLDER_NAME = 'Review site receipts (add-only)';
var FIRST_DATA_ROW = 3;      // row 1 = TOTAL, row 2 = headers
var LAST_COL_READ = 10;      // A..J only. Column K is never read.
var REVIEWERS = ['Alex', 'Jordan', 'Admin'];

// Site Review tab layout. Letters are fixed so phase 2 can rely on them.
var REVIEW_HEADERS = [
  'Item #',            // A
  'Status',            // B  approved | flagged | (blank)
  'Reviewed by',       // C
  'Reviewed at',       // D
  'Flag reasons',      // E
  'Flag note',         // F
  'Age (years)',       // G
  'Age (months)',      // H
  'Condition',         // I
  'Cost type',         // J
  'Room/Location',     // K
  'Brand or make',     // L
  'Model or serial',   // M
  'Year bought',       // N
  'Price paid',        // O
  'Where bought',      // P
  'Purchase note',     // Q
  'Edited item',       // R
  'Edited price',      // S
  'Edited description',// T
  'Edited qty',        // U
  'Edited by',         // V
  'Edited at',         // W
  'Receipts',          // X  links, one per line
  'Last saved by',     // Y
  'Last saved at',     // Z
  'Hidden for retake', // AA  yes | (blank). Admin only; hides the item from Alex and Jordan
  'Retake note',       // AB
  'Hidden at',         // AC
  'Clean or Replace (site)', // AD  CLEAN | REPLACE | (blank = use main-tab column J)
  'C/R set by',        // AE
  'C/R set at'         // AF
];
var FIELD_KEYS = [
  'n','status','reviewedBy','reviewedAt','reasons','note','years','months','cond','costType','loc',
  'brand','model','year','paid','where','pnote','editName','editPrice','editDesc','editQty','editedBy','editedAt',
  'receipts','savedBy','savedAt','retake','retakeNote','hiddenAt','cr','crBy','crAt'
];
// Fields the site may write. Everything else is set by the server.
var CLIENT_FIELDS = ['status','reasons','note','years','months','cond','costType','loc',
  'brand','model','year','paid','where','pnote','editName','editPrice','editDesc','editQty','retake','retakeNote','cr'];

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    return json_(data_());
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) {}
  try {
    if (body.action === 'save') return json_(save_(body));
    if (body.action === 'upload') return json_(upload_(body));
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function ss_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();   // works under spreadsheets.currentonly
  if (!ss || (SHEET_ID && ss.getId() !== SHEET_ID)) throw new Error('Script must be bound to the inventory sheet');
  return ss;
}

function mainRows_() {
  var sh = ss_().getSheetByName(MAIN_TAB);
  var last = sh.getLastRow();
  if (last < FIRST_DATA_ROW) return [];
  var n = last - FIRST_DATA_ROW + 1;
  var vals = sh.getRange(FIRST_DATA_ROW, 1, n, LAST_COL_READ).getValues();          // A..J
  var shown = sh.getRange(FIRST_DATA_ROW, 1, n, LAST_COL_READ).getDisplayValues();
  return vals.map(function (v, i) { return { row: FIRST_DATA_ROW + i, v: v, d: shown[i] }; });
}

function photoIds_(g) {
  var ids = [], re = /\/d\/([A-Za-z0-9_-]{20,})/g, m;
  while ((m = re.exec(String(g || '')))) if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
  var re2 = /[?&]id=([A-Za-z0-9_-]{20,})/g;
  while ((m = re2.exec(String(g || '')))) if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
  return ids;
}

/** Same exclusions as the site spec: no price (guns, $0, not-claimed), DUPLICATE rows. */
function excluded_(v) {
  var price = v[2];
  if (price === '' || price === null) return 'no price';
  var num = Number(String(price).replace(/[$,]/g, ''));
  if (!isFinite(num) || num <= 0) return 'no price';
  if (/^\s*DUPLICATE\b/i.test(String(v[1]))) return 'duplicate';
  if (/\bDUPLICATE\b/.test(String(v[3])) && /^\s*DUPLICATE/i.test(String(v[3]))) return 'duplicate';
  return '';
}

function data_() {
  var rows = mainRows_();
  var items = [], allIds = {};
  rows.forEach(function (r) {
    var v = r.v, d = r.d;
    var n = Number(v[0]);
    if (!n) return;
    if (excluded_(v)) return;
    var ids = photoIds_(v[6]);
    ids.forEach(function (id) { allIds[id] = 1; });
    var h = String(v[7] || '');
    var link = (h.match(/https?:\/\/[^\s"';,)]+/) || [''])[0];
    items.push({
      n: n,
      name: String(v[1] || ''),
      price: Number(String(v[2]).replace(/[$,]/g, '')),
      desc: String(v[3] || ''),
      qty: String(d[4] || ''),
      damage: String(v[5] || ''),
      photos: ids,
      buy: link,
      loc: String(v[8] || ''),
      tag: String(v[9] || '')
      // Column H text and column K are intentionally not sent.
    });
  });
  return { ok: true, version: 3, generatedAt: new Date().toISOString(), items: items, review: reviewMap_(),
           receiptsFolder: PropertiesService.getScriptProperties().getProperty('receiptsFolderUrl') || '' };
}

function reviewSheet_() {
  var ss = ss_();
  var sh = ss.getSheetByName(REVIEW_TAB);
  if (!sh) { sh = ss.insertSheet(REVIEW_TAB); sh.setFrozenRows(1); }
  var need = REVIEW_HEADERS.length;
  if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
  var head = sh.getRange(1, 1, 1, need).getValues()[0];
  if (String(head[0]) !== REVIEW_HEADERS[0] || String(head[need - 1]) !== REVIEW_HEADERS[need - 1]) {
    sh.getRange(1, 1, 1, need).setValues([REVIEW_HEADERS]).setFontWeight('bold');
  }
  return sh;
}

function reviewMap_() {
  var sh = reviewSheet_();
  var last = sh.getLastRow();
  var out = {};
  if (last < 2) return out;
  var vals = sh.getRange(2, 1, last - 1, REVIEW_HEADERS.length).getDisplayValues();
  vals.forEach(function (row) {
    var n = Number(row[0]);
    if (!n) return;
    var rec = {};
    FIELD_KEYS.forEach(function (k, i) { rec[k] = row[i]; });   // empty = cleared on purpose
    out[n] = rec;
  });
  return out;
}

function itemExists_(n) {
  return mainRows_().some(function (r) { return Number(r.v[0]) === n && !excluded_(r.v); });
}

function findReviewRow_(sh, n) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var col = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < col.length; i++) if (Number(col[i][0]) === n) return i + 2;
  return 0;
}

function clean_(s, max) { s = String(s == null ? '' : s); return s.length > max ? s.slice(0, max) : s; }

function save_(b) {
  var n = Number(b.n);
  var who = REVIEWERS.indexOf(b.who) >= 0 ? b.who : '';
  if (!n || !who) return { ok: false, error: 'Missing item # or reviewer' };
  if (!itemExists_(n)) return { ok: false, error: 'Item #' + n + ' is not on the sheet' };
  var rec = b.record || {};
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = reviewSheet_();
    var r = findReviewRow_(sh, n);
    var cur = {};
    if (r) {
      var row = sh.getRange(r, 1, 1, REVIEW_HEADERS.length).getValues()[0];
      FIELD_KEYS.forEach(function (k, i) { cur[k] = row[i]; });
    }
    var now = new Date();
    var prevStatus = String(cur.status || '');
    var prevRetake = String(cur.retake || ''), prevRetakeNote = cur.retakeNote == null ? '' : cur.retakeNote;
    var prevCr = String(cur.cr || '');
    var prevEdit = [cur.editName, cur.editPrice, cur.editDesc, cur.editQty].join('\u0001');
    CLIENT_FIELDS.forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(rec, k)) cur[k] = clean_(rec[k], 5000);
    });
    if (cur.status !== 'approved' && cur.status !== 'flagged') cur.status = '';
    if (String(cur.status) !== prevStatus) { cur.reviewedBy = cur.status ? who : ''; cur.reviewedAt = cur.status ? now : ''; }
    var nowEdit = [cur.editName, cur.editPrice, cur.editDesc, cur.editQty].join('\u0001');
    if (nowEdit !== prevEdit) {
      var anyEdit = [cur.editName, cur.editPrice, cur.editDesc, cur.editQty].some(function (x) { return String(x || '') !== ''; });
      cur.editedBy = anyEdit ? who : ''; cur.editedAt = anyEdit ? now : '';
    }
    if (cur.retake !== 'yes') cur.retake = '';
    if (who !== 'Admin') { cur.retake = prevRetake; cur.retakeNote = prevRetakeNote; }   // only Admin can hide or unhide
    if (String(cur.retake) !== prevRetake) cur.hiddenAt = cur.retake ? now : '';
    cur.cr = String(cur.cr || '').toUpperCase();
    if (cur.cr !== 'CLEAN' && cur.cr !== 'REPLACE') cur.cr = '';
    if (cur.cr !== prevCr) { cur.crBy = cur.cr ? who : ''; cur.crAt = cur.cr ? now : ''; }
    cur.n = n; cur.savedBy = who; cur.savedAt = now;
    var out = FIELD_KEYS.map(function (k) { return cur[k] == null ? '' : cur[k]; });
    // Store text as text so Sheets never reinterprets a note or qty like "2+".
    var fmt = FIELD_KEYS.map(function (k) { return (k === 'reviewedAt' || k === 'editedAt' || k === 'savedAt' || k === 'hiddenAt' || k === 'crAt' || k === 'n') ? '' : '@'; });
    if (!r) r = Math.max(sh.getLastRow() + 1, 2);
    var rng = sh.getRange(r, 1, 1, REVIEW_HEADERS.length);
    rng.setNumberFormats([fmt.map(function (f) { return f || 'General'; })]);
    sh.getRange(r, 4).setNumberFormat('yyyy-mm-dd h:mm am/pm');
    sh.getRange(r, 23).setNumberFormat('yyyy-mm-dd h:mm am/pm');
    sh.getRange(r, 26).setNumberFormat('yyyy-mm-dd h:mm am/pm');
    sh.getRange(r, 29).setNumberFormat('yyyy-mm-dd h:mm am/pm');
    sh.getRange(r, 32).setNumberFormat('yyyy-mm-dd h:mm am/pm');
    rng.setValues([out]);
    SpreadsheetApp.flush();
    var back = sh.getRange(r, 1, 1, REVIEW_HEADERS.length).getDisplayValues()[0];
    var saved = {}; FIELD_KEYS.forEach(function (k, i) { saved[k] = back[i]; });
    return { ok: true, n: n, row: r, record: saved };
  } finally {
    lock.releaseLock();
  }
}

/*
 * Receipts use the Drive advanced service (Drive API v3) under drive.file:
 * the script can only see files and folders it created itself.
 * The receipts folder is created in My Drive the first time; Admin may move it
 * anywhere (for example into Fire Damage Inventory) and the script keeps access.
 */
function receiptsRoot_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('receiptsFolderId');
  if (id) {
    try { var f = Drive.Files.get(id, { fields: 'id,trashed' }); if (f && !f.trashed) return id; } catch (x) {}
  }
  var folder = Drive.Files.create({ name: RECEIPTS_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }, null, { fields: 'id,webViewLink' });
  props.setProperty('receiptsFolderId', folder.id);
  props.setProperty('receiptsFolderUrl', folder.webViewLink || '');
  return folder.id;
}

function itemFolder_(rootId, n) {
  var props = PropertiesService.getScriptProperties();
  var key = 'itemFolder:' + n;
  var id = props.getProperty(key);
  if (id) {
    try { var f = Drive.Files.get(id, { fields: 'id,trashed' }); if (f && !f.trashed) return id; } catch (x) {}
  }
  var folder = Drive.Files.create({ name: 'Item ' + n, mimeType: 'application/vnd.google-apps.folder', parents: [rootId] }, null, { fields: 'id' });
  props.setProperty(key, folder.id);
  return folder.id;
}

function upload_(b) {
  var n = Number(b.n);
  var who = REVIEWERS.indexOf(b.who) >= 0 ? b.who : '';
  if (!n || !who || !b.b64) return { ok: false, error: 'Missing item #, reviewer, or file' };
  if (!itemExists_(n)) return { ok: false, error: 'Item #' + n + ' is not on the sheet' };
  var mime = String(b.mime || 'application/octet-stream');
  if (!/^(image\/|application\/pdf$)/.test(mime)) return { ok: false, error: 'Only photos and PDFs' };
  var bytes = Utilities.base64Decode(String(b.b64));
  if (bytes.length > 20 * 1024 * 1024) return { ok: false, error: 'File is over 20 MB' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var folderId = itemFolder_(receiptsRoot_(), n);
    var stamp = Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd HHmm');
    var fname = clean_(stamp + ' ' + who + ' - ' + String(b.name || 'receipt').replace(/[\\/]/g, '_'), 200);
    var file = Drive.Files.create({ name: fname, parents: [folderId] }, Utilities.newBlob(bytes, mime, fname), { fields: 'id,webViewLink' });
    var link = file.webViewLink || ('https://drive.google.com/file/d/' + file.id + '/view');
    var sh = reviewSheet_();
    var r = findReviewRow_(sh, n);
    if (!r) {
      r = Math.max(sh.getLastRow() + 1, 2);
      sh.getRange(r, 1).setValue(n);
    }
    var receipts = String(sh.getRange(r, 24).getValue() || '');
    receipts = receipts ? receipts + '\n' + link : link;
    sh.getRange(r, 24).setNumberFormat('@').setValue(receipts);
    sh.getRange(r, 25).setValue(who);
    sh.getRange(r, 26).setValue(new Date()).setNumberFormat('yyyy-mm-dd h:mm am/pm');
    SpreadsheetApp.flush();
    return { ok: true, n: n, name: fname, link: link, receipts: receipts };
  } finally {
    lock.releaseLock();
  }
}

/** Run once from the editor to create the tab and receipts folder and grant access. */
function setup() {
  reviewSheet_();
  receiptsRoot_();
  Logger.log('Ready. Site Review tab OK. Receipts folder: ' +
    PropertiesService.getScriptProperties().getProperty('receiptsFolderUrl'));
}
