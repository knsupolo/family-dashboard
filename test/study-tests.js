// v0.11.0 방학 학습 카드·백업 시험 (가짜 데이터만). 실행: node test/study-tests.js
const assert=require('assert'),fs=require('fs');
const S=require('../study.js');
let pass=0;
async function ok(name,fn){await fn();pass++;console.log('PASS',name)}

// 피클 백업 서버(12-25 탭 56번 명세) 규칙을 흉내 낸 가짜 서버: 토큰 검사, 전부 아니면 전무, 같은 키+같은 updated_at만 건너뜀
function fakeServer(token){
  const rows=[];const calls=[];
  function post(body){
    calls.push(body);
    const b=JSON.parse(body);
    if(b.token!==token)return Promise.resolve({ok:false,error:'unauthorized',added:0,total_rows:null});
    const recs=b.records||[];
    if(!recs.length||recs.length>200)return Promise.resolve({ok:false,error:'bad_request',added:0});
    const errs=[];recs.forEach((r,i)=>{const e=S.validateRecord(r);if(e.length)errs.push({index:i,errors:e})});
    if(errs.length)return Promise.resolve({ok:false,error:'validation_failed',errors:errs,added:0,total_rows:rows.length});
    let added=0,skipped=0;
    recs.forEach(r=>{const k=S.keyOf(r);
      if(rows.some(x=>S.keyOf(x)===k&&x.updated_at===r.updated_at)){skipped++;return}
      rows.push(r);added++});
    return Promise.resolve({ok:true,added,skipped_duplicate:skipped,total_rows:rows.length,server_time:'2027-01-11T10:00:00+09:00'});
  }
  return {post,rows,calls};
}
const T='x'.repeat(32);
const at=(h,m,d)=>new Date(2027,0,d||11,h,m||0,0);

