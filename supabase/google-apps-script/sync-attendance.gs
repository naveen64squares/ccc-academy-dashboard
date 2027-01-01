/**
 * Coimbatore Chess Centre — Multi-Coach Google Sheets -> Supabase Attendance Sync
 * -------------------------------------------------------------------------------
 * Works for ALL coaches (Santhosh, John, Suba Shree, Harini, and any future coach)!
 * Paste this entire file into your Google Sheet's:
 *   Extensions -> Apps Script -> Code.gs
 *
 * Two supported modes:
 *   MODE A (Recommended — Edge Function webhook):
 *     Set WEBHOOK_URL = 'https://oepmrbisthbcayuokbvi.supabase.co/functions/v1/ingest-attendance'
 *     Store ATTENDANCE_WEBHOOK_SECRET in Script Properties.
 *     Dynamically resolves coach_email / coach_name, student_name, deducts 1 class,
 *     calculates coach_fee from Master Admin's configured rate, and skips duplicates.
 *
 *   MODE B (Direct Supabase REST — fallback if WEBHOOK_URL is blank):
 *     Set SUPABASE_URL and store SUPABASE_SERVICE_ROLE_KEY in Script Properties.
 *
 * Supported Google Sheet columns (case-insensitive, any order):
 *   - Timestamp
 *   - Coach Email (optional — highest priority for coach matching)
 *   - Coach Name / Coach (optional — e.g. "Coach Santhosh" or "John Christopher")
 *   - Student Name (auto-strips "- Group(Mali)", "(USA)", etc.)
 *   - Date of class
 *   - Time of class
 *   - Duration of class
 *   - Topic Covered
 *   - Status (optional — defaults to "Present")
 *   - Sync Status (auto-created if missing!)
 */

const CONFIG = {
  // Option A (recommended): Supabase Edge Function URL
  WEBHOOK_URL: 'https://oepmrbisthbcayuokbvi.supabase.co/functions/v1/ingest-attendance',
  ATTENDANCE_WEBHOOK_SECRET: '', // Prefer storing in Script Properties!

  // Option B (only used if WEBHOOK_URL is cleared)
  SUPABASE_URL: 'https://oepmrbisthbcayuokbvi.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: '', // Prefer storing in Script Properties!

  // Optional sheet-level defaults if a coach-specific Google Form has no Coach column
  DEFAULT_COACH_EMAIL: '',
  DEFAULT_COACH_NAME: '', // e.g. 'Santhosh' or 'John Christopher'

  SHEET_NAME: '', // leave blank for first tab
  DEDUCT_CLASSES_ON_SYNC: true,
  STRING_DATE_ORDER: 'MDY', // 'MDY' or 'DMY'
};

function getProp_(name, fallback) {
  const fromProps = PropertiesService.getScriptProperties().getProperty(name);
  return String(fromProps || fallback || '').trim();
}

