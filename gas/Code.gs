/**
 * Al Mawadda — Pre-Marital Course Registration & Admin API
 * Google Apps Script backend for https://afvndesigns.github.io/al-mawadda/
 *
 * Connected Spreadsheet ID: 1u0F4xXS4TkYyeTXXJ0p8O0xR5DFayKPZhsRWJSQIQoA
 * Organizer: Kolappa Mahallu Muslim Jama-ath Committee
 */

var SPREADSHEET_ID = '1u0F4xXS4TkYyeTXXJ0p8O0xR5DFayKPZhsRWJSQIQoA';
var DEFAULT_SHEET_NAME = 'Registrations';
var SETTINGS_SHEET_NAME = 'Settings';
var TIMEZONE = 'Asia/Kolkata';
var PUBLIC_PORTAL_URL = 'https://afvndesigns.github.io/al-mawadda/';
var SESSION_TTL_SECONDS = 7200; // 2 hours
var MAX_LOGIN_ATTEMPTS = 5;

var DEFAULT_CONFIG = {
  arabicTitle: 'المودة',
  malayalamTitle: 'അൽ മവദ്ദ',
  englishTitle: 'Al Mawadda',
  program: 'പ്രീ മാരിറ്റൽ കോഴ്സ്',
  dateText: 'ഡിസംബർ 2026',
  venueText: 'വയനാട് റിസോർട്ട്',
  organizerText: 'കൊളപ്പ മഹല്ല് മുസ്ലിം ജമാഅത്ത് കമ്മിറ്റി',
  contactPhoneText: '',
  noticeText: '',
  isOpen: true,
  closedMessage: 'രജിസ്ട്രേഷൻ ഇപ്പോൾ അവസാനിച്ചിരിക്കുന്നു.',
  shareMessage:
    'المودة\n' +
    'അൽ മവദ്ദ — പ്രീ മാരിറ്റൽ കോഴ്സ്\n' +
    '📅 ഡിസംബർ 2026 | 📍 വയനാട് റിസോർട്ട്\n' +
    'കൊളപ്പ മഹല്ല് മുസ്ലിം ജമാഅത്ത് കമ്മിറ്റി\n\n' +
    'രജിസ്ട്രേഷനായി താഴെയുള്ള ലിങ്ക് തുറക്കുക:\n' +
    PUBLIC_PORTAL_URL
};

/**
 * Handles GET API calls (?action=getConfig / ?action=adminStatus)
 * and redirects direct browser visits to the GitHub Pages portal.
 */
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action).trim() : '';

  if (action === 'getConfig') {
    return jsonResponse_({
      ok: true,
      config: loadConfig_()
    });
  }

  if (action === 'adminStatus') {
    return jsonResponse_({
      ok: true,
      configured: hasAdminPassword_()
    });
  }

  var safeUrl = PUBLIC_PORTAL_URL;
  var html =
    '<!doctype html><html lang="ml"><head><meta charset="utf-8">' +
    '<meta http-equiv="refresh" content="0;url=' + safeUrl + '">' +
    '<title>അൽ മവദ്ദ</title></head>' +
    '<body style="font-family:sans-serif;text-align:center;padding:40px;background:#F5F2E9;color:#103B30">' +
    '<p>രജിസ്ട്രേഷൻ പേജിലേക്ക് മാറ്റുന്നു...</p>' +
    '<p><a href="' + safeUrl + '" style="color:#103B30;font-weight:700">' + safeUrl + '</a></p>' +
    '<script>window.top.location.replace("' + safeUrl + '");</script>' +
    '</body></html>';

  return HtmlService.createHtmlOutput(html)
    .setTitle('അൽ മവദ്ദ | പ്രീ മാരിറ്റൽ കോഴ്സ്')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

/**
 * Unified JSON POST API for registration and authenticated admin operations.
 */
