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
      photos: {}, // kidId -> 작은 dataURL 프로필 사진 (v0.9.3, 모든 기기 공유)
      checkItems: defaultCheckItems(), // v0.10.8 기본 매일 항목 포함 {id,kidId,title,kind,repeat,days,slot,date,needParent,minutes,order}
      checkDefaultsSeeded: true,
      checkRecords: {}, // '날짜|kidId|itemId' -> {done,parentOk} 자동 삭제 없음, 수동 삭제만
      timerPresets: defaultTimerPresets(), // v0.10.5 타이머 항목(부모 설정, 서버 저장·전 기기 공유)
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
  // ----- v0.4 반복 일정 -----
  // event: {date:'YYYY-MM-DD'(시작일), repeat:'none'|'daily'|'weekly'|'monthly',
  //         repeatDays:[0..6] (weekly 복수 요일, 비면 시작일 요일), memberIds:[...] (복수 참여자),
  //         repeatUntil:''|'YYYY-MM-DD', exceptions:['YYYY-MM-DD',...], supply:''}
  // 옛 일정(repeat 없음)은 단발로 취급해 하위호환 유지.
  function parseDateStr(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return { y: +m[1], mo: +m[2], d: +m[3] };
  }
  function dateStrToUTC(s) {
    var p = parseDateStr(s);
    return p ? Date.UTC(p.y, p.mo - 1, p.d) : NaN;
  }
  function daysInMonth(y, mo) { return new Date(Date.UTC(y, mo, 0)).getUTCDate(); }
  function isRecurring(e) {
    return !!e && (e.repeat === 'daily' || e.repeat === 'weekly' || e.repeat === 'monthly');
  }
  // 복수 참여자: memberIds 우선, 옛 단일 memberId 호환
  function eventMemberIds(e) {
    if (e && Array.isArray(e.memberIds) && e.memberIds.length) return e.memberIds.slice();
    return e && e.memberId ? [e.memberId] : [];
  }
  function eventHasMember(e, memberId) { return eventMemberIds(e).indexOf(memberId) >= 0; }
  function eventOccursOn(e, dateStr) {
    if (!e || !parseDateStr(e.date) || !parseDateStr(dateStr)) return false;
    if (Array.isArray(e.exceptions) && e.exceptions.indexOf(dateStr) >= 0) return false;
    if (!isRecurring(e)) return e.date === dateStr;
    if (dateStr < e.date) return false;
    if (e.repeatUntil && parseDateStr(e.repeatUntil) && dateStr > e.repeatUntil) return false;
    if (e.repeat === 'daily') return true;
    var diffDays = Math.round((dateStrToUTC(dateStr) - dateStrToUTC(e.date)) / 86400000);
    if (e.repeat === 'weekly') {
      if (Array.isArray(e.repeatDays) && e.repeatDays.length) {
        var dow = new Date(dateStr + 'T00:00:00Z').getUTCDay();
        return e.repeatDays.indexOf(dow) >= 0;
      }
      return diffDays % 7 === 0;
    }
    // monthly: 같은 날짜. 시작일이 말일보다 크면 그 달 말일에 발생(1/31 -> 2/28).
    var start = parseDateStr(e.date), cur = parseDateStr(dateStr);
    var dim = daysInMonth(cur.y, cur.mo);
    return cur.d === Math.min(start.d, dim);
  }
  // 해당 날짜에 발생하는 일정 목록. 원본을 건드리지 않고 occurrenceDate를 붙인 사본 반환.
  function occurrencesOn(events, dateStr) {
    return (events || []).filter(function (e) { return eventOccursOn(e, dateStr); })
      .map(function (e) {
        var c = {};
        for (var k in e) c[k] = e[k];
        c.occurrenceDate = dateStr;
        c.isRecurring = isRecurring(e);
        return c;
      })
      .sort(function (a, b) { return String(a.time || '').localeCompare(String(b.time || '')); });
  }
  // scope 'all': 일정 자체 삭제. scope 'one': 그 날짜만 예외일 추가(단발이면 삭제와 동일).
  function removeEventOccurrence(events, eventId, dateStr, scope) {
    var idx = -1;
    for (var i = 0; i < events.length; i++) if (events[i].id === eventId) idx = i;
    if (idx < 0) return false;
    var e = events[idx];
    if (scope === 'one' && isRecurring(e)) {
      e.exceptions = Array.isArray(e.exceptions) ? e.exceptions : [];
      if (e.exceptions.indexOf(dateStr) < 0) e.exceptions.push(dateStr);
      return true;
    }
    events.splice(idx, 1);
    return true;
  }
  // "이 일정만 수정": 원래 반복에 예외일을 넣고, 변경 내용으로 단발 일정을 새로 만든다.
  function detachOccurrence(events, eventId, dateStr, changes, newId) {
    var src = null;
    for (var i = 0; i < events.length; i++) if (events[i].id === eventId) src = events[i];
    if (!src) return null;
    removeEventOccurrence(events, eventId, dateStr, 'one');
    var ev = {
      id: newId, memberId: src.memberId, memberIds: eventMemberIds(src), date: dateStr, time: src.time || '',
      title: src.title, supply: src.supply || '', repeat: 'none', repeatDays: [], repeatUntil: '', exceptions: [],
      memberManual: !!src.memberManual
    };
    if (changes) for (var k in changes) ev[k] = changes[k];
    ev.repeat = 'none'; ev.repeatDays = []; ev.repeatUntil = ''; ev.exceptions = [];
    if (!Array.isArray(ev.memberIds) || !ev.memberIds.length) ev.memberIds = eventMemberIds(src);
    ev.memberId = ev.memberIds[0];
    events.push(ev);
    return ev;
  }
  // 옛 state 안전 마이그레이션: 없는 필드만 채우고 기존 데이터는 지우지 않는다.
  // v0.9.3 프로필 사진: dataURL만 허용. 백엔드가 시트 셀(5만자 제한) 저장이라
  // 사진 1장 글자 수 상한을 둬서 state 전체가 셀 제한을 넘지 않게 한다.
  var PHOTO_MAX_CHARS = 7000; // v0.10.2: 사진 3장+일정으로도 셀 제한에 안 걸리게 축소
  function isPhotoDataUrl(v) {
    return typeof v === 'string' && v.length <= 24000 /* 옛 사진(최대 12000자)도 불러오기는 허용, 프론트에서 다시 줄임 */ &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
  }
  function migrateState(s) {
    if (!s || typeof s !== 'object') return defaultState();
    var d = defaultState();
    ['members', 'events', 'supplies', 'requests', 'shopping', 'shop', 'savings'].forEach(function (k) {
      if (!Array.isArray(s[k])) s[k] = d[k];
    });
    if (!s.quests || typeof s.quests !== 'object') s.quests = d.quests;
    if (!s.dollars || typeof s.dollars !== 'object') s.dollars = d.dollars;
    ['kid1', 'kid2', 'haeun'].forEach(function (k) {
      if (!Array.isArray(s.quests[k])) s.quests[k] = [];
      if (typeof s.dollars[k] !== 'number') s.dollars[k] = 0;
    });
    if (!s.settings || typeof s.settings !== 'object') s.settings = d.settings;
    if (!s.settings.parentPinHash) s.settings.parentPinHash = { dad: '', mom: '' };
    if (!Array.isArray(s.gcalTombstones)) s.gcalTombstones = [];
    if (!Array.isArray(s.checkItems)) s.checkItems = [];
    seedDefaultCheckItems(s); // v0.10.8 한 번만 기본 항목 심기
    if (!s.checkRecords || typeof s.checkRecords !== 'object' || Array.isArray(s.checkRecords)) s.checkRecords = {};
    if (!s.photos || typeof s.photos !== 'object' || Array.isArray(s.photos)) s.photos = {};
    s.timerPresets = sanitizeTimerPresets(s.timerPresets); // v0.10.5 옛 state는 기본 항목으로
    Object.keys(s.photos).forEach(function (k) {
      if (!isPhotoDataUrl(s.photos[k])) delete s.photos[k];
    });
    s.events.forEach(function (e) {
      if (!e.repeat) e.repeat = 'none';
      if (e.repeatUntil === undefined) e.repeatUntil = '';
      if (!Array.isArray(e.exceptions)) e.exceptions = [];
      if (e.supply === undefined) e.supply = '';
      if (!Array.isArray(e.repeatDays)) e.repeatDays = [];
      if (!Array.isArray(e.memberIds) || !e.memberIds.length) e.memberIds = e.memberId ? [e.memberId] : [];
      if (!e.memberId && e.memberIds.length) e.memberId = e.memberIds[0];
    });
    if (!s.schema || s.schema < 3) s.schema = 3;
    return s;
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

  /* ---- 방학 웹앱(family-vacation-plan) 데이터 연동 ----
     방학앱 state: members{id:{pinHash,balance,badges}}, vacation{id:{start,end}},
     timetable{kid:{0..6:[{id,time,title}]}}, checks{"날짜|아이|시간표id":bool},
     evaluations{"날짜|아이":{grade,by,dollars}}, events/coupons/savings/goals/stickers.
     대시보드 하은(haeun) <-> 방학앱 kid3. */
  var VAC_KID = { kid1: 'kid1', kid2: 'kid2', haeun: 'kid3' };
  var VAC_GRADES = [
    { id: 'best', label: '매우잘함', dollars: 10 },
    { id: 'good', label: '잘함', dollars: 7 },
    { id: 'ok', label: '보통', dollars: 4 },
    { id: 'bad', label: '못함', dollars: 1 },
    { id: 'worst', label: '매우못함', dollars: 0 },
    { id: 'none', label: '안함', dollars: 0 }
  ];
  function vacKidId(dashKidId) { return VAC_KID[dashKidId] || null; }
  function vacIsUsable(vs) {
    return !!(vs && typeof vs === 'object' && vs.members && vs.timetable && vs.checks && vs.evaluations);
  }
  function vacTodayQuests(vs, dashKidId, dateStr) {
    var kid = vacKidId(dashKidId);
    if (!vacIsUsable(vs) || !kid) return [];
    var dow = new Date(dateStr + 'T00:00:00').getDay();
    var entries = ((vs.timetable[kid] || {})[dow] || []).slice()
      .sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); });
    return entries.map(function (e) {
      return { id: e.id, time: e.time, title: e.title,
               done: !!vs.checks[dateStr + '|' + kid + '|' + e.id] };
    });
  }
  function vacStats(vs, dashKidId, dateStr) {
    var qs = vacTodayQuests(vs, dashKidId, dateStr);
    return { done: qs.filter(function (q) { return q.done; }).length, total: qs.length };
  }
  function vacBalance(vs, dashKidId) {
    var kid = vacKidId(dashKidId);
    if (!vacIsUsable(vs) || !kid || !vs.members[kid]) return 0;
    return vs.members[kid].balance || 0;
  }
  function vacEvaluation(vs, dashKidId, dateStr) {
    var kid = vacKidId(dashKidId);
    if (!vacIsUsable(vs) || !kid) return null;
    return vs.evaluations[dateStr + '|' + kid] || null;
  }
  // 체크 토글. 방학앱과 동일하게 checks 키를 뒤집는다. 새 값 반환.
  function vacToggleCheck(vs, dashKidId, dateStr, entryId) {
    if (!vacIsUsable(vs)) throw new Error('방학앱 데이터 없음');
    var key = dateStr + '|' + vacKidId(dashKidId) + '|' + entryId;
    vs.checks[key] = !vs.checks[key];
    return vs.checks[key];
  }
  // 평가: 방학앱과 동일 규칙. 아빠 기준액, 엄마 절반. 재평가 시 이전 지급 차감.
  function vacApplyGrade(vs, dashKidId, gradeId, evaluatorId, dateStr) {
    if (!vacIsUsable(vs)) throw new Error('방학앱 데이터 없음');
    var kid = vacKidId(dashKidId);
    var grade = null;
    VAC_GRADES.forEach(function (g) { if (g.id === gradeId) grade = g; });
    if (!grade) throw new Error('알 수 없는 평가: ' + gradeId);
    var dollars = evaluatorId === 'dad' ? grade.dollars : grade.dollars / 2;
    var key = dateStr + '|' + kid;
    var prev = vs.evaluations[key];
    if (prev) vs.members[kid].balance -= prev.dollars;
    vs.members[kid].balance += dollars;
    vs.evaluations[key] = { grade: gradeId, by: evaluatorId, dollars: dollars };
    return dollars;
  }

  /* ---- v0.6 페이스타임·문자 링크 ---- */
  function normalizeContact(c){return String(c||'').trim().replace(/[\s()-]/g,'');}
  function contactLink(kind,contact,body){
    var c=normalizeContact(contact);
    if(!c)return '';
    if(kind==='video')return 'facetime://'+encodeURIComponent(c);
    if(kind==='audio')return 'facetime-audio://'+encodeURIComponent(c);
    if(kind==='sms')return 'sms:'+encodeURIComponent(c)+(body?'?&body='+encodeURIComponent(body):'');
    return '';
  }
  function maskContact(c){
    c=String(c||'').trim(); if(!c)return '';
    if(c.indexOf('@')>0){var p=c.split('@');return (p[0].slice(0,2)||'')+'***@'+p[1];}
    var d=c.replace(/\D/g,'');
    return d.length>4?'***-****-'+d.slice(-4):'***';
  }
  /* ---- v0.8 구글캘린더 가져오기 ----
     백엔드가 주는 원본: {id,calendarId,calendarName,title,start,end,allDay,location,description}
     start/end는 'YYYY-MM-DD'(종일) 또는 'YYYY-MM-DDTHH:mm'(서울 시간). 반복 일정은 발생분으로 온다. */
  function gcalDateOf(g){return String((g&&g.start)||'').slice(0,10)}
  function gcalTimeOf(g){return g&&g.allDay?'':String(g.start||'').slice(11,16)}
  function gcalSourceKey(g){
    return g&&g.id?String(g.calendarId||'')+'|'+String(g.id)+'|'+gcalDateOf(g)+'|'+gcalTimeOf(g):'';
  }
  function normTitle(s){return String(s||'').trim().replace(/\s+/g,' ').toLowerCase()}
  // 중복 판정: 원본 id(sourceKey) 일치, 또는 같은 제목+날짜+시간 일정이 이미 있음
  // (기존 반복 일정은 그 날짜에 발생하는 경우도 중복으로 본다)
  function gcalIsDuplicate(existingEvents,g){
    var key=gcalSourceKey(g),date=gcalDateOf(g),time=gcalTimeOf(g),title=normTitle(g&&g.title);
    return (existingEvents||[]).some(function(e){
      if(key&&e.sourceKey&&e.sourceKey===key)return true;
      return normTitle(e.title)===title&&String(e.time||'')===time&&eventOccursOn(e,date);
    });
  }
  function gcalToDashEvent(g,memberIds,newId){
    var ids=(memberIds&&memberIds.length)?memberIds.slice():['kid1'];
    return {
      id:newId,memberId:ids[0],memberIds:ids,
      date:gcalDateOf(g),time:gcalTimeOf(g),
      title:String((g&&g.title)||'(제목 없음)').trim()||'(제목 없음)',
      supply:'',repeat:'none',repeatDays:[],repeatUntil:'',exceptions:[],
      source:'gcal',sourceKey:gcalSourceKey(g),sourceId:String((g&&g.id)||''),
      calendarId:String((g&&g.calendarId)||''),calendarName:String((g&&g.calendarName)||''),
      end:String((g&&g.end)||''),allDay:!!(g&&g.allDay),
      location:String((g&&g.location)||''),note:String((g&&g.description)||''),memberManual:false
    };
  }

  /* ---- v0.9 참여자 자동 구분 + 자동 동기화 ---- */
  // 가족 이름 목록에 없는 생일(친구·지인)은 가족 일정이 아니라 동기화에서 제외한다.
  var FAMILY_BIRTHDAY_RE = /하민|하준|하은|와이프|엄마|아빠|박운용|아버지|어머니|동생|장모|장인|첫째|둘째|셋째/;
  function gcalIsExcluded(title) {
    var t = String(title || '').replace(/\s+/g, '');
    return /생일/.test(t) && !FAMILY_BIRTHDAY_RE.test(t);
  }
  var FAMILY_ALL = ['dad', 'mom', 'kid1', 'kid2', 'haeun'];
  // 제목 키워드로 참여자 자동 지정. kid1=하민(첫째), kid2=하준(둘째), haeun=하은.
  function gcalAutoMembers(title) {
    var t = String(title || '').replace(/\s+/g, '');
    if (/배드민턴/.test(t)) return ['kid1', 'haeun'];
    if (/박지성|축구/.test(t)) return ['kid2'];
    if (/야구/.test(t)) return ['kid1'];
    if (/겨울방학|여름방학|방학|소노벨|비발디|가족여행|가족행사|가족모임|여행|숙박|캠핑|캠팟|바베큐/.test(t)) return FAMILY_ALL.slice();
    if (/카니발|미쉐린|타이어/.test(t)) return ['dad'];
    var ids = [];
    if (/하민|첫째/.test(t)) ids.push('kid1');
    if (/하준|둘째/.test(t)) ids.push('kid2');
    if (/하은|셋째/.test(t)) ids.push('haeun');
    if (/생일/.test(t)) {
      if (/와이프|엄마/.test(t)) return ['mom'];
      if (/아빠|박운용/.test(t)) return ['dad'];
      if (ids.length) return ids;
      return FAMILY_ALL.slice(); // 아버지·동생·장모님·장인어른 등 가족 생일
    }
    if (ids.length) return ids;
    if (/엄마/.test(t) && !/아빠/.test(t)) return ['mom'];
    if (/아빠/.test(t) && !/엄마/.test(t)) return ['dad'];
    return FAMILY_ALL.slice();
  }
  // 동기화 동일성 키: 캘린더+원본id+날짜 (시간이 바뀌어도 같은 발생분으로 본다)
  function gcalIdentityKey(g) {
    return g && g.id ? String(g.calendarId || '') + '|' + String(g.id) + '|' + gcalDateOf(g) : '';
  }
  function eventIdentityKey(e) {
    return e && e.sourceId ? String(e.calendarId || '') + '|' + String(e.sourceId) + '|' + String(e.date || '') : '';
  }
  /* 자동 동기화 병합(순수 함수): 구글캘린더가 중심이다.
     - 새 일정 추가(참여자 자동 지정), 바뀐 일정 수정, 구글에서 사라진 gcal 일정 제거
     - 선택되지 않은 캘린더에서 예전에 가져온 gcal 일정도 제거
     - sourceKey/calendarId가 없는 옛 가져오기 일정(source:'gcal' 등 표시가 있는 것)은
       제목+날짜+시간으로 맞춰 갱신하고, 구글에 없으면 제거
     - 가족 이름 목록에 없는 생일은 제외하고, 이미 들어와 있는 것도 제거
     - 대시보드에서 직접 만든 수동 일정(가져오기 표시 없음)은 건드리지 않음
     - memberManual=true인 일정은 참여자를 덮어쓰지 않음
     - tombstones에 있는 일정은 부모가 대시보드에서 지운 것이라 다시 넣지 않음 */
  function isGcalEvent(e) {
    return !!e && (e.source === 'gcal' || !!e.sourceKey || !!e.sourceId || !!e.calendarId || !!e.calendarName);
  }
  function eventCalendarId(e) {
    if (e && e.calendarId) return String(e.calendarId);
    if (e && e.sourceKey) return String(e.sourceKey).split('|')[0] || '';
    return '';
  }
  function eventSourceIdOf(e) {
    if (e && e.sourceId) return String(e.sourceId);
    if (e && e.sourceKey) return String(e.sourceKey).split('|')[1] || '';
    return '';
  }
  function eventIdentityKey2(e) {
    var sid = eventSourceIdOf(e);
    return sid ? eventCalendarId(e) + '|' + sid + '|' + String(e.date || '') : '';
  }
  function legacyKey(title, date, time) {
    return normTitle(title) + '|' + String(date || '') + '|' + String(time || '');
  }
  function occursInRange(e, from, to) {
    if (!from || !to) return true;
    if (e.date >= from && e.date <= to) return true;
    if (!isRecurring(e)) return false;
    var d = new Date(from + 'T00:00:00'), end = new Date(to + 'T00:00:00');
    for (var i = 0; i < 400 && d <= end; i++) {
      if (eventOccursOn(e, fmtDate(d))) return true;
      d.setDate(d.getDate() + 1);
    }
    return false;
  }
  function gcalSyncMerge(existingEvents, incoming, opts) {
    opts = opts || {};
    var from = opts.from || '', to = opts.to || '';
    var calIds = (opts.calendarIds || []).map(String);
    var tomb = {};
    (opts.tombstones || []).forEach(function (k) { tomb[k] = true; });
    var added = 0, updated = 0, removed = 0, n = 0;
    // 1) 제외 대상(가족 아닌 생일) 기존 gcal 일정 먼저 제거
    var events = (existingEvents || []).filter(function (e) {
      if (isGcalEvent(e) && gcalIsExcluded(e.title)) { removed++; return false; }
      return true;
    });
    var byIdentity = {}, bySourceKey = {}, byLegacy = {};
    events.forEach(function (e) {
      if (!isGcalEvent(e)) return;
      var ik = eventIdentityKey2(e);
      if (ik && !byIdentity[ik]) byIdentity[ik] = e;
      if (e.sourceKey && !bySourceKey[e.sourceKey]) bySourceKey[e.sourceKey] = e;
      if (!isRecurring(e)) {
        var lk = legacyKey(e.title, e.date, e.time);
        if (!byLegacy[lk]) byLegacy[lk] = e;
      }
    });
    var seen = {}, matched = {}, incomingTitleTime = {};
    (incoming || []).forEach(function (g) {
      if (gcalIsExcluded(g.title)) return;
      var ik = gcalIdentityKey(g), sk = gcalSourceKey(g);
      if (!ik || seen[ik]) return;
      seen[ik] = true;
      incomingTitleTime[legacyKey(g.title, '', gcalTimeOf(g))] = true;
      if (tomb[ik] || tomb[sk]) return;
      var cur = byIdentity[ik] || bySourceKey[sk]
        || byLegacy[legacyKey(g.title, gcalDateOf(g), gcalTimeOf(g))];
      // 옛 일정 매칭은 가져오기 표시가 있는 것만 (직접 만든 수동 일정은 건드리지 않음)
      if (cur && !isGcalEvent(cur)) cur = null;
      if (cur) {
        matched[cur.id] = true;
        var before = JSON.stringify([cur.title, cur.date, cur.time, cur.end, cur.location, cur.note, cur.memberIds, cur.sourceKey, cur.calendarId]);
        cur.title = String(g.title || '(제목 없음)').trim() || '(제목 없음)';
        cur.date = gcalDateOf(g); cur.time = gcalTimeOf(g);
        cur.end = String(g.end || ''); cur.allDay = !!g.allDay;
        cur.location = String(g.location || ''); cur.note = String(g.description || '');
        cur.source = 'gcal';
        cur.sourceId = String(g.id || '');
        cur.calendarId = String(g.calendarId || '');
        cur.calendarName = String(g.calendarName || cur.calendarName || '');
        cur.sourceKey = sk;
        if (!cur.memberManual) {
          cur.memberIds = gcalAutoMembers(g.title);
          cur.memberId = cur.memberIds[0];
        }
        if (JSON.stringify([cur.title, cur.date, cur.time, cur.end, cur.location, cur.note, cur.memberIds, cur.sourceKey, cur.calendarId]) !== before) updated++;
        return;
      }
      // 같은 제목·날짜·시간의 수동 일정이 있으면 중복으로 보고 넣지 않는다
      var dupManual = events.some(function (e) {
        return !isGcalEvent(e) && normTitle(e.title) === normTitle(g.title)
          && String(e.time || '') === gcalTimeOf(g) && eventOccursOn(e, gcalDateOf(g));
      });
      if (dupManual) return;
      var id = opts.newId ? opts.newId(g, n) : 'g' + Date.now() + '-' + n;
      n++;
      var ne = gcalToDashEvent(g, gcalAutoMembers(g.title), id);
      events.push(ne);
      matched[ne.id] = true;
      added++;
    });
    events = events.filter(function (e) {
      if (!isGcalEvent(e)) return true; // 직접 만든 수동 일정 보호
      if (matched[e.id]) return true;
      var calId = eventCalendarId(e);
      // 선택되지 않은 캘린더에서 가져온 일정은 제거
      if (calIds.length && calId && calIds.indexOf(calId) < 0) { removed++; return false; }
      // 반복 옛 가져오기 일정: 구글 발생분으로 대체되거나, 구글에 없으면 제거
      if (isRecurring(e)) {
        if (occursInRange(e, from, to)) { removed++; return false; }
        return true;
      }
      // 범위 밖 일정은 이번 동기화에서 판단하지 않음
      if (from && e.date < from) return true;
      if (to && e.date > to) return true;
      // 범위 안에서 구글에 없는 gcal/옛 가져오기 일정 제거
      removed++;
      return false;
    });
    return { events: events, added: added, updated: updated, removed: removed,
             changed: added + updated + removed > 0 };
  }

  /* ---------- v0.10 아이별 체크리스트 ---------- */
  var CHECK_SLOTS = ['아침', '하교 후', '저녁'];
  function checkKey(dateStr, kidId, itemId) { return dateStr + '|' + kidId + '|' + itemId; }
  function prevDateStr(dateStr) {
    var d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  function checkItemOccursOn(item, dateStr) {
    if (!item) return false;
    if (item.kind === 'today') return item.date === dateStr;
    if (item.repeat === 'weekdays') {
      var dow = new Date(dateStr + 'T00:00:00Z').getUTCDay();
      return Array.isArray(item.days) && item.days.indexOf(dow) >= 0;
    }
    return true; // 매일 고정
  }
  // 오늘 체크 목록: 고정/오늘만 항목 + 일정·준비물 연동 자동 항목. 방학 퀘스트는 프론트에서 같은 목록에 섞는다.
  function checkItemsForDate(state, kidId, dateStr) {
    var out = (state.checkItems || []).filter(function (it) {
      return it.kidId === kidId && checkItemOccursOn(it, dateStr);
    }).map(function (it) {
      var r = (state.checkRecords || {})[checkKey(dateStr, kidId, it.id)] || {};
      return { id: it.id, title: it.title, slot: it.slot || '저녁', kind: it.kind || 'fixed',
               needParent: !!it.needParent, done: !!r.done, status: r.status || (r.done ? 'done' : ''),
               parentOk: !!r.parentOk, auto: false, byKid: !!it.byKid,
               minutes: it.minutes || 30, order: (typeof it.order === 'number' ? it.order : 999),
               carry: r.carry || '', carryFrom: it.carryFrom || '',
               missedYesterday: !!(((state.checkRecords || {})[checkKey(prevDateStr(dateStr), kidId, it.id)] || {}).carry === 'in' &&
                 !(((state.checkRecords || {})[checkKey(prevDateStr(dateStr), kidId, it.id)] || {}).status)) };
    });
    (state.supplies || []).filter(function (x) { return x.memberId === kidId && x.date === dateStr; })
      .forEach(function (x) {
        var id = 'auto-supply-' + x.id;
        var r = (state.checkRecords || {})[checkKey(dateStr, kidId, id)] || {};
        out.push({ id: id, title: '준비물 챙기기: ' + x.title, slot: '아침', kind: 'auto',
                   needParent: false, done: !!r.done, status: r.status || (r.done ? 'done' : ''), parentOk: !!r.parentOk, auto: true });
      });
    occurrencesOn(state.events || [], dateStr).filter(function (e) {
      return eventHasMember(e, kidId);
    }).forEach(function (e) {
      var id = 'auto-sched-' + e.id;
      var r = (state.checkRecords || {})[checkKey(dateStr, kidId, id)] || {};
      var hour = parseInt(String(e.time || '18').slice(0, 2), 10);
      var slot = isNaN(hour) ? '저녁' : hour < 12 ? '아침' : hour < 18 ? '하교 후' : '저녁';
      out.push({ id: id, title: (e.time ? e.time + ' ' : '') + e.title + (e.supply ? ' · 준비물 ' + e.supply : ''),
                 slot: slot, kind: 'auto', needParent: false, done: !!r.done,
                 status: r.status || (r.done ? 'done' : ''), parentOk: !!r.parentOk, auto: true });
    });
    out.sort(function (a, b) {
      return (CHECK_SLOTS.indexOf(a.slot) - CHECK_SLOTS.indexOf(b.slot)) ||
             ((typeof a.order === 'number' ? a.order : 999) - (typeof b.order === 'number' ? b.order : 999)) ||
             String(a.title).localeCompare(String(b.title));
    });
    return out;
  }
  function toggleCheckRecord(state, kidId, dateStr, itemId) {
    if (!state.checkRecords) state.checkRecords = {};
    var k = checkKey(dateStr, kidId, itemId);
    var r = state.checkRecords[k] || { done: false, parentOk: false };
    r.done = !r.done;
    if (!r.done) r.parentOk = false;
    state.checkRecords[k] = r;
    return r.done;
  }
  function confirmCheckRecord(state, kidId, dateStr, itemId) {
    if (!state.checkRecords) state.checkRecords = {};
    var k = checkKey(dateStr, kidId, itemId);
    var r = state.checkRecords[k] || { done: false, parentOk: false };
    r.parentOk = true;
    state.checkRecords[k] = r;
    return r;
  }
  // 기록은 자동 삭제하지 않는다. 부모가 수동으로 지울 때만 호출.
  function deleteCheckRecordsBefore(state, beforeDateStr) {
    var n = 0;
    Object.keys(state.checkRecords || {}).forEach(function (k) {
      if (k.slice(0, 10) < beforeDateStr) { delete state.checkRecords[k]; n++; }
    });
    return n;
  }


  // v0.10.8 매일 기본 체크 항목: 공통 학교숙제·학원 숙제·독서 + 하민 과외 숙제 + 하준 듀오링고, 각 30분
  function defaultCheckItems() {
    var common = [['school', '학교숙제'], ['academy', '각 학원 숙제'], ['read', '독서']];
    var extra = { kid1: [['eng-tutor', '영어과외 숙제'], ['math-tutor', '수학과외 숙제']],
                  kid2: [['duolingo', '듀오링고']], haeun: [] };
    var out = [];
    ['kid1', 'kid2', 'haeun'].forEach(function (kid) {
      common.concat(extra[kid]).forEach(function (p, i) {
        out.push({ id: 'def-' + kid + '-' + p[0], kidId: kid, title: p[1], kind: 'fixed',
                   repeat: 'daily', days: [], slot: '하교 후', date: '', needParent: false,
                   minutes: 30, order: i });
      });
    });
    return out;
  }
  function seedDefaultCheckItems(state) {
    if (state.checkDefaultsSeeded) return 0;
    if (!Array.isArray(state.checkItems)) state.checkItems = [];
    var have = {};
    state.checkItems.forEach(function (it) { have[it.id] = true; });
    var n = 0;
    defaultCheckItems().forEach(function (it) {
      if (!have[it.id]) { state.checkItems.push(it); n++; }
    });
    state.checkDefaultsSeeded = true;
    return n;
  }
  // 순서 이동: 같은 아이 항목끼리 order 교환
  function moveCheckItem(state, kidId, itemId, dir) {
    var list = (state.checkItems || []).filter(function (it) { return it.kidId === kidId; });
    list.forEach(function (it, i) { if (typeof it.order !== 'number') it.order = 100 + i; });
    list.sort(function (a, b) { return a.order - b.order; });
    var idx = -1;
    list.forEach(function (it, i) { if (it.id === itemId) idx = i; });
    var j = idx + (dir < 0 ? -1 : 1);
    if (idx < 0 || j < 0 || j >= list.length) return false;
    var tmp = list[idx].order; list[idx].order = list[j].order; list[j].order = tmp;
    return true;
  }
  function setCheckStatus(state, kidId, dateStr, itemId, status) {
    if (!state.checkRecords) state.checkRecords = {};
    var k = checkKey(dateStr, kidId, itemId);
    var r = state.checkRecords[k] || { done: false, parentOk: false, status: '' };
    r.status = status; r.done = status === 'done';
    if (!r.done) r.parentOk = false;
    state.checkRecords[k] = r;
    return r;
  }
  // 어제(기준일 전날) 없음·완료 표시 없이 안 한 고정 항목
  function missedCheckItems(state, kidId, dateStr) {
    return checkItemsForDate(state, kidId, dateStr).filter(function (it) {
      return !it.auto && it.kind !== 'vac' && !it.status;
    });
  }
  // 안 한 항목을 내일(대상일) 할 일에 넣기/빼기. 넣으면 오늘만 항목으로 복사, 빼면 복사본 제거+결정 기록.
  function carryCheckItem(state, kidId, fromDate, toDate, itemId, put) {
    if (!state.checkRecords) state.checkRecords = {};
    var src = (state.checkItems || []).filter(function (it) { return it.id === itemId; })[0];
    var copyId = 'carry-' + toDate + '-' + itemId;
    state.checkItems = (state.checkItems || []).filter(function (it) { return it.id !== copyId; });
    var k = checkKey(fromDate, kidId, itemId);
    var r = state.checkRecords[k] || { done: false, parentOk: false, status: '' };
    r.carry = put ? 'in' : 'out';
    state.checkRecords[k] = r;
    if (put && src && src.kind === 'today') { // 매일 항목은 내일도 나오므로 복사 대신 어제 못함 표시만
      state.checkItems.push({ id: copyId, kidId: kidId, title: src.title, kind: 'today',
        repeat: 'daily', days: [], slot: src.slot || '하교 후', date: toDate,
        needParent: !!src.needParent, minutes: src.minutes || 30,
        order: (typeof src.order === 'number' ? src.order : 50), carryFrom: fromDate });
    }
    return r.carry;
  }

  // v0.10.2 체크 상태 순환: 미체크 -> 완료 -> 없음 -> 기타 -> 미체크
  var CHECK_STATUSES = ['', 'done', 'none', 'etc'];
  function cycleCheckRecord(state, kidId, dateStr, itemId) {
    if (!state.checkRecords) state.checkRecords = {};
    var k = checkKey(dateStr, kidId, itemId);
    var r = state.checkRecords[k] || { done: false, parentOk: false, status: '' };
    var cur = r.status || (r.done ? 'done' : '');
    var next = CHECK_STATUSES[(CHECK_STATUSES.indexOf(cur) + 1) % CHECK_STATUSES.length];
    r.status = next; r.done = next === 'done';
    if (!r.done) r.parentOk = false;
    state.checkRecords[k] = r;
    return next;
  }
  // v0.10.2 월 달력: 현재 달이 걸치는 주 수만 (4~6주). 다음 달 2주차까지 늘리지 않는다.
  function monthWeeks(year, month) { // month: 0-11
    var firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
    var dim = daysInMonth(year, month + 1);
    var weeks = Math.ceil((firstDow + dim) / 7);
    return { weeks: weeks, cells: weeks * 7, firstDow: firstDow, daysInMonth: dim };
  }
  // 방학 기간 판정: vacation{kid:{start,end}} 기준
  function isVacationDay(vacation, kidId, dateStr) {
    var v = vacation && vacation[kidId];
    return !!(v && v.start && v.end && dateStr >= v.start && dateStr <= v.end);
  }
  function stateChars(state) { try { return JSON.stringify(state).length; } catch (e) { return 0; } }
  // v0.10.3 공용 타이머: 아이 셋 공용 프리셋(특정 아이 이름·훈련 표현 없음)
  var TIMER_PRESETS = [
    { id: 'zero', label: '제로', icon: '0️⃣', seconds: 0 }, // v0.10.7 초기화는 제로(0:00)
    { id: 'study', label: '공부', icon: '📚', seconds: 30 * 60 },
    { id: 'homework', label: '숙제', icon: '✏️', seconds: 20 * 60 },
    { id: 'clean', label: '정리', icon: '🧹', seconds: 10 * 60 },
    { id: 'read', label: '독서', icon: '📖', seconds: 20 * 60 },
    { id: 'tv', label: 'TV', icon: '📺', seconds: 30 * 60 },
    { id: 'game', label: '게임', icon: '🎮', seconds: 30 * 60 },
    { id: 'brush', label: '양치', icon: '🪥', seconds: 3 * 60 + 30 }
  ];
  var TIMER_ALERTS = [600, 300, 60]; // 종료 10분·5분·1분 전
  // v0.10.5: 타이머 항목은 state.timerPresets에 저장돼 서버를 거쳐 모든 기기에 반영된다.
  function defaultTimerPresets() {
    return TIMER_PRESETS.map(function (p) {
      return { id: p.id, label: p.label, icon: p.icon, seconds: p.seconds };
    });
  }
  function sanitizeTimerPresets(list) {
    if (!Array.isArray(list) || !list.length) return defaultTimerPresets();
    var seen = {}, out = [];
    list.forEach(function (p, i) {
      if (!p || typeof p !== 'object') return;
      var label = String(p.label || '').trim().slice(0, 12);
      if (!label) return;
      var id = String(p.id || ('custom' + i)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || ('custom' + i);
      if (seen[id]) id = id + '-' + i;
      seen[id] = true;
      out.push({ id: id, label: label,
        icon: String(p.icon || '⏱️').trim().slice(0, 4) || '⏱️',
        seconds: clampTimerSeconds(p.seconds) });
    });
    if (!out.length) return defaultTimerPresets();
    // v0.10.7: 제로(0:00)는 항상 맨 앞에 고정, 지우거나 시간을 바꿀 수 없다
    out = out.filter(function (p) { return p.id !== 'zero'; }).slice(0, 11);
    out.unshift({ id: 'zero', label: '제로', icon: '0️⃣', seconds: 0 });
    return out;
  }
  function timerPresetsOf(state) {
    return sanitizeTimerPresets(state && state.timerPresets);
  }
  function updateTimerPreset(state, id, changes) {
    if (!state) return null;
    state.timerPresets = sanitizeTimerPresets(state.timerPresets);
    var found = null;
    state.timerPresets.forEach(function (p) {
      if (p.id !== id) return;
      if (id === 'zero') { found = p; return; } // 제로는 고정
      if (changes.label !== undefined && String(changes.label).trim())
        p.label = String(changes.label).trim().slice(0, 12);
      if (changes.icon !== undefined && String(changes.icon).trim())
        p.icon = String(changes.icon).trim().slice(0, 4);
      if (changes.seconds !== undefined) p.seconds = clampTimerSeconds(changes.seconds);
      found = p;
    });
    return found;
  }
  function addTimerPreset(state, item, id) {
    if (!state || !item || !String(item.label || '').trim()) return null;
    state.timerPresets = sanitizeTimerPresets(state.timerPresets);
    if (state.timerPresets.length >= 12) return null;
    var p = { id: String(id || ('custom' + Date.now())).replace(/[^a-zA-Z0-9_-]/g, ''),
      label: String(item.label).trim().slice(0, 12),
      icon: String(item.icon || '⏱️').trim().slice(0, 4) || '⏱️',
      seconds: clampTimerSeconds(item.seconds) };
    if (!p.id || state.timerPresets.some(function (x) { return x.id === p.id; }))
      p.id = 'custom' + Date.now();
    state.timerPresets.push(p);
    return p;
  }
  function removeTimerPreset(state, id) {
    if (!state) return false;
    state.timerPresets = sanitizeTimerPresets(state.timerPresets);
    if (id === 'zero') return false; // 제로는 지울 수 없다
    if (state.timerPresets.length <= 2) return false; // 제로+최소 1개는 남긴다
    var before = state.timerPresets.length;
    state.timerPresets = state.timerPresets.filter(function (p) { return p.id !== id; });
    return state.timerPresets.length < before;
  }
  function clampTimerSeconds(sec) {
    sec = Math.round(Number(sec) || 0);
    if (sec <= 0) return 0; // 제로(0:00) 허용
    return Math.max(30, Math.min(180 * 60, sec));
  }
  function formatTimer(sec) {
    sec = Math.max(0, Math.ceil(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function formatTimerLabel(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    if (!s) return m + '분';
    if (!m) return s + '초';
    return m + '분 ' + s + '초';
  }
  // prevWhole -> whole 로 내려가며 지난 알림 지점. 전체 시간이 지점 이하이면 울리지 않는다
  // (예: 정리 10분 프리셋은 시작하자마자 '10분 전' 알림이 울리면 안 됨).
  function timerAlertsDue(totalSec, prevWhole, whole) {
    return TIMER_ALERTS.filter(function (at) {
      return totalSec > at && prevWhole > at && whole <= at;
    });
  }
  // 마지막 10초 카운트다운 볼륨: 10초에 작게 시작해 1초에 가장 크게
  function timerTickVolume(wholeSec) {
    if (wholeSec < 1 || wholeSec > 10) return 0;
    return Math.round((0.08 + (10 - wholeSec) * 0.028) * 1000) / 1000;
  }
  var api = { MEMBERS: MEMBERS, GRADES: GRADES, defaultState: defaultState, isEmptyState: isEmptyState, gradeDollars: gradeDollars, applyGrade: applyGrade, parseQuickInput: parseQuickInput, hashPin: hashPin, fmtDate: fmtDate, isRecurring: isRecurring, eventMemberIds: eventMemberIds, eventHasMember: eventHasMember, eventOccursOn: eventOccursOn, occurrencesOn: occurrencesOn, removeEventOccurrence: removeEventOccurrence, detachOccurrence: detachOccurrence, migrateState: migrateState, VAC_GRADES: VAC_GRADES, vacKidId: vacKidId, vacIsUsable: vacIsUsable, vacTodayQuests: vacTodayQuests, vacStats: vacStats, vacBalance: vacBalance, vacEvaluation: vacEvaluation, vacToggleCheck: vacToggleCheck, vacApplyGrade: vacApplyGrade, normalizeContact: normalizeContact, contactLink: contactLink, maskContact: maskContact, gcalDateOf: gcalDateOf, gcalTimeOf: gcalTimeOf, gcalSourceKey: gcalSourceKey, gcalIsDuplicate: gcalIsDuplicate, gcalToDashEvent: gcalToDashEvent, gcalAutoMembers: gcalAutoMembers, gcalIsExcluded: gcalIsExcluded, gcalIdentityKey: gcalIdentityKey, gcalSyncMerge: gcalSyncMerge, FAMILY_ALL: FAMILY_ALL, CHECK_SLOTS: CHECK_SLOTS, checkKey: checkKey, checkItemOccursOn: checkItemOccursOn, checkItemsForDate: checkItemsForDate, toggleCheckRecord: toggleCheckRecord, confirmCheckRecord: confirmCheckRecord, deleteCheckRecordsBefore: deleteCheckRecordsBefore, isPhotoDataUrl: isPhotoDataUrl, PHOTO_MAX_CHARS: PHOTO_MAX_CHARS, CHECK_STATUSES: CHECK_STATUSES, cycleCheckRecord: cycleCheckRecord, defaultCheckItems: defaultCheckItems, seedDefaultCheckItems: seedDefaultCheckItems, moveCheckItem: moveCheckItem, setCheckStatus: setCheckStatus, missedCheckItems: missedCheckItems, carryCheckItem: carryCheckItem, monthWeeks: monthWeeks, isVacationDay: isVacationDay, stateChars: stateChars, TIMER_PRESETS: TIMER_PRESETS, TIMER_ALERTS: TIMER_ALERTS, clampTimerSeconds: clampTimerSeconds, formatTimer: formatTimer, formatTimerLabel: formatTimerLabel, timerAlertsDue: timerAlertsDue, timerTickVolume: timerTickVolume, defaultTimerPresets: defaultTimerPresets, sanitizeTimerPresets: sanitizeTimerPresets, timerPresetsOf: timerPresetsOf, updateTimerPreset: updateTimerPreset, addTimerPreset: addTimerPreset, removeTimerPreset: removeTimerPreset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FamilyLogic = api;
})(typeof window !== 'undefined' ? window : this);