function cleanStudentName(raw) {
  return String(raw || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*[-–—]\s*(?:group(?:\s+session)?|batch|private|1[- ]?on[- ]?1|online|offline|trial|demo)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCoachName(raw) {
  return String(raw || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^(?:coach|gm|im|wgm|wim|fm|wfm|cm|nm|fide\s+trainer)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey_(str) {
  return String(str || '').toLowerCase().replace(/\s+/g, ' ').trim();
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
  if (iso) return iso[1] + '-' + pad2_(Number(iso[2])) + '-' + pad2_(Number(iso[3]));
  const parts = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (parts) {
    const a = Number(parts[1]);
    const b = Number(parts[2]);
    let y = Number(parts[3]);
    if (y < 100) y += 2000;
    let m = CONFIG.STRING_DATE_ORDER === 'DMY' ? b : a;
    let d = CONFIG.STRING_DATE_ORDER === 'DMY' ? a : b;
    if (m > 12 && d <= 12) { const t = m; m = d; d = t; }
    return y + '-' + pad2_(m) + '-' + pad2_(d);
  }
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : Utilities.formatDate(parsed, tz, 'yyyy-MM-dd');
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
    const suf = ampm[4].toUpperCase();
    if (suf === 'PM' && h !== 12) h += 12;
    if (suf === 'AM' && h === 12) h = 0;
    return pad2_(h) + ':' + pad2_(min);
  }
  const h24 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return h24 ? pad2_(Number(h24[1])) + ':' + pad2_(Number(h24[2])) : null;
}

function parseDurationMinutes_(value) {
  if (value === null || value === undefined || value === '') return null;
  const s = String(value).trim();
  const hr = s.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i);
  if (hr) return Math.round(Number(hr[1]) * 60);
  const num = s.match(/(\d+(?:\.\d+)?)/);
  return num && Number(num[1]) > 0 ? Math.round(Number(num[1])) : null;
}

function getSheetAndColumns_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = CONFIG.SHEET_NAME ? ss.getSheetByName(CONFIG.SHEET_NAME) : ss.getSheets()[0];
  if (!sheet) throw new Error('Sheet not found: ' + (CONFIG.SHEET_NAME || '(first sheet)'));

  const lastCol = Math.max(1, sheet.getLastColumn());
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h || '').trim());

  const findCol = (candidates) => {
    const lower = headers.map((h) => h.toLowerCase());
    for (const c of candidates) {
      const exact = lower.indexOf(c);
      if (exact >= 0) return exact + 1;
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
      coachEmail: findCol(['coach email', 'instructor email']),
      coachName: findCol(['coach name', 'coach', 'instructor']),
      student: findCol(['student name', 'student']),
      date: findCol(['date of class', 'class date', 'session date', 'date']),
      time: findCol(['time of class', 'class time', 'session time', 'time']),
      duration: findCol(['duration of class', 'duration']),
      topic: findCol(['topic covered', 'topic', 'notes']),
      attendanceStatus: findCol(['attendance status', 'class status']),
      syncStatus: statusCol,
    },
  };
}