function doPost(e) {
  var payload = {};
  try {
    if (e && e.postData && e.postData.contents) {
      var raw = e.postData.contents.trim();
      if (raw.charAt(0) === '{') {
        payload = JSON.parse(raw);
      }
    }
    if ((!payload || Object.keys(payload).length === 0) && e && e.parameter) {
      payload = e.parameter;
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      message: 'അഭ്യർത്ഥന വായിക്കാൻ സാധിച്ചില്ല. / Invalid request payload.'
    });
  }

  var action = String(payload.action || 'register').trim();

  switch (action) {
    case 'register':
      return jsonResponse_(handleRegistration_(payload));
    case 'adminLogin':
      return jsonResponse_(handleAdminLogin_(payload));
    case 'adminRequestPasswordReset':
      return jsonResponse_(handleRequestPasswordReset_());
    case 'adminCompletePasswordReset':
      return jsonResponse_(handleCompletePasswordReset_(payload));
    case 'adminLogout':
      return jsonResponse_(handleAdminLogout_(payload));
    case 'adminDashboard':
      return jsonResponse_(withAdminAuth_(payload, handleAdminDashboard_));
    case 'adminUpdateConfig':
      return jsonResponse_(withAdminAuth_(payload, handleAdminUpdateConfig_));
    case 'adminSaveRegistration':
      return jsonResponse_(withAdminAuth_(payload, handleAdminSaveRegistration_));
    case 'adminDeleteRegistration':
      return jsonResponse_(withAdminAuth_(payload, handleAdminDeleteRegistration_));
    case 'adminChangePassword':
      return jsonResponse_(withAdminAuth_(payload, handleAdminChangePassword_));
    default:
      return jsonResponse_({ ok: false, message: 'Unknown action.' });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
 * Public Registration Pipeline
 * ==========================================================================*/

function handleRegistration_(payload) {
  payload = payload || {};
  var config = loadConfig_();
  if (config.isOpen === false) {
    return {
      ok: false,
      closed: true,
      message: config.closedMessage || DEFAULT_CONFIG.closedMessage
    };
  }

  var validation = validatePayload_(payload);
  if (!validation.ok) {
    return validation;
  }

  var clean = validation.data;
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (lockErr) {
    return {
      ok: false,
      message: 'സിസ്റ്റം ഇപ്പോൾ തിരക്കിലാണ്. ദയവായി വീണ്ടും ശ്രമിക്കുക. / Server is busy, please try again.'
    };
  }

  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getMainSheet_(ss);
    var layout = ensureHeadersAndMap_(sheet);

    var existing = findExistingDuplicate_(sheet, layout, clean.contactNumber, -1);
    if (existing) {
      return {
        ok: false,
        duplicate: true,
        existingId: existing.id || '',
        message: 'ഈ ഫോൺ നമ്പർ (' + clean.contactNumber + ') ഉപയോഗിച്ച് ഇതിനകം രജിസ്ട്രേഷൻ പൂർത്തിയായിട്ടുണ്ട്.' +
          (existing.id ? ' (രജിസ്ട്രേഷൻ നമ്പർ: ' + existing.id + ')' : '') +
          ' / A registration with this contact number already exists.'
      };
    }

    var regId = generateUniqueId_(sheet, layout);
    var timestamp = formatNow_();

    var rowValues = buildRowArray_(layout, {
      registrationId: regId,
      timestamp: timestamp,
      name: sanitizeCell_(clean.name),
      dob: clean.dob,
      contactNumber: "'" + clean.contactNumber,
      whatsappNumber: "'" + clean.whatsappNumber,
      place: sanitizeCell_(clean.place)
    });

    sheet.appendRow(rowValues);
    SpreadsheetApp.flush();

    return {
      ok: true,
      registrationId: regId,
      timestamp: timestamp,
      participant: clean,
      message: 'രജിസ്ട്രേഷൻ വിജയകരമായി പൂർത്തിയായി! / Registration completed successfully!'
    };
  } catch (err) {
    return {
      ok: false,
      message: 'രജിസ്ട്രേഷൻ സേവ് ചെയ്യുന്നതിൽ പിശക് സംഭവിച്ചു. / Failed to save registration.'
    };
  } finally {
    lock.releaseLock();
  }
}

