/**
 * Coimbatore Chess Centre — Google Sheets -> Supabase Attendance Sync
 * -------------------------------------------------------------------
 * Paste this entire file into your Google Sheet's:
 *   Extensions -> Apps Script -> Code.gs
 *
 * Setup (one time):
 *   1. Fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and DEFAULT_COACH_NAME below
 *      (or store SUPABASE_SERVICE_ROLE_KEY in Project Settings -> Script Properties).
 *   2. Optionally attach an Installable Trigger:
 *        Triggers -> Add Trigger -> onFormSubmit -> From spreadsheet -> On form submit
 *   3. To re-run missed rows (e.g., 12/20/2026), select `resyncPendingRows` or
 *      `resyncDecember20Rows` from the function dropdown and click Run.
 *
 * Columns matched (case-insensitive):
 *   - Timestamp
 *   - Student Name
 *   - Date of class
 *   - Time of class
 *   - Duration of class
 *   - Topic Covered
 *   - Sync Status  (auto-created if missing!)
 *
 * Schema note:
 *   - public.students uses `full_name` (NOT `name`).
 *   - public.attendance_logs uses `session_date`, `session_time`, `coach_id`,
 *     `batch_id`, `status`, `classes_deducted`, and `notes`.
 */

const CONFIG = {
  SUPABASE_URL: 'https://YOUR_PROJECT_ID.supabase.co', // <-- replace
  // Recommended: leave blank and store SUPABASE_SERVICE_ROLE_KEY in Script Properties
  SUPABASE_SERVICE_ROLE_KEY: '',
  // Set DEFAULT_COACH_ID to force a specific coach UUID, or leave blank to use student.assigned_coach_id
  DEFAULT_COACH_ID: '',
  // Sheet tab name (leave blank to use the active/first sheet)
  SHEET_NAME: '',
  // Set true to deduct 1 class from balance_classes per synced row (via DB trigger)
  DEDUCT_CLASSES_ON_SYNC: true,
  // Date parsing assumption when string dates are ambiguous (e.g. 05/06/2026): 'MDY' or 'DMY'
  STRING_DATE_ORDER: 'MDY',
};

function getServiceKey_() {
  const propKey = PropertiesService.getScriptProperties().getProperty('SUPABASE_SERVICE_ROLE_KEY');
  const key = (propKey || CONFIG.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!key) {
    throw new Error(
      'Missing SUPABASE_SERVICE_ROLE_KEY. Set it in Script Properties or CONFIG.SUPABASE_SERVICE_ROLE_KEY.',
    );
  }
  return key;
}

function getSupabaseHeaders_() {
  const key = getServiceKey_();
  return {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

/**
 * Strips "- Group", "- Group session", and any parenthetical tags like "(USA)" or "(Mali)"
 * even when there is no space before the parenthesis.
 *
 * Examples:
 *   "Dhatshigha Mohanraj - Group(Mali)" -> "Dhatshigha Mohanraj"
 *   "Parth Shah (USA)"                  -> "Parth Shah"
 */
function cleanStudentName(raw) {
  return String(raw || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*[-–—]\s*Group(?:\s+session)?\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey_(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2_(n) {
  return String(n).padStart(2, '0');
}

function parseClassDate_(value, tz) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
  }
  const s = String(value).trim();
  if (!s) return null;

  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return iso[1] + '-' + pad2_(Number(iso[2])) + '-' + pad2_(Number(iso[3]));
  }

  const parts = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (parts) {
    const a = Number(parts[1]);
    const b = Number(parts[2]);
    let y = Number(parts[3]);
    if (y < 100) y += 2000;

    let m;
    let d;
    if (CONFIG.STRING_DATE_ORDER === 'DMY') {
      d = a;
      m = b;
      if (m > 12 && d <= 12) {
        m = a;
        d = b;
      }
    } else {
      m = a;
      d = b;
      if (m > 12 && d <= 12) {
        d = a;
        m = b;
      }
    }
    return y + '-' + pad2_(m) + '-' + pad2_(d);
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz, 'yyyy-MM-dd');
  }
  return null;
}

function parseClassTime_(value, tz) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, tz, 'HH:mm');
  }
  const s = String(value).trim();
  if (!s) return null;

  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampm) {
    let h = Number(ampm[1]);
    const min = Number(ampm[2]);
    const suffix = ampm[4].toUpperCase();
    if (suffix === 'PM' && h !== 12) h += 12;
    if (suffix === 'AM' && h === 12) h = 0;
    return pad2_(h) + ':' + pad2_(min);
  }

  const h24 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24) {
    return pad2_(Number(h24[1])) + ':' + pad2_(Number(h24[2]));
  }
  return null;
}