function syncRowViaWebhook_(sheet, rowNum, cols, tz) {
  const lastCol = sheet.getLastColumn();
  const rowValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const getVal = (col1) => (col1 > 0 ? rowValues[col1 - 1] : '');
  const writeStatus = (msg) => sheet.getRange(rowNum, cols.syncStatus).setValue(msg);

  const rawStudent = String(getVal(cols.student) || '').trim();
  const sessionDate = parseClassDate_(getVal(cols.date), tz);
  const sessionTime = parseClassTime_(getVal(cols.time), tz);
  const rawDuration = String(getVal(cols.duration) || '').trim();
  const durationMinutes = parseDurationMinutes_(rawDuration);
  const topic = String(getVal(cols.topic) || '').trim();
  const coachEmail = String(getVal(cols.coachEmail) || CONFIG.DEFAULT_COACH_EMAIL || '').trim();
  const coachName = String(getVal(cols.coachName) || CONFIG.DEFAULT_COACH_NAME || '').trim();
  const statusRaw = String(getVal(cols.attendanceStatus) || 'present').trim();

  if (!rawStudent) { writeStatus('Skipped: Student name is blank'); return; }
  if (!sessionDate) { writeStatus('Skipped: Invalid date ("' + getVal(cols.date) + '")'); return; }

  const payload = {
    coach_email: coachEmail || undefined,
    coach_name: coachName || undefined,
    student_name: rawStudent,
    session_date: sessionDate,
    session_time: sessionTime || undefined,
    duration_minutes: durationMinutes || undefined,
    duration: rawDuration || undefined,
    topic: topic || undefined,
    status: statusRaw || 'present',
    deduct_class: CONFIG.DEDUCT_CLASSES_ON_SYNC,
    date_order: CONFIG.STRING_DATE_ORDER,
  };

  const secret = getProp_('ATTENDANCE_WEBHOOK_SECRET', CONFIG.ATTENDANCE_WEBHOOK_SECRET);
  const serviceKey = getProp_('SUPABASE_SERVICE_ROLE_KEY', CONFIG.SUPABASE_SERVICE_ROLE_KEY);
  const headers = { 'Content-Type': 'application/json' };
  if (secret) headers['x-webhook-secret'] = secret;
  if (serviceKey) headers['Authorization'] = 'Bearer ' + serviceKey;

  const res = UrlFetchApp.fetch(CONFIG.WEBHOOK_URL, {
    method: 'post',
    headers: headers,
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  let body = {};
  try { body = JSON.parse(res.getContentText() || '{}'); } catch (e) {}

  if (code >= 200 && code < 300) {
    writeStatus(body.message || 'Synced');
  } else {
    const sug = Array.isArray(body.suggestions) && body.suggestions.length
      ? ' | Did you mean: ' + body.suggestions.join(', ')
      : '';
    writeStatus('Error (' + code + '): ' + (body.error || res.getContentText().slice(0, 180)) + sug);
  }
}

function getDirectHeaders_() {
  const key = getProp_('SUPABASE_SERVICE_ROLE_KEY', CONFIG.SUPABASE_SERVICE_ROLE_KEY);
  if (!key) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY in Script Properties.');
  return {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

function syncRowDirect_(sheet, rowNum, cols, tz, studentsMap, coachesList) {
  const lastCol = sheet.getLastColumn();
  const rowValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const getVal = (col1) => (col1 > 0 ? rowValues[col1 - 1] : '');
  const writeStatus = (msg) => sheet.getRange(rowNum, cols.syncStatus).setValue(msg);

  const cleanedStudent = cleanStudentName(getVal(cols.student));
  const sessionDate = parseClassDate_(getVal(cols.date), tz);
  const sessionTime = parseClassTime_(getVal(cols.time), tz);
  const durationMins = parseDurationMinutes_(getVal(cols.duration));
  const topic = String(getVal(cols.topic) || '').trim();
  const coachEmail = normalizeKey_(getVal(cols.coachEmail) || CONFIG.DEFAULT_COACH_EMAIL);
  const coachName = normalizeKey_(cleanCoachName(getVal(cols.coachName) || CONFIG.DEFAULT_COACH_NAME));

  if (!cleanedStudent) { writeStatus('Skipped: Student name is blank'); return; }
  if (!sessionDate) { writeStatus('Skipped: Invalid date ("' + getVal(cols.date) + '")'); return; }

  const student = studentsMap[normalizeKey_(cleanedStudent)];
  if (!student) { writeStatus('Skipped: Student not found (' + cleanedStudent + ')'); return; }

  let coach = null;
  if (coachEmail) {
    coach = coachesList.find((c) => normalizeKey_(c.email) === coachEmail) || null;
    if (!coach) { writeStatus('Skipped: Coach email not found (' + coachEmail + ')'); return; }
  } else if (coachName) {
    coach = coachesList.find((c) => normalizeKey_(cleanCoachName(c.name)) === coachName) || null;
    if (!coach) {
      const partial = coachesList.filter((c) => normalizeKey_(c.name).includes(coachName));
      if (partial.length === 1) coach = partial[0];
    }
    if (!coach) { writeStatus('Skipped: Coach not found (' + coachName + ')'); return; }
  } else if (student.assigned_coach_id) {
    coach = coachesList.find((c) => c.id === student.assigned_coach_id) || null;
  }

  if (!coach) { writeStatus('Skipped: No coach matched for ' + cleanedStudent); return; }

  const dupUrl = CONFIG.SUPABASE_URL.replace(/\/+$/, '') +
    '/rest/v1/attendance_logs?select=id,session_time&student_id=eq.' +
    encodeURIComponent(student.id) + '&session_date=eq.' + encodeURIComponent(sessionDate);
  const dupRes = UrlFetchApp.fetch(dupUrl, { method: 'get', headers: getDirectHeaders_(), muteHttpExceptions: true });
  const existing = dupRes.getResponseCode() < 300 ? (JSON.parse(dupRes.getContentText()) || []) : [];
  const tKey = sessionTime ? sessionTime.slice(0, 5) : '';
  if (existing.some((r) => (r.session_time ? String(r.session_time).slice(0, 5) : '') === tKey)) {
    writeStatus('Synced (already exists)');
    return;
  }

  const classesToDeduct =
    durationMins && durationMins > 0 ? Math.round((durationMins / 60) * 100) / 100 : 1;
  const coachFee =
    coach.rate_type === 'hourly' && Number(coach.hourly_or_monthly_rate) > 0
      ? Math.round(Number(coach.hourly_or_monthly_rate) * classesToDeduct * 100) / 100
      : 0;
  const notesParts = [];
  if (durationMins) notesParts.push(durationMins + ' mins');
  if (topic) notesParts.push(topic);

  const payload = {
    student_id: student.id,
    coach_id: coach.id,
    batch_id: student.primary_batch_id || null,
    session_date: sessionDate,
    session_time: sessionTime || null,
    status: 'present',
    classes_deducted: CONFIG.DEDUCT_CLASSES_ON_SYNC ? classesToDeduct : 0,
    coach_fee: coachFee,
    notes: notesParts.length ? notesParts.join(' · ') : null,
  };

  const res = UrlFetchApp.fetch(CONFIG.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/attendance_logs', {
    method: 'post',
    headers: getDirectHeaders_(),
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  writeStatus(code >= 200 && code < 300 ? 'Synced (' + coach.name + ')' : 'Error (' + code + '): ' + res.getContentText().slice(0, 180));
}

function fetchDirectMaps_() {
  const base = CONFIG.SUPABASE_URL.replace(/\/+$/, '');
  const sRes = UrlFetchApp.fetch(base + '/rest/v1/students?select=id,full_name,assigned_coach_id,primary_batch_id&limit=2000', {
    method: 'get', headers: getDirectHeaders_(), muteHttpExceptions: true,
  });
  const cRes = UrlFetchApp.fetch(base + '/rest/v1/coaches?select=id,name,email,rate_type,hourly_or_monthly_rate&limit=500', {
    method: 'get', headers: getDirectHeaders_(), muteHttpExceptions: true,
  });
  const studentsMap = {};
  (JSON.parse(sRes.getContentText()) || []).forEach((s) => {
    const k = normalizeKey_(s.full_name);
    if (k) studentsMap[k] = s;
  });
  const coachesList = JSON.parse(cRes.getContentText()) || [];
  return { studentsMap, coachesList };
}

function onFormSubmit(e) {
  const { sheet, tz, cols } = getSheetAndColumns_();
  const rowNum = e && e.range ? e.range.getRow() : sheet.getLastRow();
  if (rowNum <= 1) return;
  try {
    if (CONFIG.WEBHOOK_URL) {
      syncRowViaWebhook_(sheet, rowNum, cols, tz);
    } else {
      const { studentsMap, coachesList } = fetchDirectMaps_();
      syncRowDirect_(sheet, rowNum, cols, tz, studentsMap, coachesList);
    }
  } catch (err) {
    sheet.getRange(rowNum, cols.syncStatus).setValue('Error: ' + (err.message || err));
  }
}

function resyncPendingRows() {
  const { sheet, tz, cols } = getSheetAndColumns_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const statuses = sheet.getRange(2, cols.syncStatus, lastRow - 1, 1).getValues();
  const directMaps = CONFIG.WEBHOOK_URL ? null : fetchDirectMaps_();

  for (let i = 0; i < statuses.length; i++) {
    const s = String(statuses[i][0] || '').trim();
    if (s.startsWith('Synced')) continue;
    if (CONFIG.WEBHOOK_URL) {
      syncRowViaWebhook_(sheet, i + 2, cols, tz);
    } else {
      syncRowDirect_(sheet, i + 2, cols, tz, directMaps.studentsMap, directMaps.coachesList);
    }
  }
}
