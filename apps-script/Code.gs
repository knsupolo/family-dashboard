/**
 * 가족 대시보드 백엔드 v0.10.10 (나눠 저장은 v0.9.3부터, 재배포해야 실제 반영) (2026-12-20)
 * @OnlyCurrentDoc
 * 상태 JSON을 시트 'data' A2부터 나눠 저장한다(셀 5만자 제한, 프로필 사진 대비). A1=버전.
 * 가족 코드는 스크립트 속성에 해시로만 저장한다(코드에 키 없음).
 *
 * 필요한 OAuth 스코프 (appsscript.json의 oauthScopes에 명시):
 *   https://www.googleapis.com/auth/spreadsheets.currentonly  (이 시트만)
 *   https://www.googleapis.com/auth/calendar.readonly          (v0.8 구글캘린더 가져오기, 읽기 전용)
 * 캘린더 스코프를 처음 추가하면 재배포 때 운용샘의 구글 권한 승인이 한 번 필요하다.
 * 승인 전에는 calendars/calendarEvents 액션이 calendar_permission_needed를 돌려준다.
 */
var DATA_SHEET = 'data';

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'status';
  if (action === 'status') return json_({ ok: true, initialized: isInitialized_(), version: getVersion_() });
  return json_({ ok: false, error: 'unknown_action' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = body.action;
    if (action === 'init') return json_(init_(body));
    if (!checkCode_(body.familyCode || body.code)) return json_({ ok: false, error: 'bad_family_code' });
    if (action === 'load') return json_({ ok: true, version: getVersion_(), state: getState_() });
    if (action === 'save') return json_(save_(body));
    if (action === 'appendReply') return json_(appendReply_(body));
    if (action === 'calendars') return json_(calendars_());
    if (action === 'calendarEvents') return json_(calendarEvents_(body));
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(DATA_SHEET);
  if (!sh) sh = ss.insertSheet(DATA_SHEET);
  return sh;
}
function isInitialized_() {
  return !!PropertiesService.getScriptProperties().getProperty('FAMILY_CODE_HASH');
}
function getVersion_() {
  var v = sheet_().getRange('A1').getValue();
  return typeof v === 'number' ? v : 0;
}
var CHUNK = 45000;
function getState_() {
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last < 2) return null;
  var vals = sh.getRange(2, 1, last - 1, 1).getValues();
  var raw = vals.map(function (r) { return r[0] || ''; }).join('');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function setState_(state) {
  var raw = JSON.stringify(state);
  var rows = [];
  for (var i = 0; i < raw.length; i += CHUNK) rows.push([raw.slice(i, i + CHUNK)]);
  if (!rows.length) rows.push(['']);
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 1).clearContent();
  sh.getRange(2, 1, rows.length, 1).setValues(rows);
}
function hash_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function checkCode_(code) {
  if (!code) return false;
  var stored = PropertiesService.getScriptProperties().getProperty('FAMILY_CODE_HASH');
  return !!stored && stored === hash_(code);
}
function isEmptyState_(s) {
  return !s || typeof s !== 'object' || !Array.isArray(s.members) || s.members.length === 0;
}
function init_(body) {
  if (isInitialized_()) return { ok: false, error: 'already_initialized' };
  if (!body.familyCode || String(body.familyCode).length < 4) return { ok: false, error: 'family_code_too_short' };
  if (isEmptyState_(body.state)) return { ok: false, error: 'empty_state' };
  PropertiesService.getScriptProperties().setProperty('FAMILY_CODE_HASH', hash_(body.familyCode));
  var sh = sheet_();
  sh.getRange('A1').setValue(1);
  setState_(body.state);
  return { ok: true, version: 1 };
}
function save_(body) {
  if (isEmptyState_(body.state)) return { ok: false, error: 'empty_state_rejected' };
  var current = getVersion_();
  if (body.baseVersion !== current) {
    return { ok: false, error: 'version_conflict', version: current, state: getState_() };
  }
  var sh = sheet_();
  setState_(body.state);
  sh.getRange('A1').setValue(current + 1);
  return { ok: true, version: current + 1 };
}