function validatePayload_(payload) {
  var fieldErrors = {};

  var name = String(payload.name || '').trim().replace(/\s+/g, ' ');
  var dob = String(payload.dob || '').trim();
  var contact = normalizeIndianMobile_(payload.contactNumber);
  var whatsapp = normalizeIndianMobile_(payload.whatsappNumber);
  var place = String(payload.place || '').trim().replace(/\s+/g, ' ');

  if (name.length < 2 || name.length > 100) {
    fieldErrors.name = 'ദയവായി സാധുവായ പേര് നൽകുക (2–100 അക്ഷരങ്ങൾ). / Please enter a valid full name.';
  }

  if (!isValidPastDob_(dob)) {
    fieldErrors.dob = 'ദയവായി സാധുവായ ജനനത്തീയതി തിരഞ്ഞെടുക്കുക (ഭാവി തീയതി അനുവദനീയമല്ല). / Please enter a valid past date of birth.';
  }

  if (!contact) {
    fieldErrors.contactNumber = '10 അക്ക സാധുവായ ഇന്ത്യൻ മൊബൈൽ നമ്പർ നൽകുക. / Enter a valid 10-digit Indian mobile number.';
  }

  if (!whatsapp) {
    fieldErrors.whatsappNumber = '10 അക്ക സാധുവായ വാട്സാപ്പ് നമ്പർ നൽകുക. / Enter a valid 10-digit WhatsApp number.';
  }

  if (place.length < 2 || place.length > 120) {
    fieldErrors.place = 'ദയവായി സാധുവായ സ്ഥലം നൽകുക. / Please enter a valid place.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors: fieldErrors,
      message: 'ദയവായി ഫോമിലെ വിവരങ്ങൾ പരിശോധിച്ച് ശരിയായി പൂരിപ്പിക്കുക. / Please check and correct the highlighted fields.'
    };
  }

  return {
    ok: true,
    data: {
      name: name,
      dob: dob,
      contactNumber: contact,
      whatsappNumber: whatsapp,
      place: place
    }
  };
}

function normalizeIndianMobile_(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.indexOf('91') === 0) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.indexOf('0') === 0) {
    digits = digits.slice(1);
  }
  if (/^[6-9]\d{9}$/.test(digits)) {
    return digits;
  }
  return '';
}

function isValidPastDob_(dobStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobStr)) {
    return false;
  }
  var parts = dobStr.split('-');
  var year = Number(parts[0]);
  var month = Number(parts[1]);
  var day = Number(parts[2]);

  if (year < 1920 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  var parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return false;
  }

  var todayStr = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  return dobStr <= todayStr;
}

function sanitizeCell_(value) {
  var str = String(value || '').trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function formatNow_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

/* ============================================================================
 * Spreadsheet Helpers
 * ==========================================================================*/

function getMainSheet_(ss) {
  var named = ss.getSheetByName(DEFAULT_SHEET_NAME);
  if (named) return named;

  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getName() !== SETTINGS_SHEET_NAME) {
      return sheets[i];
    }
  }
  return ss.insertSheet(DEFAULT_SHEET_NAME);
}

function ensureHeadersAndMap_(sheet) {
  var defaultHeaders = [
    'Registration ID',
    'Timestamp',
    'Name',
    'Date of Birth',
    'Contact Number',
    'WhatsApp Number',
    'Place'
  ];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(defaultHeaders);
    sheet.getRange(1, 1, 1, defaultHeaders.length).setFontWeight('bold');
  }

  var lastCol = Math.max(sheet.getLastColumn(), defaultHeaders.length);
  var rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var map = {
    registrationId: -1,
    timestamp: -1,
    name: -1,
    dob: -1,
    contactNumber: -1,
    whatsappNumber: -1,
    place: -1
  };

  for (var i = 0; i < rawHeaders.length; i++) {
    var h = String(rawHeaders[i] || '').toLowerCase().trim();
    if (!h) continue;
    if (map.registrationId === -1 && (h.indexOf('id') !== -1 || h.indexOf('reg') !== -1)) {
      map.registrationId = i;
    } else if (map.timestamp === -1 && (h.indexOf('time') !== -1 || h.indexOf('created') !== -1 || h === 'date')) {
      map.timestamp = i;
    } else if (map.name === -1 && h.indexOf('name') !== -1) {
      map.name = i;
    } else if (map.dob === -1 && (h.indexOf('birth') !== -1 || h.indexOf('dob') !== -1)) {
      map.dob = i;
    } else if (map.whatsappNumber === -1 && h.indexOf('whatsapp') !== -1) {
      map.whatsappNumber = i;
    } else if (map.contactNumber === -1 && (h.indexOf('contact') !== -1 || h.indexOf('phone') !== -1 || h.indexOf('mobile') !== -1)) {
      map.contactNumber = i;
    } else if (map.place === -1 && (h.indexOf('place') !== -1 || h.indexOf('location') !== -1 || h.indexOf('address') !== -1)) {
      map.place = i;
    }
  }

  var nextFreeCol = rawHeaders.filter(function (v) { return String(v || '').trim() !== ''; }).length;
  var requiredCols = [
    ['registrationId', 'Registration ID'],
    ['timestamp', 'Timestamp'],
    ['name', 'Name'],
    ['dob', 'Date of Birth'],
    ['contactNumber', 'Contact Number'],
    ['whatsappNumber', 'WhatsApp Number'],
    ['place', 'Place']
  ];

  for (var j = 0; j < requiredCols.length; j++) {
    var key = requiredCols[j][0];
    var label = requiredCols[j][1];
    if (map[key] === -1) {
      map[key] = nextFreeCol;
      sheet.getRange(1, nextFreeCol + 1).setValue(label).setFontWeight('bold');
      nextFreeCol++;
    }
  }

  return {
    colCount: Math.max(lastCol, nextFreeCol),
    map: map
  };
}

