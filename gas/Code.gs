/**
 * Al Mawadda — Pre-Marital Course Registration Backend
 * Google Apps Script Web App connected to existing Google Spreadsheet.
 *
 * Organizer: Kolappa Mahallu Muslim Jama-ath Committee
 * Program: Al Mawadda Pre-Marital Course | December 2026 | Wayanad Resort
 */

var SPREADSHEET_ID = '1u0F4xXS4TkYyeTXXJ0p8O0xR5DFayKPZhsRWJSQIQoA';
var DEFAULT_SHEET_NAME = 'Registrations';
var TEST_SHEET_NAME = 'Test_Registrations';
var TIMEZONE = 'Asia/Kolkata';
var FAVICON_URL = 'https://afvndesigns.github.io/al-mawadda/favicon-32x32.png';

/**
 * Serves the registration web app HTML.
 * Note: Apps Script HtmlOutput.addMetaTag only allows specific tags such as "viewport".
 * Custom Open Graph / social meta tags are hosted on the GitHub Pages portal.
 */
function doGet() {
  var output = HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('അൽ മവദ്ദ | പ്രീ മാരിറ്റൽ കോഴ്സ്')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);

  if (typeof output.setFaviconUrl === 'function') {
    output.setFaviconUrl(FAVICON_URL);
  }
  return output;
}

/**
 * Optional JSON POST endpoint using the exact same validation and storage pipeline.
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
  return jsonResponse_(handleRegistration_(payload));
}

/**
 * Primary google.script.run entry point from Index.html.
 */
function registerParticipant(payload) {
  return handleRegistration_(payload);
}

/**
 * Backward-compatible alias in case older clients call submitRegistration.
 */
function submitRegistration(payload) {
  return handleRegistration_(payload);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Core validation, deduplication, ID generation, and spreadsheet append logic.
 */
function handleRegistration_(payload) {
  payload = payload || {};
  var validation = validatePayload_(payload);
  if (!validation.ok) {
    return validation;
  }

  var clean = validation.data;
  var isDryRun = payload.dryRun === true || payload.dryRun === 'true';
  var isTestMode = payload.testMode === true || payload.testMode === 'true';

  if (isDryRun) {
    return {
      ok: true,
      dryRun: true,
      registrationId: 'AMW-2026-TEST',
      timestamp: formatNow_(),
      participant: clean,
      message: 'Dry-run validation passed without writing to Google Sheets.'
    };
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (lockErr) {
    return {
      ok: false,
      message: 'സിസ്റ്റം ഇപ്പോൾ തിരക്കിലാണ്. ദയവായി കുറച്ച് നിമിഷങ്ങൾക്ക് ശേഷം വീണ്ടും ശ്രമിക്കുക. / Server is busy, please try again.'
    };
  }

  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getTargetSheet_(ss, isTestMode);
    var layout = ensureHeadersAndMap_(sheet);

    var existing = findExistingDuplicate_(sheet, layout, clean.contactNumber);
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
      testMode: isTestMode,
      message: 'രജിസ്ട്രേഷൻ വിജയകരമായി പൂർത്തിയായി! / Registration completed successfully!'
    };
  } catch (err) {
    return {
      ok: false,
      message: 'രജിസ്ട്രേഷൻ സേവ് ചെയ്യുന്നതിൽ പിശക് സംഭവിച്ചു. ദയവായി വീണ്ടും ശ്രമിക്കുക. / Failed to save registration.'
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

function getTargetSheet_(ss, isTestMode) {
  if (isTestMode) {
    var testSheet = ss.getSheetByName(TEST_SHEET_NAME);
    if (!testSheet) {
      testSheet = ss.insertSheet(TEST_SHEET_NAME);
    }
    return testSheet;
  }
  return ss.getSheetByName(DEFAULT_SHEET_NAME) || ss.getSheets()[0];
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

  // Fallback indices if custom headers were partial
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

function findExistingDuplicate_(sheet, layout, normalizedContact) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return null;
  }
  var rows = sheet.getRange(2, 1, lastRow - 1, layout.colCount).getValues();
  for (var i = 0; i < rows.length; i++) {
    var existingContact = normalizeIndianMobile_(rows[i][layout.map.contactNumber]);
    if (existingContact && existingContact === normalizedContact) {
      return {
        id: String(rows[i][layout.map.registrationId] || '').trim()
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
      if (val) {
        existingIds[val] = true;
      }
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