(async()=>{
await ok('카드 풀: card_id 형식·아이별 오늘 카드 최대 3장',()=>{
  S.CARDS.forEach(c=>assert.ok(/^[A-Za-z0-9_-]{1,40}$/.test(c.id),c.id));
  ['kid1','kid2','haeun'].forEach(k=>{const p=S.todayPlan(k,'2027-01-11',false);assert.ok(p.main.length>=1&&p.main.length<=3);
    assert.ok(p.main.every(c=>c.slot===S.KIDS[k].slot))});
  assert.strictEqual(S.todayPlan('kid2','2027-01-11',true).main.length,1);
  assert.ok(!S.todayPlan('kid1','2027-01-11',false).others.some(c=>c.sundayOnly)); // 월요일엔 일요일 카드 없음
  assert.ok(S.todayPlan('kid1','2027-01-17',false).others.some(c=>c.sundayOnly));
  Object.values(S.APP_LINKS).forEach(a=>assert.ok(/^https:\/\//.test(a.url)));
  S.CARDS.filter(c=>c.app&&c.app!=='internal').forEach(c=>assert.ok(S.APP_LINKS[c.app],c.id));
});
await ok('실명 없음: 공개 코드에 아이 이름·토큰 없음',()=>{
  const src=fs.readFileSync(__dirname+'/../study.js','utf8');
  ['하민','하준','하은','BACKUP_TOKEN='].forEach(w=>assert.ok(!src.includes(w),w));
});
await ok('시작→진행 중 줄, 같은 카드 다시 시작하면 같은 줄',()=>{
  const log=S.emptyLog();
  const r=S.startCard(log,'kid1','w1_c1_core_02',{},at(9,5));
  assert.strictEqual(r.status,'in_progress');assert.strictEqual(r.child_id,'첫째');assert.strictEqual(r.attempt_seq,1);
  assert.strictEqual(r.date,'2027-01-11');assert.strictEqual(r.completed_at,'');
  assert.strictEqual(S.startCard(log,'kid1','w1_c1_core_02',{},at(9,6)),r);
  assert.strictEqual(log.rows.length,1);
  assert.strictEqual(S.pendingRows(log).length,0); // 진행 중은 백업 안 함
});
await ok('학습앱 복귀: 결과 적기, 형식 틀린 주소 버림, 완료 뒤엔 무시',()=>{
  const log=S.emptyLog();const r=S.startCard(log,'kid1','w1_c1_core_02',{},at(9,5));
  assert.strictEqual(S.parseReturn('#lr=1&card=w1_c1_core_02&seq=1&kid=9&q=8&ok=6'),null);
  assert.strictEqual(S.parseReturn('#lr=1&card=bad.card&seq=1&kid=1'),null);
  const bad=S.parseReturn('#lr=1&card=w1_c1_core_02&seq=1&kid=1&q=8&ok=9');assert.strictEqual(bad.q,null); // ok>q 버림
  const ret=S.parseReturn('#lr=1&card=w1_c1_core_02&seq=1&kid=1&q=8&ok=6');
  assert.deepStrictEqual(ret,{kidId:'kid1',card:'w1_c1_core_02',seq:1,q:8,ok:6});
  const a=S.applyReturn(log,ret,at(9,25));assert.strictEqual(a.action,'finish');assert.strictEqual(r.result,'8/6');
  S.completeRow(r,'alone','7번',at(9,26));
  assert.strictEqual(r.status,'done');assert.strictEqual(r.dollar_status,'pending'); // 첫째 오전 핵심 = 달러 평가 대상
  const again=S.applyReturn(log,S.parseReturn('#lr=1&card=w1_c1_core_02&seq=1&kid=1&q=10&ok=10'),at(9,30));
  assert.strictEqual(again.action,'already_done');assert.strictEqual(r.result,'8/6');
  assert.strictEqual(S.completeRow(r,'hard','',at(9,40)),false); // completed_at 있으면 안 바뀜
});
await ok('가볍게 모드 → light_done, 흔적 정리(수식 문자·40자)',()=>{
  const log=S.emptyLog();const r=S.startCard(log,'kid2','w1_c2_core_01',{light:true},at(10));
  S.completeRow(r,'help','=SUM(A1)'+'가'.repeat(60),at(10,10));
  assert.strictEqual(r.mode,'light');assert.strictEqual(r.status,'light_done');assert.strictEqual(r.dollar_status,'none');
  assert.ok(!r.trace.startsWith('=')&&r.trace.length<=40);
  assert.deepStrictEqual(S.validateRecord(S.toRecord(r)),[]);
});
await ok('쉬는 날 규약(42번): rest·done·started=completed·빈 값·none, 하루 1줄',()=>{
  const log=S.emptyLog();const r=S.restDay(log,'haeun',at(8));
  assert.strictEqual(r.card_id,'rest');assert.strictEqual(r.mode,'rest');assert.strictEqual(r.status,'done');
  assert.strictEqual(r.started_at,r.completed_at);assert.strictEqual(r.self_check,'');assert.strictEqual(r.result,'');assert.strictEqual(r.dollar_status,'none');
  assert.strictEqual(S.restDay(log,'haeun',at(9)),null);
  assert.strictEqual(S.streak(log,'haeun'),0); // 쉬는 날은 세지 않음
  assert.deepStrictEqual(S.validateRecord(S.toRecord(r)),[]);
});
await ok('시도 번호: 끝낸 카드 한 번 더 하면 seq 2',()=>{
  const log=S.emptyLog();const r=S.startCard(log,'haeun','w1_c3_life_01',{},at(11));S.completeRow(r,'alone','good',at(11,5));
  const r2=S.startCard(log,'haeun','w1_c3_life_01',{},at(12));assert.strictEqual(r2.attempt_seq,2);
  assert.strictEqual(S.latestToday(log,'haeun','w1_c3_life_01','2027-01-11'),r2);
});
await ok('복습 칸: 어제 어려웠어 → 오늘 맨 위, 최대 2개 오래된 순, 해결하면 빠짐',()=>{
  const log=S.emptyLog();
  ['w1_c2_core_01','w1_c2_core_02','w1_c2_play_01'].forEach((id,i)=>{const r=S.startCard(log,'kid2',id,{},at(9+i,0,10));S.completeRow(r,'hard','',at(9+i,10,10))});
  let rv=S.reviewCards(log,'kid2','2027-01-11');
  assert.deepStrictEqual(rv.map(c=>c.id),['w1_c2_core_01','w1_c2_core_02']);
  assert.strictEqual(S.reviewCards(log,'kid2','2027-01-10').length,0); // 같은 날은 아직
  const again=S.startCard(log,'kid2','w1_c2_core_01',{},at(9,0,11));S.completeRow(again,'alone','',at(9,5,11));
  assert.deepStrictEqual(S.reviewCards(log,'kid2','2027-01-12').map(c=>c.id),['w1_c2_core_02','w1_c2_play_01']);
});
await ok('누적 시작일수: 시작한 날 수, 아이별 따로',()=>{
  const log=S.emptyLog();
  S.completeRow(S.startCard(log,'kid1','w1_c1_core_01',{},at(9,0,11)),'alone','',at(9,30,11));S.startCard(log,'kid1','w1_c1_play_01',{},at(10,0,11));
  S.startCard(log,'kid1','w1_c1_core_01',{},at(9,0,12));
  assert.strictEqual(S.startCard(log,'kid1','w1_c1_play_01',{},at(9,0,13)).date,'2027-01-11'); // 하던 카드는 날짜 안 바뀌고 이어감
  assert.strictEqual(S.streak(log,'kid1'),2);assert.strictEqual(S.streak(log,'kid2'),0);
});
await ok('백업: 토큰 없으면 안 보냄, 틀린 토큰은 표시 유지',async()=>{
  const log=S.emptyLog();const r=S.startCard(log,'kid1','w1_c1_core_01',{},at(9));S.completeRow(r,'alone','',at(9,20));
  const srv=fakeServer(T);
  let res=await S.runBackup(log,'',srv.post);assert.strictEqual(res.error,'no_token');assert.strictEqual(srv.calls.length,0);
  res=await S.runBackup(log,'y'.repeat(32),srv.post);assert.strictEqual(res.error,'unauthorized');
  assert.strictEqual(S.pendingRows(log).length,1);
});
await ok('백업: 첫 POST added 1·text/plain 본문 15필드, 다시 보내면 안 보냄',async()=>{
  const log=S.emptyLog();const r=S.startCard(log,'kid1','w1_c1_core_01',{},at(9));S.completeRow(r,'alone','',at(9,20));
  S.startCard(log,'kid2','w1_c2_core_01',{},at(9)); // 진행 중은 제외
  const srv=fakeServer(T);
  const res=await S.runBackup(log,T,srv.post);
  assert.strictEqual(res.ok,true);assert.strictEqual(res.added,1);assert.strictEqual(res.total_rows,1);
  const body=JSON.parse(srv.calls[0]);assert.deepStrictEqual(Object.keys(body),['token','records']);
  assert.deepStrictEqual(Object.keys(body.records[0]),S.FIELDS);
  assert.ok(!('_sent' in body.records[0]));
  assert.strictEqual(S.pendingRows(log).length,0);
  const res2=await S.runBackup(log,T,srv.post);assert.strictEqual(srv.calls.length,1);assert.strictEqual(res2.sent,0);
});
await ok('백업: 완료 뒤 바뀐 줄(평가)은 새 updated_at으로 새 버전 줄',async()=>{
  const log=S.emptyLog();const r=S.startCard(log,'kid1','w1_c1_core_01',{},at(9));S.completeRow(r,'alone','',at(9,20));
  const srv=fakeServer(T);await S.runBackup(log,T,srv.post);
  r.dollar_status='rated';r.updated_at=S.isoNow(at(20,0,17));
  const res=await S.runBackup(log,T,srv.post);
  assert.strictEqual(res.added,1);assert.strictEqual(srv.rows.length,2);
  assert.strictEqual(srv.rows[1].dollar_status,'rated');
});
await ok('백업: 서버가 이미 가진 버전이면 skipped로도 보낸 걸로 표시',async()=>{
  const log=S.emptyLog();const r=S.startCard(log,'kid1','w1_c1_core_01',{},at(9));S.completeRow(r,'alone','',at(9,20));
  const srv=fakeServer(T);await S.runBackup(log,T,srv.post);
  delete r._sent; // 기기가 응답을 못 받은 경우 흉내
  const res=await S.runBackup(log,T,srv.post);
  assert.strictEqual(res.ok,true);assert.strictEqual(res.skipped,1);assert.strictEqual(srv.rows.length,1);
  assert.strictEqual(S.pendingRows(log).length,0);
});
await ok('백업: 120줄은 50줄씩 나눠 보내고, 형식 틀린 줄은 따로 빼서 나머지는 보냄',async()=>{
  const log=S.emptyLog();
  for(let d=1;d<=40;d++)['kid1','kid2','haeun'].forEach(k=>{const r=S.restDay(log,k,new Date(2027,1,d,8));if(!r)return});
  const n=S.pendingRows(log).length;assert.ok(n>=84);
  log.rows[0].card_id='나쁜카드';
  const srv=fakeServer(T);const res=await S.runBackup(log,T,srv.post);
  assert.strictEqual(res.ok,true);assert.strictEqual(res.invalid.length,1);assert.strictEqual(srv.rows.length,n-1);
  assert.ok(srv.calls.length>=2);srv.calls.forEach(c=>assert.ok(JSON.parse(c).records.length<=50));
});
await ok('시각 형식: +09:00 오프셋, 서버 정규식 통과',()=>{
  const s=S.isoNow(at(9,5));assert.ok(/^2027-01-11T09:05:00[+-]\d{2}:\d{2}$/.test(s));
});
await ok('index.html 연결: study.js·버튼·설정·복귀 처리',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  ['study.js?v=1100','data-study=','studySettingsHtml()','bindStudySettings()','handleStudyReturn()','maybeAutoBackup()','fd_backup_token','· v0.11.0']
    .forEach(w=>assert.ok(h.includes(w),w));
  assert.ok(!/BACKUP_TOKEN\s*=/.test(h));
});
console.log('\n'+pass+'개 통과');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