function buildRowArray_(layout, record) {
  var row = [];
  for (var i = 0; i < layout.colCount; i++) {
    row.push('');
  }
  row[layout.map.registrationId] = record.registrationId;
  row[layout.map.timestamp] = record.timestamp;
  row[layout.map.name] = record.name;
  row[layout.map.dob] = record.dob;
  row[layout.map.contactNumber] = record.contactNumber;
  row[layout.map.whatsappNumber] = record.whatsappNumber;
  row[layout.map.place] = record.place;
  return row;
}

function findExistingDuplicate_(sheet, layout, normalizedContact, ignoreRowNumber) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return null;

  var rows = sheet.getRange(2, 1, lastRow - 1, layout.colCount).getValues();
  for (var i = 0; i < rows.length; i++) {
    var rowNum = i + 2;
    if (rowNum === ignoreRowNumber) continue;
    var existingContact = normalizeIndianMobile_(rows[i][layout.map.contactNumber]);
    if (existingContact && existingContact === normalizedContact) {
      return {
        id: String(rows[i][layout.map.registrationId] || '').trim(),
        rowNumber: rowNum
      };
    }
  }
  return null;
}

function generateUniqueId_(sheet, layout) {
  var existingIds = {};
  var lastRow = sheet.getLastRow();
  var seq = Math.max(1, lastRow);

  if (lastRow > 1) {
    var idValues = sheet.getRange(2, layout.map.registrationId + 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idValues.length; i++) {
      var val = String(idValues[i][0] || '').trim();
      if (val) existingIds[val] = true;
    }
  }

  var candidate;
  do {
    var padded = ('0000' + seq).slice(-4);
    candidate = 'AMW-2026-' + padded;
    seq++;
  } while (existingIds[candidate]);

  return candidate;
}

function formatDateCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, TIMEZONE, 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function formatTimestampCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val || '').trim();
}

/* ============================================================================
 * Dynamic Event Settings (Settings Sheet)
 * ==========================================================================*/

function loadConfig_() {
  var cfg = {};
  var key;
  for (key in DEFAULT_CONFIG) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG, key)) {
      cfg[key] = DEFAULT_CONFIG[key];
    }
  }

  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var settingsSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
    if (!settingsSheet || settingsSheet.getLastRow() < 2) {
      return cfg;
    }

    var rows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i][0] || '').trim();
      var v = rows[i][1];
      if (!k || !Object.prototype.hasOwnProperty.call(cfg, k)) continue;
      if (k === 'isOpen') {
        cfg.isOpen = String(v).toLowerCase() !== 'false' && v !== false;
      } else {
        cfg[k] = String(v === undefined || v === null ? '' : v);
      }
    }
  } catch (err) {
    // Return defaults if Settings tab has not been created yet
  }
  return cfg;
}

function saveConfig_(nextConfig) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var settingsSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(SETTINGS_SHEET_NAME);
  }

  var keys = Object.keys(DEFAULT_CONFIG);
  var rows = [['Key', 'Value']];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var val = Object.prototype.hasOwnProperty.call(nextConfig, k) ? nextConfig[k] : DEFAULT_CONFIG[k];
    if (k === 'isOpen') {
      val = val === false || String(val).toLowerCase() === 'false' ? 'false' : 'true';
    } else {
      val = sanitizeCell_(String(val === undefined || val === null ? '' : val));
    }
    rows.push([k, val]);
  }

  settingsSheet.clearContents();
  settingsSheet.getRange(1, 1, rows.length, 2).setValues(rows);
  settingsSheet.getRange(1, 1, 1, 2).setFontWeight('bold');
  SpreadsheetApp.flush();
}