/* ---------- v0.10.10 아이폰 단축어 답장 기록 ----------
   단축어가 아이메시지를 보내면서 이 액션을 호출하면 대시보드 메시지함에 답장이 기록된다.
   body: {action:'appendReply', familyCode, to:'dad'|'mom', text} */
function appendReply_(body) {
  var to = body.to === 'mom' ? 'mom' : 'dad';
  var text = String(body.text || '').trim().slice(0, 500);
  if (!text) return { ok: false, error: 'empty_text' };
  var state = getState_();
  if (isEmptyState_(state)) return { ok: false, error: 'empty_state' };
  if (!Array.isArray(state.requests)) state.requests = [];
  var target = null;
  for (var i = state.requests.length - 1; i >= 0; i--) {
    var r = state.requests[i];
    if ((r.to || 'dad') === to && !r.reply) { target = r; break; }
  }
  var now = new Date().toISOString();
  if (target) {
    target.reply = text; target.read = true; target.replyAt = now; target.via = 'shortcut';
  } else {
    state.requests.push({ id: 'r' + Date.now(), memberId: to, to: to,
      text: '(아이메시지로 보낸 답장)', status: '대기', read: true,
      reply: text, createdAt: now, replyAt: now, via: 'shortcut' });
  }
  var sh = sheet_();
  setState_(state);
  var v = getVersion_() + 1;
  sh.getRange('A1').setValue(v);
  return { ok: true, version: v };
}
/* ---------- v0.8 구글캘린더 가져오기 (읽기 전용) ---------- */
function calendarError_(err) {
  var msg = String(err && err.message || err);
  if (/permission|authorization|authorize|scope|access denied/i.test(msg)) {
    return { ok: false, error: 'calendar_permission_needed',
      message: '처음 한 번 구글 권한 승인이 필요해요. Apps Script 재배포 때 캘린더 읽기 권한을 승인해 주세요.' };
  }
  return { ok: false, error: 'calendar_error', message: msg };
}
function calendars_() {
  try {
    var list = CalendarApp.getAllCalendars().map(function (c) {
      return { id: c.getId(), name: c.getName(), primary: !!c.isMyPrimaryCalendar() };
    });
    list.sort(function (a, b) { return (b.primary - a.primary) || String(a.name).localeCompare(String(b.name)); });
    return { ok: true, calendars: list };
  } catch (err) { return calendarError_(err); }
}
function parseDay_(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function fmtCal_(d, allDay) {
  var tz = Session.getScriptTimeZone() || 'Asia/Seoul';
  return Utilities.formatDate(d, tz, allDay ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm");
}
function calendarEvents_(body) {
  var from = parseDay_(body.from), to = parseDay_(body.to);
  if (!body.calendarId) return { ok: false, error: 'calendar_id_required' };
  if (!from || !to || to < from) return { ok: false, error: 'bad_range' };
  if ((to - from) / 86400000 > 92) return { ok: false, error: 'range_too_long' };
  var end = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1); // to 날짜 포함
  try {
    var cal = CalendarApp.getCalendarById(String(body.calendarId));
    if (!cal) return { ok: false, error: 'calendar_not_found' };
    // getEvents는 반복 일정을 기간 내 발생분으로 펼쳐 준다.
    var events = cal.getEvents(from, end).slice(0, 500).map(function (ev) {
      var allDay = ev.isAllDayEvent();
      return {
        id: ev.getId(), calendarId: cal.getId(), calendarName: cal.getName(),
        title: ev.getTitle() || '(제목 없음)',
        start: fmtCal_(ev.getStartTime(), allDay), end: fmtCal_(ev.getEndTime(), allDay),
        allDay: allDay, location: ev.getLocation() || '', description: ev.getDescription() || ''
      };
    });
    events.sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); });
    return { ok: true, events: events };
  } catch (err) { return calendarError_(err); }
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
