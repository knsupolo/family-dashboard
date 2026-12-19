// 가족 대시보드 공용 로직 (브라우저 + Node 테스트 공용)
(function (root) {
  'use strict';
  var MEMBERS = [
    { id: 'dad', name: '아빠', role: 'parent', color: '#2563eb' },
    { id: 'mom', name: '엄마', role: 'parent', color: '#db2777' },
    { id: 'kid1', name: '첫째', role: 'kid', color: '#059669' },
    { id: 'kid2', name: '둘째', role: 'kid', color: '#d97706' },
    { id: 'haeun', name: '하은', role: 'kid', color: '#7c3aed' }
  ];
  var GRADES = { '매우잘함': 10, '잘함': 7, '보통': 5, '노력': 3, '안함': 0 };
  function defaultState() {
    return {
      schema: 1,
      members: MEMBERS,
      events: [], supplies: [], requests: [], shopping: [],
      quests: { kid1: [], kid2: [], haeun: [] },
      dollars: { kid1: 0, kid2: 0, haeun: 0 },
      shop: [
        { id: 's1', name: '게임 쿠폰 30분', price: 15 },
        { id: 's2', name: '게임 쿠폰 1시간', price: 25 },
        { id: 's3', name: '노래방', price: 90 },
        { id: 's4', name: '극장 영화', price: 110 },
        { id: 's5', name: '고양이카페', price: 120 },
        { id: 's6', name: '스크린야구', price: 150 }
      ],
      savings: [],
      settings: { parentPinHash: { dad: '', mom: '' } }
    };
  }
  function isEmptyState(s) {
    if (!s || typeof s !== 'object') return true;
    if (!Array.isArray(s.members) || s.members.length === 0) return true;
    return false;
  }
  // 퀘스트 평가 -> 달러. 엄마 평가는 아빠의 절반(내림).
  function gradeDollars(grade, evaluatorId) {
    var base = GRADES[grade];
    if (base === undefined) throw new Error('알 수 없는 평가: ' + grade);
    if (evaluatorId === 'mom') return Math.floor(base / 2);
    return base;
  }
  function applyGrade(state, kidId, questId, grade, evaluatorId, dateStr) {
    var list = state.quests[kidId] || [];
    var q = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === questId) q = list[i];
    if (!q) throw new Error('퀘스트 없음');
    var key = dateStr + ':' + evaluatorId;
    q.grades = q.grades || {};
    if (q.grades[key]) throw new Error('이미 평가함');
    var amt = gradeDollars(grade, evaluatorId);
    q.grades[key] = { grade: grade, dollars: amt };
    state.dollars[kidId] = (state.dollars[kidId] || 0) + amt;
    return amt;
  }
  var WEEKDAYS = { '일요일': 0, '월요일': 1, '화요일': 2, '수요일': 3, '목요일': 4, '금요일': 5, '토요일': 6 };
  function fmtDate(d) {
    var m = ('0' + (d.getMonth() + 1)).slice(-2), day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  }
  // 부모 한 줄 입력 파싱: {type:'event'|'supply'|'shopping', ...}
  function parseQuickInput(text, now) {
    now = now || new Date();
    var t = String(text || '').trim();
    if (!t) return null;
    var m;
    if ((m = t.match(/^장보기\s+(.+)$/))) return { type: 'shopping', title: m[1].trim() };
    var member = null;
    MEMBERS.forEach(function (mb) { if (t.indexOf(mb.name) >= 0) member = mb; });
    var date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var hasDate = false;
    if (/내일/.test(t)) { date.setDate(date.getDate() + 1); hasDate = true; }
    else if (/모레/.test(t)) { date.setDate(date.getDate() + 2); hasDate = true; }
    else if (/오늘/.test(t)) { hasDate = true; }
    else {
      for (var wd in WEEKDAYS) {
        if (t.indexOf(wd) >= 0) {
          var diff = (WEEKDAYS[wd] - date.getDay() + 7) % 7;
          if (diff === 0) diff = 7;
          date.setDate(date.getDate() + diff); hasDate = true; break;
        }
      }
    }
    var time = '';
    if ((m = t.match(/(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분)?/))) {
      var h = parseInt(m[2], 10);
      if (m[1] === '오후' && h < 12) h += 12;
      if (!m[1] && h >= 1 && h <= 7) h += 12; // 오후로 추정
      time = ('0' + h).slice(-2) + ':' + ('0' + (m[3] ? parseInt(m[3], 10) : 0)).slice(-2);
    }
    var title = t
      .replace(/오늘|내일|모레/g, '')
      .replace(/일요일|월요일|화요일|수요일|목요일|금요일|토요일/g, '')
      .replace(/(오전|오후)?\s*\d{1,2}시(?:\s*\d{1,2}분)?/g, '')
      .replace(/\s+/g, ' ').trim();
    if (member) title = title.replace(member.name, '').replace(/\s+/g, ' ').trim();
    if (/준비물/.test(t)) {
      return { type: 'supply', memberId: member ? member.id : null, date: fmtDate(date), title: title.replace('준비물', '').trim() };
    }
    return { type: 'event', memberId: member ? member.id : null, date: fmtDate(date), time: time, title: title, hasDate: hasDate };
  }
  function hashPin(s) { // 게이트용 경량 해시(보안용 아님)
    var h = 2166136261;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'h' + (h >>> 0).toString(16);
  }
  var api = { MEMBERS: MEMBERS, GRADES: GRADES, defaultState: defaultState, isEmptyState: isEmptyState, gradeDollars: gradeDollars, applyGrade: applyGrade, parseQuickInput: parseQuickInput, hashPin: hashPin, fmtDate: fmtDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FamilyLogic = api;
})(typeof window !== 'undefined' ? window : this);