function parseDurationMinutes_(value) {
  if (value === null || value === undefined || value === '') return null;
  const s = String(value).trim();
  const hrMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i);
  if (hrMatch) return Math.round(Number(hrMatch[1]) * 60);
  const numMatch = s.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const mins = Math.round(Number(numMatch[1]));
    return mins > 0 ? mins : null;
  }
  return null;
}

function getSheetAndColumns_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = CONFIG.SHEET_NAME ? ss.getSheetByName(CONFIG.SHEET_NAME) : ss.getSheets()[0];
  if (!sheet) {
    throw new Error('Could not find sheet: ' + (CONFIG.SHEET_NAME || '(first sheet)'));
  }

  const lastCol = Math.max(1, sheet.getLastColumn());
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h || '').trim());

  const findCol = (candidates) => {
    const lower = headers.map((h) => h.toLowerCase());
    for (const c of candidates) {
      const exact = lower.indexOf(c);
      if (exact >= 0) return exact + 1; // 1-based column index
    }
    for (const c of candidates) {
      const partial = lower.findIndex((h) => h.includes(c));
      if (partial >= 0) return partial + 1;
    }
    return -1;
  };

  let statusCol = findCol(['sync status']);
  if (statusCol < 0) {
    statusCol = lastCol + 1;
    sheet.getRange(1, statusCol).setValue('Sync Status');
  }

  return {
    sheet,
    tz: ss.getSpreadsheetTimeZone() || 'Asia/Kolkata',
    cols: {
      student: findCol(['student name', 'student']),
      date: findCol(['date of class', 'class date', 'session date', 'date']),
      time: findCol(['time of class', 'class time', 'session time', 'time']),
      duration: findCol(['duration of class', 'duration']),
      topic: findCol(['topic covered', 'topic', 'notes']),
      status: statusCol,
    },
  };
}

function fetchAllStudentsMap_() {
  const url =
    CONFIG.SUPABASE_URL.replace(/\/+$/, '') +
    '/rest/v1/students?select=id,full_name,assigned_coach_id,primary_batch_id&limit=2000';
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: getSupabaseHeaders_(),
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error('Failed to fetch students (' + res.getResponseCode() + '): ' + res.getContentText());
  }

  const list = JSON.parse(res.getContentText()) || [];
  const map = {};
  for (const s of list) {
    const key = normalizeKey_(s.full_name);
    if (key) map[key] = s;
  }
  return map;
}

function attendanceDuplicateExists_(studentId, sessionDate, sessionTime) {
  let url =
    CONFIG.SUPABASE_URL.replace(/\/+$/, '') +
    '/rest/v1/attendance_logs?select=id,session_time' +
    '&student_id=eq.' + encodeURIComponent(studentId) +
    '&session_date=eq.' + encodeURIComponent(sessionDate);

  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: getSupabaseHeaders_(),
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    return false;
  }

  const existing = JSON.parse(res.getContentText()) || [];
  const targetTime = sessionTime ? sessionTime.slice(0, 5) : '';
  return existing.some((row) => {
    const rowTime = row.session_time ? String(row.session_time).slice(0, 5) : '';
    return rowTime === targetTime;
  });
}