/* ============================================================================
 * Admin Authentication & Session Management
 * ==========================================================================*/

/**
 * Run once in the Apps Script editor (or set Script Property ADMIN_PASSWORD)
 * to configure the initial admin password securely.
 */
function setAdminPassword(newPassword) {
  var clean = String(newPassword || '').trim();
  if (clean.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  var salt = Utilities.getUuid();
  var hash = sha256Hex_(salt + ':' + clean);
  var props = PropertiesService.getScriptProperties();
  props.setProperties({
    ADMIN_PASSWORD_SALT: salt,
    ADMIN_PASSWORD_HASH: hash
  });
  props.deleteProperty('ADMIN_PASSWORD');
  return true;
}

function hasAdminPassword_() {
  var props = PropertiesService.getScriptProperties();
  return Boolean(props.getProperty('ADMIN_PASSWORD_HASH') || props.getProperty('ADMIN_PASSWORD'));
}

function verifyAdminPassword_(candidate) {
  var props = PropertiesService.getScriptProperties();
  var hash = props.getProperty('ADMIN_PASSWORD_HASH');
  var salt = props.getProperty('ADMIN_PASSWORD_SALT');

  if (hash && salt) {
    return sha256Hex_(salt + ':' + String(candidate || '')) === hash;
  }

  var plain = props.getProperty('ADMIN_PASSWORD');
  if (plain && String(candidate || '') === String(plain)) {
    // Upgrade plaintext Script Property to salted SHA-256 on first successful login
    setAdminPassword(plain);
    return true;
  }
  return false;
}

function sha256Hex_(input) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] + 256) % 256;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function handleAdminLogin_(payload) {
  if (!hasAdminPassword_()) {
    return {
      ok: false,
      needsSetup: true,
      message: 'Admin password is not configured yet in Apps Script Project Settings.'
    };
  }

  var cache = CacheService.getScriptCache();
  var attempts = Number(cache.get('amw_admin_fail_count') || '0');
  if (attempts >= MAX_LOGIN_ATTEMPTS) {
    return {
      ok: false,
      rateLimited: true,
      message: 'അനവധി തെറ്റായ ശ്രമങ്ങൾ. 5 മിനിറ്റിന് ശേഷം വീണ്ടും ശ്രമിക്കുക. / Too many failed attempts. Try again in 5 minutes.'
    };
  }

  var password = String(payload.password || '');
  if (!password || !verifyAdminPassword_(password)) {
    cache.put('amw_admin_fail_count', String(attempts + 1), 300);
    return {
      ok: false,
      message: 'തെറ്റായ പാസ്‌വേഡ്. / Incorrect admin password.'
    };
  }

  cache.remove('amw_admin_fail_count');
  var token = Utilities.getUuid() + '-' + Utilities.getUuid();
  cache.put('amw_sess_' + token, '1', SESSION_TTL_SECONDS);

  return {
    ok: true,
    token: token,
    expiresIn: SESSION_TTL_SECONDS
  };
}

function handleAdminLogout_(payload) {
  var token = String(payload.token || '').trim();
  if (token) {
    CacheService.getScriptCache().remove('amw_sess_' + token);
  }
  return { ok: true };
}

function withAdminAuth_(payload, handler) {
  var token = String((payload && payload.token) || '').trim();
  if (!token || CacheService.getScriptCache().get('amw_sess_' + token) !== '1') {
    return {
      ok: false,
      unauthorized: true,
      message: 'സെഷൻ അവസാനിച്ചു. ദയവായി വീണ്ടും ലോഗിൻ ചെയ്യുക. / Session expired. Please sign in again.'
    };
  }
  // Refresh TTL on active use
  CacheService.getScriptCache().put('amw_sess_' + token, '1', SESSION_TTL_SECONDS);
  return handler(payload);
}

/* ============================================================================
 * Authenticated Admin Operations
 * ==========================================================================*/

