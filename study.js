// 방학 학습 습관 시스템 — '오늘' 화면 학습 기록 + 백업 (v0.11.0)
// 브라우저(window.StudyLog)와 Node 테스트(require) 공용 로직.
// 기준: 단일 기록 설계 문서 v1.0, 조율 시트 12-25 탭 42·56번(쉬는 날 규약·백업 명세).
// 기록 한 줄 = 백업 시트 15필드와 같은 순서. 이름(실명)은 절대 넣지 않고 첫째/둘째/셋째만 쓴다.
(function (root) {
  'use strict';

  /* 백업 웹앱 주소(쓰기 전용). 토큰은 코드에 없고, 부모모드 설정에서 기기에 한 번 입력한다. */
  var BACKUP_URL = 'https://script.google.com/macros/s/AKfycbwECkKnvccFCC_2yhGmnWiV7_6_EAxU9ATpwDr1BQ8k4YwVJOrhZWUsRJx-mwTbcBcN/exec';
  /* 학습앱(우리집 놀이학교) 주소. 카드 번호를 붙여 같은 창으로 연다. */
  var UJIB_URL = 'https://knsupolo.github.io/nonsul-homerun/ujib-school/';

  var FIELDS = ['child_id', 'date', 'card_id', 'attempt_seq', 'mode', 'status', 'started_at', 'completed_at',
    'self_check', 'trace', 'result', 'dollar_status', 'resolved_at', 'updated_at', 'schema_version'];
  var SCHEMA_VERSION = 1;

  /* 대시보드 아이 id ↔ 기록용 구분값 ↔ 카드 풀 칸 ↔ 학습앱 kid 번호 */
  var KIDS = {
    kid1: { childId: '첫째', slot: 'child_1', no: 1 },
    kid2: { childId: '둘째', slot: 'child_2', no: 2 },
    haeun: { childId: '셋째', slot: 'child_3', no: 3 }
  };
  function kidByNo(no) {
    for (var k in KIDS) if (KIDS[k].no === Number(no)) return k;
    return null;
  }
  function kidByChildId(cid) {
    for (var k in KIDS) if (KIDS[k].childId === cid) return k;
    return null;
  }

  /* 외부 웹앱 8개 (잼민이 카드 관리 시트 '앱링크_카탈로그', 피클 원본 대조 12-25 탭 58번) */
  var APP_LINKS = {
    app_key_01: { name: '매일 문해력', url: 'https://tpicks.kr/classroom-games/community/eb142cecadc3e65a335608667007a0f8d54c3b08', fallback: '종이책·짧은 글 10쪽 읽고 기억나는 1줄 남기기' },
    app_key_02: { name: '수학 RPG', url: 'https://tpicks.kr/share?path=%2Fclassroom-games%2Fcommunity%2F5a3c5fb4da1f1446bdfca719a3a2601fdb87096e&utm_source=copy_link&utm_medium=referral&utm_campaign=tpicks_share&utm_content=catalog', fallback: '학년 연산·암산 퀴즈 5~10문제 풀기' },
    app_key_03: { name: '붕어빵 연산', url: 'https://tpicks.kr/share?path=%2Fclassroom-games%2Fcommunity%2F1219404b4f9378c6c49b1670d34e87a11e6474fc&utm_source=copy_link&utm_medium=referral&utm_campaign=tpicks_share&utm_content=tool_preview', fallback: '주사위·카드 덧셈·곱셈 놀이 10분' },
    app_key_04: { name: '2학년 수학(2math)', url: 'https://2math.mumuworld.com/', fallback: '블록·수 카드 수 세기 놀이 10분' },
    app_key_05: { name: '잼문타', url: 'https://jammunta.com', fallback: '가족이 번갈아 내는 말 퀴즈 3문제' },
    app_key_06: { name: '쏭쌤 영상도서관', url: 'https://tpicks.kr/share?path=%2Fclassroom-games%2Fcommunity%2F63381426174426027a1bd531a9f2785209d2827b&utm_source=copy_link&utm_medium=referral&utm_campaign=tpicks_share&utm_content=tool_detail', fallback: '종이접기·만들기 또는 짧은 독서 10분' },
    app_key_07: { name: '국립중앙박물관 오픈월드', url: 'https://www.edufit.app/ko/chatbot/classrooms/join/EKJ440?v=tqg3j3', fallback: '역사·과학 짧은 영상 1편 또는 사진 책 보기' },
    app_key_08: { name: '놀스토리', url: 'https://story.knolquiz.com/', fallback: '가족에게 오늘 재미있던 일 1줄 들려주기' }
  };

  /* 1주차 카드 풀 (잼민이 카드 관리 시트 '주차별_카드풀' 20건 중 아이별 카드).
     kind: core 핵심 / play 놀이 / life 생활 / extra 선택. dollar: 달러 평가 대상(비고에 '달러 평가 대상'인 카드만).
     복습 칸은 'rev' 카드 대신 실제로 '조금 어려웠어'를 누른 카드를 다시 띄운다. 쉬는 날은 card_id=rest. */
  var CARDS = [
    { id: 'w1_c1_core_01', slot: 'child_1', kind: 'core', title: '오전 문해력 읽기 1편', copy: '오늘의 글 1편 읽고 핵심 문장 찾아보기. 끝나면 돌아와 3단계 눌러 줘!', min: 20, light: false, fallback: '종이책 10쪽 읽고 한 줄 기억하기', app: 'app_key_01', dollar: true },
    { id: 'w1_c1_core_02', slot: 'child_1', kind: 'core', title: '중1 수학 개념 워밍업', copy: '통합 학습앱에서 오늘 문제 풀기! 막히면 번호만 적어 줘.', min: 20, light: false, fallback: '수학 개념서 2쪽 풀기', app: 'internal', dollar: true },
    { id: 'w1_c1_play_01', slot: 'child_1', kind: 'play', title: '수학 RPG 1판 도전', copy: '가볍게 1단계만 도전! 끝나면 대시보드로 돌아와 완료 눌러 줘.', min: 15, light: true, fallback: '구구단·분수 암산 퀴즈 5문제', app: 'app_key_02', dollar: false },
    { id: 'w1_c1_life_01', slot: 'child_1', kind: 'life', title: '저녁 생활 루틴 30분', copy: '기존 저녁 고정 루틴 차분히 진행하기', min: 30, light: false, fallback: '오늘 책상 정리 5분으로 마무리', app: '', dollar: false },
    { id: 'w1_all_sun_01', slot: 'child_1', kind: 'extra', title: '일요일 가족 퀴즈', copy: '잼문타로 이번 주 재미있게 마무리하기!', min: 15, light: false, fallback: '가족 말로 내는 퀴즈 3문제', app: 'app_key_05', dollar: false, sundayOnly: true },
    { id: 'w1_c2_core_01', slot: 'child_2', kind: 'core', title: '문해력 한 걸음', copy: '재미있는 짧은 글 읽고 문제 풀기! 끝나면 돌아와 3단계 눌러 줘.', min: 15, light: false, fallback: '좋아하는 책 1장 소리 내어 읽기', app: 'app_key_01', dollar: false },
    { id: 'w1_c2_core_02', slot: 'child_2', kind: 'core', title: '초5 수학 예습 도전', copy: '통합 학습앱에서 오늘 미션 풀고 대시보드로 돌아오자!', min: 15, light: false, fallback: '연산 학습지 1장 풀기', app: 'internal', dollar: false },
    { id: 'w1_c2_play_01', slot: 'child_2', kind: 'play', title: '붕어빵 연산 한 판', copy: '즐겁게 계산하고 붕어빵 굽기! 끝나면 3단계 눌러 줘.', min: 15, light: true, fallback: '주사위·카드 덧셈 놀이 10분', app: 'app_key_03', dollar: false },
    { id: 'w1_c2_play_02', slot: 'child_2', kind: 'play', title: '박물관 오픈월드 탐험', copy: '궁금한 전시관 1곳 둘러보고 기억나는 것 1개 고르기!', min: 20, light: false, fallback: '과학·역사 영상 1편 보기', app: 'app_key_07', dollar: false },
    { id: 'w1_c2_life_01', slot: 'child_2', kind: 'life', title: '내일 가방·책상 정리', copy: '물건 제자리에 두고 내일 쓸 연필 챙겨 두기!', min: 10, light: true, fallback: '책 3권 정리하기', app: '', dollar: false },
    { id: 'w1_all_teach_01', slot: 'child_2', kind: 'extra', title: '내가 선생님 해 보기', copy: '이번 주 배운 것 1가지를 1분 동안 가족에게 알려 줘!', min: 5, light: true, fallback: '그림 1장으로 설명하기', app: '', dollar: false },
    { id: 'w1_c3_core_01', slot: 'child_3', kind: 'core', title: '2학년 수학 놀이', copy: '숫자 놀이 한 판 해 볼까? 끝나면 스티커 3단계 톡 눌러 줘!', min: 15, light: false, fallback: '블록·바둑돌 수 세기 놀이 10분', app: 'app_key_04', dollar: false },
    { id: 'w1_c3_core_02', slot: 'child_3', kind: 'core', title: '통합 학습앱 놀이 문제', copy: '재미있는 문제 풀고 큰 버튼 눌러 돌아오자!', min: 15, light: false, fallback: '그림책 1권 같이 읽기', app: 'internal', dollar: false },
    { id: 'w1_c3_play_01', slot: 'child_3', kind: 'play', title: '쏭쌤 영상 하나 보기', copy: '신나는 영상 1편 보고 기분 스티커 골라 보자!', min: 15, light: true, fallback: '종이접기 1개 만들기', app: 'app_key_06', dollar: false },
    { id: 'w1_c3_play_02', slot: 'child_3', kind: 'play', title: '놀스토리 이야기 놀이', copy: '재미있는 이야기 듣고 가장 좋았던 장면 고르기!', min: 15, light: false, fallback: '가족에게 오늘 재미있던 일 1줄 말하기', app: 'app_key_08', dollar: false },
    { id: 'w1_c3_life_01', slot: 'child_3', kind: 'life', title: '장난감 정리 5분', copy: '타이머 끝나기 전에 제자리에 쏙 넣어 보자!', min: 5, light: true, fallback: '양말 개기·식탁 닦기 돕기', app: '', dollar: false }
  ];
  function cardById(id) {
    for (var i = 0; i < CARDS.length; i++) if (CARDS[i].id === id) return CARDS[i];
    return null;
  }

  var CARD_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  var RESULT_RE = /^(\d{1,4})\/(\d{1,4})$/;
  var TS_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/;
  var SELF_CHECKS = ['alone', 'help', 'hard'];
  var TRACE = {
    haeun: [['good', '😄 좋아요'], ['ok', '🙂 괜찮아요'], ['tired', '😪 피곤해요']],
    kid2: [['word', '📖 단어'], ['calc', '➗ 계산'], ['understand', '💡 이해']]
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /* 기기 시각을 오프셋 포함 ISO로 (패드는 한국 시간이라 +09:00) */
  function isoNow(d) {
    d = d || new Date();
    var off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-';
    off = Math.abs(off);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' +
      pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + sign + pad2(Math.floor(off / 60)) + ':' + pad2(off % 60);
  }
  function dateOf(iso) { return String(iso || '').slice(0, 10); }
  function keyOf(r) { return [r.child_id, r.date, r.card_id, String(r.attempt_seq)].join('|'); }

  function emptyLog() { return { v: 1, rows: [], light: {} }; }
  function normalizeLog(log) {
    if (!log || typeof log !== 'object' || !Array.isArray(log.rows)) return emptyLog();
    if (!log.light || typeof log.light !== 'object') log.light = {};
    return log;
  }
  function rowsOf(log, kidId) {
    var cid = KIDS[kidId] && KIDS[kidId].childId;
    return log.rows.filter(function (r) { return r.child_id === cid; });
  }
  function findRow(log, key) {
    for (var i = 0; i < log.rows.length; i++) if (keyOf(log.rows[i]) === key) return log.rows[i];
    return null;
  }

  /* 오늘의 카드(최대 3장): 핵심 카드 전부 + 놀이 카드 1장(날짜마다 돌아가며). 일요일 카드는 일요일에만.
     가볍게 모드면 핵심 1장만. 나머지 카드는 '다른 카드'로. */
  function dayIndex(dateStr) {
    var p = String(dateStr).split('-');
    return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
  }
  function todayPlan(kidId, dateStr, light) {
    var slot = KIDS[kidId] && KIDS[kidId].slot;
    var mine = CARDS.filter(function (c) { return c.slot === slot; });
    var p = String(dateStr).split('-'), dow = new Date(+p[0], +p[1] - 1, +p[2]).getDay();
    var core = mine.filter(function (c) { return c.kind === 'core'; });
    var play = mine.filter(function (c) { return c.kind === 'play'; });
    var main = light ? core.slice(0, 1) : core.slice(0, 2);
    if (!light && play.length) main.push(play[dayIndex(dateStr) % play.length]);
    main = main.slice(0, 3);
    var others = mine.filter(function (c) {
      return main.indexOf(c) < 0 && (!c.sundayOnly || dow === 0);
    });
    return { main: main, others: others };
  }

  /* 같은 날 같은 카드의 다음 시도 번호 */
  function nextSeq(log, childId, date, cardId) {
    var max = 0;
    log.rows.forEach(function (r) {
      if (r.child_id === childId && r.date === date && r.card_id === cardId) max = Math.max(max, Number(r.attempt_seq) || 0);
    });
    return max + 1;
  }
  function inProgress(log, kidId) {
    return rowsOf(log, kidId).filter(function (r) { return r.status === 'in_progress'; });
  }
  /* 오늘 시작한 기록 중 그 카드의 마지막 줄 */
  function latestToday(log, kidId, cardId, dateStr) {
    var rows = rowsOf(log, kidId).filter(function (r) { return r.card_id === cardId && r.date === dateStr; });
    rows.sort(function (a, b) { return a.attempt_seq - b.attempt_seq; });
    return rows[rows.length - 1] || null;
  }

  function baseRow(kidId, cardId, now, mode, log) {
    var cid = KIDS[kidId].childId, ts = isoNow(now), date = dateOf(ts);
    return {
      child_id: cid, date: date, card_id: cardId, attempt_seq: nextSeq(log, cid, date, cardId),
      mode: mode, status: 'in_progress', started_at: ts, completed_at: '', self_check: '', trace: '', result: '',
      dollar_status: 'none', resolved_at: '', updated_at: ts, schema_version: SCHEMA_VERSION
    };
  }
  /* 시작: 진행 중 줄을 먼저 만든다(학습앱 열기 직전). 이미 진행 중이면 그 줄을 그대로 돌려준다. */
  function startCard(log, kidId, cardId, opts, now) {
    opts = opts || {};
    if (!KIDS[kidId]) throw new Error('알 수 없는 아이');
    if (!CARD_ID_RE.test(cardId)) throw new Error('카드 번호 형식이 맞지 않아요');
    var cid = KIDS[kidId].childId;
    var open = log.rows.filter(function (r) { return r.child_id === cid && r.card_id === cardId && r.status === 'in_progress'; })[0];
    if (open) return open;
    var row = baseRow(kidId, cardId, now, opts.light ? 'light' : 'normal', log);
    log.rows.push(row);
    return row;
  }
  /* 마무리: 자기확인 3단계 + 흔적. completed_at이 있으면 다시 바꾸지 않는다. */
  function completeRow(row, selfCheck, trace, now) {
    if (!row || row.completed_at) return false;
    if (SELF_CHECKS.indexOf(selfCheck) < 0) throw new Error('자기확인 값이 맞지 않아요');
    var ts = isoNow(now);
    if (ts <= row.updated_at) ts = isoNow(new Date((now ? now.getTime() : Date.now()) + 1000));
    var card = cardById(row.card_id);
    row.completed_at = ts;
    row.self_check = selfCheck;
    row.trace = cleanTrace(trace);
    row.status = row.mode === 'light' ? 'light_done' : 'done';
    row.dollar_status = card && card.dollar ? 'pending' : 'none';
    row.updated_at = ts;
    return true;
  }
  function cleanTrace(t) {
    var s = String(t == null ? '' : t).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40);
    while (s && '=+-@'.indexOf(s.charAt(0)) >= 0) s = s.slice(1).trim();
    return s;
  }
  /* 진행 중 기록 지우기(잘못 눌렀을 때, 부모모드). 백업으로 안 간 줄이라 기기에서만 지운다. */
  function cancelRow(log, key) {
    var i = log.rows.findIndex(function (r) { return keyOf(r) === key && r.status === 'in_progress'; });
    if (i < 0) return false;
    log.rows.splice(i, 1);
    return true;
  }
  /* 쉬는 날(12-25 탭 42번): card_id=rest, mode=rest, status=done, started_at=completed_at, 나머지 빈 값, 달러 none */
  function restDay(log, kidId, now) {
    var cid = KIDS[kidId].childId, ts = isoNow(now), date = dateOf(ts);
    if (log.rows.some(function (r) { return r.child_id === cid && r.date === date && r.card_id === 'rest'; })) return null;
    var row = baseRow(kidId, 'rest', now, 'rest', log);
    row.status = 'done';
    row.completed_at = ts;
    log.rows.push(row);
    return row;
  }
  function isRestDay(log, kidId, dateStr) {
    return rowsOf(log, kidId).some(function (r) { return r.date === dateStr && r.card_id === 'rest'; });
  }

  /* 학습앱에서 돌아온 주소(#lr=1&card=&seq=&kid=&q=&ok=) 읽기. 형식이 틀리면 null */
  function parseReturn(hash) {
    var h = String(hash || '').replace(/^#/, '');
    if (!h) return null;
    var p = {};
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) { try { p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); } catch (e) {} }
    });
    if (p.lr !== '1') return null;
    var kidId = kidByNo(p.kid), seq = Number(p.seq);
    if (!kidId || !CARD_ID_RE.test(p.card || '') || !(seq >= 1 && seq <= 999 && Math.floor(seq) === seq)) return null;
    var out = { kidId: kidId, card: p.card, seq: seq, q: null, ok: null };
    if (p.q !== undefined || p.ok !== undefined) {
      var q = Number(p.q), ok = Number(p.ok);
      if (/^\d+$/.test(p.q || '') && /^\d+$/.test(p.ok || '') && q >= 1 && q <= 500 && ok >= 0 && ok <= q) { out.q = q; out.ok = ok; }
    }
    return out;
  }
  /* 돌아온 결과 적용: 진행 중 줄을 찾아 result만 적는다. 이미 완료된 줄은 그대로 둔다. */
  function applyReturn(log, ret, now) {
    if (!ret) return { action: 'ignore' };
    var cid = KIDS[ret.kidId].childId;
    var cand = log.rows.filter(function (r) {
      return r.child_id === cid && r.card_id === ret.card && Number(r.attempt_seq) === ret.seq;
    }).sort(function (a, b) { return a.started_at < b.started_at ? 1 : -1; });
    var row = cand[0];
    if (!row) return { action: 'missing' };
    if (row.completed_at) return { action: 'already_done', row: row };
    if (ret.q !== null) {
      row.result = ret.q + '/' + ret.ok;
      var ts = isoNow(now);
      row.updated_at = ts > row.updated_at ? ts : row.updated_at;
    }
    return { action: 'finish', row: row };
  }

  /* 복습 칸: 어제까지 기록 중 그 카드의 마지막 완료가 '조금 어려웠어'이고 해결 전인 카드, 오래된 것부터 최대 2개 */
  function reviewCards(log, kidId, dateStr) {
    var last = {};
    rowsOf(log, kidId).forEach(function (r) {
      if (!r.completed_at || r.card_id === 'rest') return;
      var prev = last[r.card_id];
      if (!prev || r.completed_at > prev.completed_at) last[r.card_id] = r;
    });
    return Object.keys(last).map(function (k) { return last[k]; })
      .filter(function (r) { return r.self_check === 'hard' && !r.resolved_at && r.date < dateStr && cardById(r.card_id); })
      .sort(function (a, b) { return a.completed_at < b.completed_at ? -1 : 1; })
      .slice(0, 2)
      .map(function (r) { return cardById(r.card_id); });
  }
  /* 누적 시작일수: started_at 있는 줄이 하나라도 있는 날 수(쉬는 날 제외). 아이끼리 비교하지 않는다. */
  function streak(log, kidId) {
    var days = {};
    rowsOf(log, kidId).forEach(function (r) { if (r.started_at && r.mode !== 'rest') days[r.date] = 1; });
    return Object.keys(days).length;
  }
  function doneCount(log, kidId, dateStr, cardIds) {
    return cardIds.filter(function (id) {
      var r = latestToday(log, kidId, id, dateStr);
      return r && r.completed_at;
    }).length;
  }

  /* ---------- 백업 ---------- */
  function toRecord(row) {
    var rec = {};
    FIELDS.forEach(function (f) { rec[f] = row[f] === undefined || row[f] === null ? '' : row[f]; });
    rec.attempt_seq = Number(rec.attempt_seq);
    rec.schema_version = Number(rec.schema_version) || SCHEMA_VERSION;
    return rec;
  }
  /* 서버(피클 Code.gs)와 같은 기준으로 미리 검사해서, 한 줄 때문에 묶음 전체가 거절되지 않게 한다 */
  function validateRecord(rec) {
    var e = [];
    Object.keys(rec).forEach(function (k) { if (FIELDS.indexOf(k) < 0) e.push('허용 안 된 필드 ' + k); });
    if (['첫째', '둘째', '셋째'].indexOf(rec.child_id) < 0) e.push('child_id');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) e.push('date');
    if (!CARD_ID_RE.test(rec.card_id)) e.push('card_id');
    if (!(rec.attempt_seq >= 1 && rec.attempt_seq <= 99999 && Math.floor(rec.attempt_seq) === rec.attempt_seq)) e.push('attempt_seq');
    if (['normal', 'light', 'rest'].indexOf(rec.mode) < 0) e.push('mode');
    if (['in_progress', 'done', 'light_done'].indexOf(rec.status) < 0) e.push('status');
    if (!TS_RE.test(rec.started_at)) e.push('started_at');
    if (!TS_RE.test(rec.updated_at)) e.push('updated_at');
    if (rec.completed_at && !TS_RE.test(rec.completed_at)) e.push('completed_at');
    if (rec.resolved_at && !TS_RE.test(rec.resolved_at)) e.push('resolved_at');
    if ((rec.status === 'done' || rec.status === 'light_done') && !rec.completed_at) e.push('completed_at 필요');
    if (rec.status === 'in_progress' && rec.completed_at) e.push('completed_at 비워야 함');
    if (rec.self_check && SELF_CHECKS.indexOf(rec.self_check) < 0) e.push('self_check');
    if (rec.dollar_status && ['none', 'pending', 'rated'].indexOf(rec.dollar_status) < 0) e.push('dollar_status');
    if (rec.result) {
      var m = RESULT_RE.exec(rec.result);
      if (!m || +m[1] < 1 || +m[2] > +m[1]) e.push('result');
    }
    if (typeof rec.trace !== 'string' || rec.trace.length > 1000 || (rec.trace && '=+-@'.indexOf(rec.trace.charAt(0)) >= 0)) e.push('trace');
    if (rec.schema_version !== SCHEMA_VERSION) e.push('schema_version');
    return e;
  }
  /* 보낼 줄: 진행 중이 아니고, 이 updated_at 버전을 아직 서버가 받지 않은 줄 */
  function pendingRows(log) {
    return log.rows.filter(function (r) { return r.status !== 'in_progress' && r._sent !== r.updated_at; });
  }
  /* 한 묶음 보내기. postFn(bodyString) → Promise<응답 JSON>. 응답 ok면 보낸 줄에 _sent 표시. */
  function runBackup(log, token, postFn, opts) {
    opts = opts || {};
    var chunk = opts.chunk || 50;
    var rows = pendingRows(log), bad = [], good = [];
    rows.forEach(function (r) {
      var rec = toRecord(r), errs = validateRecord(rec);
      if (errs.length) bad.push({ key: keyOf(r), errors: errs }); else good.push({ row: r, rec: rec });
    });
    var summary = { ok: true, sent: 0, added: 0, skipped: 0, total_rows: null, server_time: '', invalid: bad, error: '' };
    if (!token) { summary.ok = false; summary.error = 'no_token'; return Promise.resolve(summary); }
    if (!good.length) return Promise.resolve(summary);
    var i = 0;
    function next() {
      if (i >= good.length) return Promise.resolve(summary);
      var part = good.slice(i, i + chunk);
      i += chunk;
      var body = JSON.stringify({ token: token, records: part.map(function (g) { return g.rec; }) });
      return postFn(body).then(function (res) {
        if (!res || res.ok !== true) {
          summary.ok = false;
          summary.error = (res && res.error) || 'bad_response';
          if (res && res.errors) summary.serverErrors = res.errors;
          if (res && res.total_rows !== undefined && res.total_rows !== null) summary.total_rows = res.total_rows;
          return summary;
        }
        part.forEach(function (g) { g.row._sent = g.row.updated_at; });
        summary.sent += part.length;
        summary.added += Number(res.added) || 0;
        summary.skipped += Number(res.skipped_duplicate) || 0;
        summary.total_rows = res.total_rows;
        summary.server_time = res.server_time || '';
        return next();
      });
    }
    return next();
  }
  function maskToken(t) {
    t = String(t || '');
    if (!t) return '';
    return t.length <= 6 ? '••••' : t.slice(0, 2) + '••••' + t.slice(-2) + ' (' + t.length + '자)';
  }

  var api = {
    BACKUP_URL: BACKUP_URL, UJIB_URL: UJIB_URL, FIELDS: FIELDS, KIDS: KIDS, APP_LINKS: APP_LINKS, CARDS: CARDS, TRACE: TRACE,
    kidByNo: kidByNo, kidByChildId: kidByChildId, cardById: cardById, isoNow: isoNow, dateOf: dateOf, keyOf: keyOf,
    emptyLog: emptyLog, normalizeLog: normalizeLog, rowsOf: rowsOf, findRow: findRow, todayPlan: todayPlan,
    nextSeq: nextSeq, inProgress: inProgress, latestToday: latestToday, startCard: startCard, completeRow: completeRow,
    cleanTrace: cleanTrace, cancelRow: cancelRow, restDay: restDay, isRestDay: isRestDay, parseReturn: parseReturn,
    applyReturn: applyReturn, reviewCards: reviewCards, streak: streak, doneCount: doneCount, toRecord: toRecord,
    validateRecord: validateRecord, pendingRows: pendingRows, runBackup: runBackup, maskToken: maskToken
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyLog = api;
})(typeof window !== 'undefined' ? window : this);