function syncSingleRow_(sheet, rowNum, cols, tz, studentsMap) {
  const maxCol = Math.max(
    cols.student,
    cols.date,
    cols.time,
    cols.duration,
    cols.topic,
    cols.status,
  );
  const rowValues = sheet.getRange(rowNum, 1, 1, maxCol).getValues()[0];
  const getVal = (col1) => (col1 > 0 ? rowValues[col1 - 1] : '');

  const rawStudent = getVal(cols.student);
  const cleanedName = cleanStudentName(rawStudent);
  const sessionDate = parseClassDate_(getVal(cols.date), tz);
  const sessionTime = parseClassTime_(getVal(cols.time), tz);
  const durationMins = parseDurationMinutes_(getVal(cols.duration));
  const topic = String(getVal(cols.topic) || '').trim();

  const writeStatus = (msg) => {
    sheet.getRange(rowNum, cols.status).setValue(msg);
  };

  if (!cleanedName) {
    writeStatus('Skipped: Student name is blank');
    return;
  }

  if (!sessionDate) {
    writeStatus('Skipped: Invalid date ("' + getVal(cols.date) + '")');
    return;
  }

  // Case-insensitive match against public.students.full_name
  const student = studentsMap[normalizeKey_(cleanedName)];
  if (!student) {
    writeStatus('Skipped: Student not found (' + cleanedName + ')');
    return;
  }

  if (attendanceDuplicateExists_(student.id, sessionDate, sessionTime)) {
    writeStatus('Synced (already exists)');
    return;
  }

  const notesParts = [];
  if (durationMins) notesParts.push(durationMins + ' mins');
  if (topic) notesParts.push(topic);

  const payload = {
    student_id: student.id,
    coach_id: CONFIG.DEFAULT_COACH_ID || student.assigned_coach_id || null,
    batch_id: student.primary_batch_id || null,
    session_date: sessionDate,
    session_time: sessionTime || null,
    status: 'present',
    classes_deducted: CONFIG.DEDUCT_CLASSES_ON_SYNC ? 1 : 0,
    notes: notesParts.length > 0 ? notesParts.join(' · ') : null,
  };

  const url = CONFIG.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/attendance_logs';
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    headers: getSupabaseHeaders_(),
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  if (code >= 200 && code < 300) {
    writeStatus('Synced');
  } else {
    writeStatus('Error (' + code + '): ' + res.getContentText().slice(0, 220));
  }
}

/**
 * Automatic trigger handler for Google Form submissions.
 */
function onFormSubmit(e) {
  const { sheet, tz, cols } = getSheetAndColumns_();
  const rowNum = e && e.range ? e.range.getRow() : sheet.getLastRow();
  if (rowNum <= 1) return;

  try {
    const studentsMap = fetchAllStudentsMap_();
    syncSingleRow_(sheet, rowNum, cols, tz, studentsMap);
  } catch (err) {
    sheet.getRange(rowNum, cols.status).setValue('Error: ' + (err.message || err));
  }
}

/**
 * Re-run every row whose "Sync Status" is blank or did not succeed yet.
 */
function resyncPendingRows() {
  const { sheet, tz, cols } = getSheetAndColumns_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;

  const studentsMap = fetchAllStudentsMap_();
  const statuses = sheet.getRange(2, cols.status, lastRow - 1, 1).getValues();

  for (let i = 0; i < statuses.length; i++) {
    const statusText = String(statuses[i][0] || '').trim();
    if (statusText === 'Synced' || statusText === 'Synced (already exists)') continue;
    syncSingleRow_(sheet, i + 2, cols, tz, studentsMap);
  }
}

/**
 * Convenience helper: re-run only rows dated 2026-12-20 (12/20/2026).
 */
function resyncDecember20Rows() {
  resyncByDate('2026-12-20');
}

function resyncByDate(targetIsoDate) {
  const { sheet, tz, cols } = getSheetAndColumns_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;

  const studentsMap = fetchAllStudentsMap_();
  const dateValues = sheet.getRange(2, cols.date, lastRow - 1, 1).getValues();

  for (let i = 0; i < dateValues.length; i++) {
    const parsed = parseClassDate_(dateValues[i][0], tz);
    if (parsed !== targetIsoDate) continue;
    syncSingleRow_(sheet, i + 2, cols, tz, studentsMap);
  }
}