function handleAdminDashboard_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = getMainSheet_(ss);
  var layout = ensureHeadersAndMap_(sheet);
  var config = loadConfig_();

  var registrations = [];
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var rows = sheet.getRange(2, 1, lastRow - 1, layout.colCount).getValues();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var name = String(r[layout.map.name] || '').trim();
      var contact = normalizeIndianMobile_(r[layout.map.contactNumber]) || String(r[layout.map.contactNumber] || '').replace(/^'/, '').trim();
      if (!name && !contact) continue;
      registrations.push({
        rowNumber: i + 2,
        registrationId: String(r[layout.map.registrationId] || '').trim(),
        timestamp: formatTimestampCell_(r[layout.map.timestamp]),
        name: name,
        dob: formatDateCell_(r[layout.map.dob]),
        contactNumber: contact,
        whatsappNumber: normalizeIndianMobile_(r[layout.map.whatsappNumber]) || String(r[layout.map.whatsappNumber] || '').replace(/^'/, '').trim(),
        place: String(r[layout.map.place] || '').trim()
      });
    }
  }

  return {
    ok: true,
    config: config,
    registrations: registrations.reverse()
  };
}

function handleAdminUpdateConfig_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var current = loadConfig_();
    var incoming = payload.config || {};
    var next = {};
    var keys = Object.keys(DEFAULT_CONFIG);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (Object.prototype.hasOwnProperty.call(incoming, k)) {
        next[k] = incoming[k];
      } else {
        next[k] = current[k];
      }
    }
    saveConfig_(next);
    return {
      ok: true,
      config: loadConfig_(),
      message: 'ക്രമീകരണങ്ങൾ വിജയകരമായി അപ്ഡേറ്റ് ചെയ്തു. / Settings updated successfully.'
    };
  } finally {
    lock.releaseLock();
  }
}

function handleAdminSaveRegistration_(payload) {
  var validation = validatePayload_(payload);
  if (!validation.ok) return validation;

  var clean = validation.data;
  var rowNumber = Number(payload.rowNumber || 0);

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getMainSheet_(ss);
    var layout = ensureHeadersAndMap_(sheet);

    var duplicate = findExistingDuplicate_(sheet, layout, clean.contactNumber, rowNumber > 1 ? rowNumber : -1);
    if (duplicate) {
      return {
        ok: false,
        message: 'ഈ ഫോൺ നമ്പർ (' + clean.contactNumber + ') മറ്റൊരു രജിസ്ട്രേഷനിൽ ഉപയോഗിച്ചിട്ടുണ്ട്.'
      };
    }

    if (rowNumber >= 2 && rowNumber <= sheet.getLastRow()) {
      var existingRow = sheet.getRange(rowNumber, 1, 1, layout.colCount).getValues()[0];
      existingRow[layout.map.name] = sanitizeCell_(clean.name);
      existingRow[layout.map.dob] = clean.dob;
      existingRow[layout.map.contactNumber] = "'" + clean.contactNumber;
      existingRow[layout.map.whatsappNumber] = "'" + clean.whatsappNumber;
      existingRow[layout.map.place] = sanitizeCell_(clean.place);
      sheet.getRange(rowNumber, 1, 1, layout.colCount).setValues([existingRow]);
      SpreadsheetApp.flush();
      return { ok: true, message: 'വിവരങ്ങൾ അപ്ഡേറ്റ് ചെയ്തു. / Registration updated.' };
    }

    var regId = generateUniqueId_(sheet, layout);
    var timestamp = formatNow_();
    var rowValues = buildRowArray_(layout, {
      registrationId: regId,
      timestamp: timestamp,
      name: sanitizeCell_(clean.name),
      dob: clean.dob,
      contactNumber: "'" + clean.contactNumber,
      whatsappNumber: "'" + clean.whatsappNumber,
      place: sanitizeCell_(clean.place)
    });
    sheet.appendRow(rowValues);
    SpreadsheetApp.flush();
    return {
      ok: true,
      registrationId: regId,
      message: 'പുതിയ രജിസ്ട്രേഷൻ ചേർത്തു. / Registration added.'
    };
  } finally {
    lock.releaseLock();
  }
}

function handleAdminDeleteRegistration_(payload) {
  var rowNumber = Number(payload.rowNumber || 0);
  if (rowNumber < 2) {
    return { ok: false, message: 'Invalid row number.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getMainSheet_(ss);
    if (rowNumber > sheet.getLastRow()) {
      return { ok: false, message: 'Row not found.' };
    }
    sheet.deleteRow(rowNumber);
    SpreadsheetApp.flush();
    return { ok: true, message: 'രജിസ്ട്രേഷൻ നീക്കം ചെയ്തു. / Registration deleted.' };
  } finally {
    lock.releaseLock();
  }
}

function handleAdminChangePassword_(payload) {
  var currentPassword = String(payload.currentPassword || '');
  var newPassword = String(payload.newPassword || '').trim();

  if (!verifyAdminPassword_(currentPassword)) {
    return { ok: false, message: 'നിലവിലെ പാസ്‌വേഡ് തെറ്റാണ്. / Current password is incorrect.' };
  }
  if (newPassword.length < 6) {
    return { ok: false, message: 'പുതിയ പാസ്‌വേഡിന് കുറഞ്ഞത് 6 അക്ഷരങ്ങൾ വേണം. / New password must be at least 6 characters.' };
  }

  setAdminPassword(newPassword);
  return { ok: true, message: 'അഡ്മിൻ പാസ്‌വേഡ് മാറ്റിയിരിക്കുന്നു. / Admin password updated.' };
}

function handleRequestPasswordReset_() {
  var cache = CacheService.getScriptCache();
  if (cache.get('amw_pw_reset_cooldown') === '1') {
    return {
      ok: false,
      message: 'Please wait 60 seconds before requesting another reset code.'
    };
  }

  var ownerEmail = '';
  try {
    ownerEmail = Session.getEffectiveUser().getEmail();
  } catch (e) {}

  if (!ownerEmail) {
    return {
      ok: false,
      needsManualReset: true,
      message: 'Owner email is unavailable. Please update ADMIN_PASSWORD in Apps Script Project Settings -> Script Properties.'
    };
  }

  var code = String(Math.floor(100000 + Math.random() * 900000));
  cache.put('amw_pw_reset_code', sha256Hex_(code), 600);
  cache.put('amw_pw_reset_attempts', '0', 600);
  cache.put('amw_pw_reset_cooldown', '1', 60);

  try {
    MailApp.sendEmail({
      to: ownerEmail,
      subject: 'Al Mawadda Admin — Password Reset Code',
      body:
        'Your Al Mawadda Admin password reset verification code is: ' + code + '\n\n' +
        'This code expires in 10 minutes. If you did not request this, you can safely ignore this email.'
    });
  } catch (mailErr) {
    cache.remove('amw_pw_reset_code');
    cache.remove('amw_pw_reset_cooldown');
    return {
      ok: false,
      needsManualReset: true,
      message: 'Email permission is not authorized yet in Apps Script. Run any function once in Apps Script Editor to authorize MailApp, or update ADMIN_PASSWORD in Project Settings -> Script Properties.'
    };
  }

  var parts = ownerEmail.split('@');
  var masked = parts[0].slice(0, 2) + '***@' + (parts[1] || '');
  return {
    ok: true,
    maskedEmail: masked,
    message: 'A 6-digit verification code has been sent to ' + masked + '.'
  };
}

function handleCompletePasswordReset_(payload) {
  var code = String((payload && payload.code) || '').trim();
  var newPassword = String((payload && payload.newPassword) || '').trim();

  if (!/^\d{6}$/.test(code)) {
    return { ok: false, message: 'Enter the 6-digit verification code sent to your email.' };
  }
  if (newPassword.length < 6) {
    return { ok: false, message: 'New password must be at least 6 characters.' };
  }

  var cache = CacheService.getScriptCache();
  var storedHash = cache.get('amw_pw_reset_code');
  if (!storedHash) {
    return { ok: false, message: 'Verification code expired or not requested. Request a new code.' };
  }

  var attempts = Number(cache.get('amw_pw_reset_attempts') || '0');
  if (attempts >= 5) {
    cache.remove('amw_pw_reset_code');
    return { ok: false, message: 'Too many invalid code attempts. Request a new verification code.' };
  }

  if (sha256Hex_(code) !== storedHash) {
    cache.put('amw_pw_reset_attempts', String(attempts + 1), 600);
    return { ok: false, message: 'Invalid verification code.' };
  }

  cache.remove('amw_pw_reset_code');
  cache.remove('amw_pw_reset_attempts');
  cache.remove('amw_admin_fail_count');
  setAdminPassword(newPassword);

  return {
    ok: true,
    message: 'Password has been reset successfully. You can now sign in with your new password.'
  };
}
