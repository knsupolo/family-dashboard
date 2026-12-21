const assert=require('assert'),fs=require('fs'),vm=require('vm'),crypto=require('crypto');
const L=require('../logic.js');
let pass=0;function ok(name,fn){fn();pass++;console.log('PASS',name)}
// 한 줄 입력 파싱 (2026-12-19 토요일 기준)
const sat=new Date(2026,11,19);
ok('parse 토요일 2시 둘째 축구',()=>{const p=L.parseQuickInput('토요일 2시 둘째 축구',sat);assert.strictEqual(p.type,'event');assert.strictEqual(p.memberId,'kid2');assert.strictEqual(p.time,'14:00');assert.strictEqual(p.title,'축구');assert.strictEqual(p.date,'2026-12-26')});
ok('parse 내일 하은 준비물',()=>{const p=L.parseQuickInput('내일 하은 준비물 색종이',sat);assert.strictEqual(p.type,'supply');assert.strictEqual(p.date,'2026-12-20');assert.strictEqual(p.title,'색종이')});
ok('parse 장보기',()=>{assert.deepStrictEqual(L.parseQuickInput('장보기 우유'),{type:'shopping',title:'우유'})});
// 달러 계산: 엄마 절반
ok('달러 아빠 매우잘함 10, 엄마 5',()=>{assert.strictEqual(L.gradeDollars('매우잘함','dad'),10);assert.strictEqual(L.gradeDollars('매우잘함','mom'),5);assert.strictEqual(L.gradeDollars('잘함','mom'),3)});
ok('평가 적용+중복 방지',()=>{const s=L.defaultState();s.quests.kid1.push({id:'q1',title:'독서'});assert.strictEqual(L.applyGrade(s,'kid1','q1','매우잘함','mom','2026-12-20'),5);assert.strictEqual(s.dollars.kid1,5);assert.throws(()=>L.applyGrade(s,'kid1','q1','잘함','mom','2026-12-20'))});
ok('빈 상태 판정',()=>{assert.strictEqual(L.isEmptyState(null),true);assert.strictEqual(L.isEmptyState({members:[]}),true);assert.strictEqual(L.isEmptyState(L.defaultState()),false)});
// Code.gs 모의 실행
function mockBackend(){
  const cells={};const props={};
  // A1=버전, A2부터 상태 JSON 조각 (v0.9.3 나눠 저장)
  const sheet={
    getLastRow:()=>Object.keys(cells).reduce((m,k)=>Math.max(m,+k.slice(1)||0),0),
    getRange:(a,b,nr)=>{
      if(typeof a==='string')return{getValue:()=>cells[a]??'',setValue:(v)=>{cells[a]=v}};
      const rows=nr||1;
      return{
        getValues:()=>Array.from({length:rows},(_,i)=>[cells['A'+(a+i)]??'']),
        setValues:(vals)=>{vals.forEach((r,i)=>{cells['A'+(a+i)]=r[0]})},
        clearContent:()=>{for(let i=0;i<rows;i++)delete cells['A'+(a+i)]}
      };
    }
  };
  const ctx={
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>sheet,insertSheet:()=>sheet})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,s)=>[...crypto.createHash('sha256').update(s,'utf8').digest()].map(b=>b>127?b-256:b)},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:(t)=>({setMimeType(){return this},getContent:()=>t})},
    console
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
  const post=(body)=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(body)}}).getContent());
  const get=(action)=>JSON.parse(ctx.doGet({parameter:{action}}).getContent());
  return {post,get,cells};
}
const be=mockBackend();const st=L.defaultState();
ok('백엔드 status 미초기화',()=>{assert.deepStrictEqual(be.get('status'),{ok:true,initialized:false,version:0})});
ok('백엔드 init+load 왕복',()=>{assert.strictEqual(be.post({action:'init',familyCode:'test1234',state:st}).version,1);const l=be.post({action:'load',familyCode:'test1234'});assert.strictEqual(l.ok,true);assert.strictEqual(l.state.members.length,5)});
ok('백엔드 잘못된 가족 코드 거부',()=>{assert.strictEqual(be.post({action:'load',familyCode:'wrong'}).error,'bad_family_code')});
ok('백엔드 빈 덮어쓰기 방지',()=>{assert.strictEqual(be.post({action:'save',familyCode:'test1234',baseVersion:1,state:{members:[]}}).error,'empty_state_rejected')});
ok('백엔드 버전 충돌 방지',()=>{const s2=L.defaultState();s2.dollars.kid1=99;assert.strictEqual(be.post({action:'save',familyCode:'test1234',baseVersion:1,state:s2}).version,2);assert.strictEqual(be.post({action:'save',familyCode:'test1234',baseVersion:1,state:st}).error,'version_conflict');assert.strictEqual(be.post({action:'load',familyCode:'test1234'}).state.dollars.kid1,99)});

// v0.2: 메시지 탭 / PWA / 달력 월·주 / 패드 레이아웃
ok('v0.2 manifest 유효',()=>{const m=JSON.parse(fs.readFileSync(__dirname+'/../manifest.json','utf8'));assert.strictEqual(m.name,'우리집 대시보드');assert.strictEqual(m.display,'standalone');assert.strictEqual(m.orientation,'landscape');assert.ok(m.icons.length>=3)});
ok('v0.2 아이콘 파일 존재',()=>{['icon.svg','icon-192.png','icon-512.png','apple-touch-icon.png'].forEach(f=>assert.ok(fs.statSync(__dirname+'/../'+f).size>100,f))});
ok('v0.2 메시지 탭·장보기 UI 제거',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('아빠에게')&&h.includes('엄마에게')&&h.includes('메시지함'));assert.ok(!h.includes('🛒 장보기'));assert.ok(h.includes('rel="manifest"')&&h.includes('apple-mobile-web-app-capable'))});
ok('v0.2 달력 월/주·터치 상세·패드 레이아웃',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('월 보기')&&h.includes('주 보기')&&h.includes('month-grid'));assert.ok(h.includes('data-kid-card')&&h.includes('data-date')&&h.includes('kidDetail'));assert.ok(h.includes('min-width:1024px')&&h.includes('orientation:landscape'))});
ok('v0.2 기존 state 하위호환',()=>{const s=L.defaultState();assert.ok(Array.isArray(s.requests)&&Array.isArray(s.shopping));s.requests.push({id:'r1',memberId:'kid1',text:'옛 부탁',status:'대기'});assert.strictEqual(s.requests[0].to,undefined)});


// v0.3: 버튼 피드백/사운드/로딩/PIN 모달/캐릭터
ok('v0.3 prompt·alert 제거, PIN 모달',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(!h.includes('prompt(')&&!h.includes('alert('));assert.ok(h.includes('openParentModal')&&h.includes('pin-pad')&&h.includes('pinFail'))});
ok('v0.3 사운드 합성+토글',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('AudioContext')&&h.includes('sndSuccess')&&h.includes('sndError')&&h.includes('fd_sound'))});
ok('v0.3 로딩 스피너',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('showLoading')&&h.includes('class="spinner"')&&h.includes('btn-spin')&&h.includes('불러오는 중'))});
ok('v0.3 SVG 캐릭터 6종·표정',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('charSVG')&&h.includes("kind==='mascot'")&&h.includes("kind==='haeun'")&&h.includes('cheer')&&h.includes('blink'));assert.ok(!h.includes('🦊')&&!h.includes('🐯')&&!h.includes('🐰'))});
ok('v0.3 버튼 눌림·리플',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('button:active')&&h.includes('ripple')&&h.includes('scale(.97)'))});

// v0.3.1: PIN 4~6자리·깜빡임 제거·줌 방지·즉시 반응
ok('v0.3.1 PIN 점 6칸·확인 활성화',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('for(var i=0;i<6;i++)'));assert.ok(h.includes("ok.disabled=pinState.digits.length<4"));assert.ok(h.includes('4자리부터 확인'));assert.ok(h.includes("pinState.digits.length===6)submitPin()"))});
ok('v0.3.1 PIN 부분 업데이트·리플 제외',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('function updatePinUI'));assert.ok(!/function pinKey[\s\S]*?drawPin\(\)/.test(h.slice(h.indexOf('function pinKey'),h.indexOf('function pinFail'))));assert.ok(h.includes("closest('.pin-pad'))return"))});
ok('v0.3.1 줌 방지',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('maximum-scale=1')&&h.includes('user-scalable=no'));assert.ok(h.includes('touch-action:manipulation'));assert.ok(h.includes('gesturestart'));assert.ok(h.includes('input,select,textarea{font-size:18px}'))});
ok('v0.3.1 키패드 pointerdown 즉시 반응',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('b.onpointerdown'));assert.ok(h.includes('e.detail===0'))});
ok('v0.3.1 방학 연동 예정 안내·퀘스트 유지',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('방학 웹앱'));assert.ok(h.includes('data-check'))});

console.log('\n총 '+pass+'개 테스트 통과');
ok('v0.3.2 PIN 모달 불투명·줌/깜빡임 차단',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');assert.ok(h.includes('.modal-back.pin-mode{background:#fff6df'));assert.ok(h.includes('body.modal-open{overflow:hidden}'));assert.ok(h.includes('.pin-pad button{touch-action:none'));assert.ok(h.includes("back.addEventListener('touchend'"));assert.ok(h.includes('animation:none!important'));assert.ok(h.includes("openModal(html,pinMode)"))});

// v0.4: 반복 일정 / 수정·삭제 / 부모 컨트롤
ok('v0.4 매일 반복+종료일',()=>{const e={id:'e1',date:'2026-12-20',repeat:'daily',repeatUntil:'2026-12-22',exceptions:[]};
  assert.strictEqual(L.eventOccursOn(e,'2026-12-19'),false);
  assert.strictEqual(L.eventOccursOn(e,'2026-12-20'),true);
  assert.strictEqual(L.eventOccursOn(e,'2026-12-22'),true);
  assert.strictEqual(L.eventOccursOn(e,'2026-12-23'),false)});
ok('v0.4 매주 반복',()=>{const e={id:'e2',date:'2026-12-19',repeat:'weekly',repeatUntil:'',exceptions:[]}; // 토요일
  assert.strictEqual(L.eventOccursOn(e,'2026-12-26'),true);
  assert.strictEqual(L.eventOccursOn(e,'2027-01-02'),true);
  assert.strictEqual(L.eventOccursOn(e,'2026-12-25'),false)});
ok('v0.4 매월 반복+말일 보정',()=>{const e={id:'e3',date:'2027-01-31',repeat:'monthly',repeatUntil:'',exceptions:[]};
  assert.strictEqual(L.eventOccursOn(e,'2027-02-28'),true);
  assert.strictEqual(L.eventOccursOn(e,'2027-03-31'),true);
  assert.strictEqual(L.eventOccursOn(e,'2027-03-30'),false);
  const e2={id:'e4',date:'2026-12-15',repeat:'monthly',repeatUntil:'2027-02-15',exceptions:[]};
  assert.strictEqual(L.eventOccursOn(e2,'2027-01-15'),true);
  assert.strictEqual(L.eventOccursOn(e2,'2027-03-15'),false)});
ok('v0.4 예외일(이 일정만 삭제)',()=>{const evs=[{id:'e5',date:'2026-12-19',repeat:'weekly',repeatUntil:'',exceptions:[]}];
  assert.strictEqual(L.removeEventOccurrence(evs,'e5','2026-12-26','one'),true);
  assert.strictEqual(evs.length,1);
  assert.strictEqual(L.eventOccursOn(evs[0],'2026-12-26'),false);
  assert.strictEqual(L.eventOccursOn(evs[0],'2027-01-02'),true);
  assert.strictEqual(L.removeEventOccurrence(evs,'e5','2027-01-02','all'),true);
  assert.strictEqual(evs.length,0)});
ok('v0.4 이 일정만 수정(detach)',()=>{const evs=[{id:'e6',memberId:'kid2',date:'2026-12-19',time:'14:00',title:'축구',repeat:'weekly',repeatUntil:'',exceptions:[]}];
  const nu=L.detachOccurrence(evs,'e6','2026-12-26',{title:'축구(시간변경)',time:'15:00',date:'2026-12-26'},'e7');
  assert.strictEqual(nu.repeat,'none');assert.strictEqual(nu.time,'15:00');
  assert.strictEqual(L.occurrencesOn(evs,'2026-12-26').length,1);
  assert.strictEqual(L.occurrencesOn(evs,'2026-12-26')[0].id,'e7');
  assert.strictEqual(L.occurrencesOn(evs,'2027-01-02')[0].title,'축구')});
ok('v0.4 옛 일정 하위호환+마이그레이션',()=>{const s=L.defaultState();
  s.events.push({id:'old',memberId:'kid1',date:'2026-12-20',time:'',title:'옛 일정'});
  s.dollars.kid1=42;delete s.settings;
  const m=L.migrateState(s);
  assert.strictEqual(m.events[0].repeat,'none');assert.deepStrictEqual(m.events[0].exceptions,[]);
  assert.strictEqual(L.eventOccursOn(m.events[0],'2026-12-20'),true);
  assert.strictEqual(L.eventOccursOn(m.events[0],'2026-12-21'),false);
  assert.strictEqual(m.dollars.kid1,42);assert.ok(m.settings.parentPinHash)});
ok('v0.4 occurrencesOn 정렬·원본 불변',()=>{const evs=[
  {id:'b',date:'2026-12-19',time:'15:00',title:'B',repeat:'weekly',exceptions:[]},
  {id:'a',date:'2026-12-26',time:'09:00',title:'A',repeat:'none'}];
  const occ=L.occurrencesOn(evs,'2026-12-26');
  assert.deepStrictEqual(occ.map(e=>e.id),['a','b']);
  assert.strictEqual(occ[1].isRecurring,true);assert.strictEqual(evs[0].occurrenceDate,undefined)});
ok('v0.4 수정·삭제·반복 폼·부모 패널 UI',()=>{const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('openEventForm')&&h.includes('confirmDeleteEvent'));
  assert.ok(h.includes('이 일정만')&&h.includes('전체 반복'));
  assert.ok(h.includes('evRepeat')&&h.includes('evUntilMode')&&h.includes('evSupply'));
  assert.ok(h.includes('parentPanelHtml')&&h.includes('부모 컨트롤')&&h.includes('별도 앱이 아니라'));
  assert.ok(h.includes('parentBanner')&&h.includes('오늘 할일 체크 현황'));
  assert.ok(h.includes('occurrencesOn(state.events'))});

/* v0.5 방학 웹앱 데이터 연동 */
function vacSample(){return {
  members:{dad:{pinHash:'x',balance:0,badges:[]},mom:{pinHash:'',balance:0,badges:[]},
    kid1:{pinHash:'',balance:20,badges:[]},kid2:{pinHash:'',balance:5,badges:[]},kid3:{pinHash:'',balance:3,badges:[]}},
  vacation:{kid1:{start:'2027-01-11',end:'2027-02-28'}},
  timetable:{kid1:{0:[],1:[],2:[],3:[],4:[],5:[],6:[{id:'t1',time:'09:00',title:'수학 숙제'},{id:'t2',time:'10:00',title:'독서'}]},
    kid2:{6:[]},kid3:{6:[{id:'t9',time:'09:30',title:'한글 쓰기'}]}},
  checks:{'2026-12-19|kid1|t1':true},evaluations:{},events:[],coupons:[],savings:[],goals:[],stickers:[]};}
ok('v0.5 방학앱 매핑: 하은=kid3, 오늘 퀘스트·잔액',()=>{
  const vs=vacSample(); // 2026-12-19 토요일(dow 6)
  assert.strictEqual(L.vacKidId('haeun'),'kid3');
  assert.deepStrictEqual(L.vacStats(vs,'kid1','2026-12-19'),{done:1,total:2});
  assert.strictEqual(L.vacTodayQuests(vs,'haeun','2026-12-19')[0].title,'한글 쓰기');
  assert.strictEqual(L.vacBalance(vs,'haeun'),3);
  assert.strictEqual(L.vacIsUsable(null),false);
  assert.strictEqual(L.vacIsUsable({}),false);});
ok('v0.5 방학앱 체크 토글·평가 규칙(엄마 절반, 재평가 차감)',()=>{
  const vs=vacSample();
  assert.strictEqual(L.vacToggleCheck(vs,'kid1','2026-12-19','t2'),true);
  assert.strictEqual(vs.checks['2026-12-19|kid1|t2'],true);
  assert.strictEqual(L.vacApplyGrade(vs,'haeun','good','mom','2026-12-19'),3.5);
  assert.strictEqual(vs.members.kid3.balance,6.5);
  assert.strictEqual(L.vacApplyGrade(vs,'haeun','best','dad','2026-12-19'),10);
  assert.strictEqual(vs.members.kid3.balance,13);
  assert.deepStrictEqual(vs.evaluations['2026-12-19|kid3'],{grade:'best',by:'dad',dollars:10});});
ok('v0.5 연동 UI·코드 기기 저장·충돌 재적용',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('fd_vac_code')&&h.includes('localStorage.setItem'));
  assert.ok(h.includes('vacMutate')&&h.includes("r.error==='conflict'"));
  assert.ok(h.includes('family-vacation-plan')&&h.includes('방학앱 열기'));
  assert.ok(h.includes('vVacationLinked')&&h.includes('data-vac-check')&&h.includes('data-vac-grade'));
  assert.ok(!h.includes('vacCode:vacCode')&&!h.includes('state.vacCode'));});

/* v0.6 페이스타임·문자 */
ok('v0.6 연락 링크 생성·마스킹',()=>{
  assert.strictEqual(L.contactLink('video','010-1234-5678'),'facetime://01012345678');
  assert.strictEqual(L.contactLink('audio','dad@example.com'),'facetime-audio://dad%40example.com');
  assert.strictEqual(L.contactLink('sms','01012345678','아빠, 전화해줘요'),'sms:01012345678?&body='+encodeURIComponent('아빠, 전화해줘요'));
  assert.strictEqual(L.contactLink('video',''),'');
  assert.strictEqual(L.maskContact('010-1234-5678'),'***-****-5678');
  assert.strictEqual(L.maskContact('dad@example.com'),'da***@example.com');});
ok('v0.6 연락 카드·확인 모달·기기 저장 UI',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('fd_contacts')&&h.includes('contactCardHtml')&&h.includes('bindContactCard'));
  assert.ok(h.includes('걸까요?')&&h.includes('callGo'));
  assert.ok(h.includes('openSmsModal')&&h.includes('전화해줘요')&&h.includes('홈 화면에서 대시보드로 돌아와요'));
  assert.ok(h.includes('data-contact-save')&&h.includes('data-contact-clear')&&h.includes('maskContact'));
  assert.ok(!h.includes('state.contacts'));});
console.log('\nv0.6 포함 총 '+pass+'개 테스트 통과');

/* v0.7 복수 요일·복수 참여자·모달 고정·한 화면 */
ok('v0.7 매주 복수 요일(월·수)',()=>{
  const e={id:'w1',date:'2026-12-21',repeat:'weekly',repeatDays:[1,3],repeatUntil:'',exceptions:[]}; // 12/21 월
  assert.strictEqual(L.eventOccursOn(e,'2026-12-21'),true);  // 월
  assert.strictEqual(L.eventOccursOn(e,'2026-12-23'),true);  // 수
  assert.strictEqual(L.eventOccursOn(e,'2026-12-22'),false); // 화
  assert.strictEqual(L.eventOccursOn(e,'2026-12-28'),true);
  assert.strictEqual(L.eventOccursOn(e,'2026-12-16'),false); // 시작 전 수요일
  const e2={id:'w2',date:'2026-12-21',repeat:'weekly',repeatDays:[1,3],repeatUntil:'2026-12-23',exceptions:['2026-12-23']};
  assert.strictEqual(L.eventOccursOn(e2,'2026-12-23'),false); // 예외일
  assert.strictEqual(L.eventOccursOn(e2,'2026-12-28'),false); // 종료일 이후
  const old={id:'w3',date:'2026-12-19',repeat:'weekly',exceptions:[]}; // 옛 단일 매주 호환
  assert.strictEqual(L.eventOccursOn(old,'2026-12-26'),true);
  assert.strictEqual(L.eventOccursOn(old,'2026-12-25'),false);});
ok('v0.7 복수 참여자+마이그레이션',()=>{
  const e={id:'m1',memberId:'kid1',memberIds:['kid1','kid2','haeun'],date:'2026-12-20',repeat:'none'};
  assert.deepStrictEqual(L.eventMemberIds(e),['kid1','kid2','haeun']);
  assert.strictEqual(L.eventHasMember(e,'kid2'),true);
  assert.strictEqual(L.eventHasMember(e,'dad'),false);
  assert.deepStrictEqual(L.eventMemberIds({memberId:'kid2'}),['kid2']); // 옛 단일 호환
  const s=L.defaultState();
  s.events.push({id:'old',memberId:'kid1',date:'2026-12-20',title:'옛 일정'});
  const m=L.migrateState(s);
  assert.deepStrictEqual(m.events[0].memberIds,['kid1']);
  assert.deepStrictEqual(m.events[0].repeatDays,[]);
  assert.strictEqual(m.schema,3);
  const evs=[{id:'r1',memberId:'kid1',memberIds:['kid1','haeun'],date:'2026-12-21',time:'16:00',title:'수영',repeat:'weekly',repeatDays:[1,3],exceptions:[]}];
  const nu=L.detachOccurrence(evs,'r1','2026-12-23',{title:'수영(변경)',date:'2026-12-23'},'r2');
  assert.deepStrictEqual(nu.memberIds,['kid1','haeun']);
  assert.strictEqual(nu.repeat,'none');assert.deepStrictEqual(nu.repeatDays,[]);});
ok('v0.7 UI: 토글·모달 고정·설정 접기·연락줄·한 화면',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('data-ev-member')&&h.includes('data-ev-family')&&h.includes('가족 모두'));
  assert.ok(h.includes('data-ev-day')&&h.includes('매주 요일 (여러 개 선택 가능)'));
  assert.ok(h.includes('.modal{animation:none!important')&&h.includes('overflow-y:auto'));
  assert.ok(h.includes('settingsBtn')&&h.includes('settingsBox'));
  assert.ok(!h.includes('panelGrade')); // 컨트롤 패널 평가 제거
  assert.ok(h.includes('contact-strip')&&!h.includes('contactCardHtml(){')===false);
  assert.ok(h.includes('body[data-tab="today"]')&&h.includes('100dvh'));
  assert.ok(h.includes('suppliesBigHtml'));});
console.log('\nv0.7 포함 총 '+pass+'개 테스트 통과');

/* v0.7.1 패드 잘림·흐릿 수정 */
ok('v0.7.1 UI: safe-area·flex 한 화면·부모모드 스크롤',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('env(safe-area-inset-top)')); // 상단 상태바 겹침 방지
  assert.ok(h.includes('env(safe-area-inset-bottom)'));
  assert.ok(!h.includes('calc(100dvh - 150px)')&&!h.includes('calc(100dvh - 182px)')); // 하드코딩 높이 제거
  assert.ok(h.includes('#app{min-height:100dvh;display:flex;flex-direction:column}')); // v0.10.2 기본 한 화면+열면 페이지 스크롤
  assert.ok(h.includes('nav#tabs{position:static;flex:0 0 auto}'));
  assert.ok(!h.includes('body[data-tab="today"].parent-on{height:auto')); // 부모모드도 한 화면
  assert.ok(h.includes('minmax(0,6fr)')); // 좌우 잘림 방지
  assert.ok(!h.includes('backdrop-filter'));
  assert.ok(h.includes('color:#1f2937')&&h.includes('text-shadow:none')); // 제목 진하게 (v0.9.2 잉크색)
  assert.ok(h.includes('overflow-x:hidden;max-width:100%'));}); // 가로 넘침 차단
console.log('\nv0.7.1 포함 총 '+pass+'개 테스트 통과');

/* v0.8 구글캘린더 가져오기 */
ok('v0.8 gcal 매핑: 시간 일정·종일·장소·원본 id',()=>{
  const g={id:'ev1',calendarId:'cal1',calendarName:'가족',title:' 축구 ',start:'2026-12-26T14:00',end:'2026-12-26T15:00',allDay:false,location:'운동장',description:'물병'};
  const e=L.gcalToDashEvent(g,['kid2','haeun'],'g1');
  assert.strictEqual(e.date,'2026-12-26');assert.strictEqual(e.time,'14:00');
  assert.strictEqual(e.title,'축구');assert.deepStrictEqual(e.memberIds,['kid2','haeun']);
  assert.strictEqual(e.memberId,'kid2');assert.strictEqual(e.source,'gcal');
  assert.strictEqual(e.sourceId,'ev1');assert.strictEqual(e.location,'운동장');assert.strictEqual(e.note,'물병');
  assert.ok(e.sourceKey.includes('cal1|ev1|2026-12-26|14:00'));
  const all=L.gcalToDashEvent({id:'ev2',calendarId:'cal1',title:'여행',start:'2027-01-03',end:'2027-01-04',allDay:true},[],'g2');
  assert.strictEqual(all.time,'');assert.strictEqual(all.allDay,true);
  assert.deepStrictEqual(all.memberIds,['kid1']);});
ok('v0.8 gcal 중복 판정: 원본 id·제목+날짜+시간·반복 발생일',()=>{
  const g={id:'ev1',calendarId:'cal1',title:'축구',start:'2026-12-26T14:00',allDay:false};
  const imported=L.gcalToDashEvent(g,['kid2'],'g1');
  assert.strictEqual(L.gcalIsDuplicate([imported],g),true); // 재가져오기 중복
  assert.strictEqual(L.gcalIsDuplicate([{id:'x',title:' 축구 ',date:'2026-12-26',time:'14:00',repeat:'none'}],g),true);
  assert.strictEqual(L.gcalIsDuplicate([{id:'x',title:'축구',date:'2026-12-26',time:'15:00',repeat:'none'}],g),false);
  const weekly={id:'w',title:'축구',date:'2026-12-19',time:'14:00',repeat:'weekly',repeatDays:[6],exceptions:[]};
  assert.strictEqual(L.gcalIsDuplicate([weekly],g),true); // 12/26 토요일 발생
  assert.strictEqual(L.gcalIsDuplicate([],g),false);});
ok('v0.8 백엔드 calendars/calendarEvents+가족 코드+권한 오류',()=>{
  const cells={};const props={};
  // A1=버전, A2부터 상태 JSON 조각 (v0.9.3 나눠 저장)
  const sheet={
    getLastRow:()=>Object.keys(cells).reduce((m,k)=>Math.max(m,+k.slice(1)||0),0),
    getRange:(a,b,nr)=>{
      if(typeof a==='string')return{getValue:()=>cells[a]??'',setValue:(v)=>{cells[a]=v}};
      const rows=nr||1;
      return{
        getValues:()=>Array.from({length:rows},(_,i)=>[cells['A'+(a+i)]??'']),
        setValues:(vals)=>{vals.forEach((r,i)=>{cells['A'+(a+i)]=r[0]})},
        clearContent:()=>{for(let i=0;i<rows;i++)delete cells['A'+(a+i)]}
      };
    }
  };
  const mkEv=(id,title,start,end,allDay)=>({getId:()=>id,getTitle:()=>title,
    getStartTime:()=>start,getEndTime:()=>end,isAllDayEvent:()=>allDay,
    getLocation:()=>'운동장',getDescription:()=>'메모'});
  const cal={getId:()=>'cal1',getName:()=>'가족',isMyPrimaryCalendar:()=>true,
    getEvents:(from,to)=>[mkEv('ev1','축구',new Date(2026,11,26,14,0),new Date(2026,11,26,15,0),false),
      mkEv('ev2','여행',new Date(2027,0,3),new Date(2027,0,4),true)]};
  const ctx={
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>sheet,insertSheet:()=>sheet})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(a,s)=>[...crypto.createHash('sha256').update(s,'utf8').digest()].map(b=>b>127?b-256:b),
      formatDate:(d,tz,f)=>{const p=n=>String(n).padStart(2,'0');
        const base=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
        return f==='yyyy-MM-dd'?base:base+'T'+p(d.getHours())+':'+p(d.getMinutes())}},
    Session:{getScriptTimeZone:()=>'Asia/Seoul'},
    CalendarApp:{getAllCalendars:()=>[cal],getCalendarById:id=>id==='cal1'?cal:null},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:(t)=>({setMimeType(){return this},getContent:()=>t})},
    console};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
  const post=(body)=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(body)}}).getContent());
  assert.strictEqual(post({action:'init',familyCode:'test1234',state:L.defaultState()}).ok,true);
  assert.strictEqual(post({action:'calendars',code:'wrong'}).error,'bad_family_code');
  const cals=post({action:'calendars',code:'test1234'});
  assert.deepStrictEqual(cals.calendars,[{id:'cal1',name:'가족',primary:true}]);
  const evs=post({action:'calendarEvents',code:'test1234',calendarId:'cal1',from:'2026-12-01',to:'2027-01-31'});
  assert.strictEqual(evs.ok,true);assert.strictEqual(evs.events.length,2);
  assert.strictEqual(evs.events[0].start,'2026-12-26T14:00');
  assert.strictEqual(evs.events[0].location,'운동장');
  assert.strictEqual(evs.events[1].allDay,true);assert.strictEqual(evs.events[1].start,'2027-01-03');
  assert.strictEqual(post({action:'calendarEvents',code:'test1234',calendarId:'cal1',from:'2026-01-01',to:'2026-12-31'}).error,'range_too_long');
  // 권한 승인 전: CalendarApp이 권한 오류를 던지면 안내 코드로 변환
  ctx.CalendarApp={getAllCalendars:()=>{throw new Error('You do not have permission to call CalendarApp.getAllCalendars')}};
  const denied=post({action:'calendars',code:'test1234'});
  assert.strictEqual(denied.error,'calendar_permission_needed');
  assert.ok(denied.message.includes('권한 승인'));});
ok('v0.8 UI: 설정 안 캘린더 가져오기·미리보기·승인 안내',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('📅 구글캘린더 가져오기')&&h.includes('gcalLoad')&&h.includes('gcalPreview')&&h.includes('gcalImport'));
  assert.ok(h.includes('data-gcal-cal')&&h.includes('data-gcal-ev')); // v0.9 전역 참여자 선택은 자동 지정으로 교체
  assert.ok(h.includes('이미 있음')&&h.includes('gcalIsDuplicate'));
  assert.ok(h.includes('처음 한 번 구글 권한 승인이 필요해요'));
  assert.ok(h.includes("action:'calendars'")&&h.includes("action:'calendarEvents'"));
  const gs=fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8');
  assert.ok(gs.includes('calendar.readonly')&&gs.includes('spreadsheets.currentonly'));
  assert.ok(gs.includes('CalendarApp.getAllCalendars')&&gs.includes('getEvents(from, end)'));
  const mf=JSON.parse(fs.readFileSync(__dirname+'/../apps-script/appsscript.json','utf8'));
  assert.ok(mf.oauthScopes.includes('https://www.googleapis.com/auth/calendar.readonly'));});
ok('v0.8.1 기본 API 내장: ?api= 없이도 동작',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes("var DEFAULT_API='https://script.google.com/macros/s/AKfycbwXyJio56Isd6Jx-fkN6WCyxZc12WW_fsypxTRV5kpaA1hmpB_h65kNBEuQf4c-4fZD/exec'"));
  assert.ok(h.includes("params.get('api')||localStorage.getItem('fd_api')||DEFAULT_API"));
  const mf=JSON.parse(fs.readFileSync(__dirname+'/../manifest.json','utf8'));
  assert.ok(mf.start_url.includes('api='));});
console.log('\nv0.8.1 포함 총 '+pass+'개 테스트 통과');

/* v0.8.2 상단 연동 아이콘 토글·중복 메뉴 제거 */
ok('v0.8.2 UI: 상단 ⚙️ 고정 바인딩·열릴 때만 렌더·부모모드 전용',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  // 상단 헤더에 고정 아이콘 1개, 아이모드에서는 hidden
  assert.strictEqual((h.match(/id="settingsBtn"/g)||[]).length,1);
  assert.ok(h.includes('id="settingsBtn"')&&h.includes('aria-expanded="false" hidden'));
  assert.ok(h.includes('sb.hidden=!parent')); // 아이모드 숨김
  assert.ok(h.includes("if(!parent){sndClick();openParentModal();return}")); // 눌러도 PIN 요구
  // 핸들러는 boot에서 정적 DOM에 1회 바인딩(렌더로 소실되지 않음), 소리·토글 포함
  assert.ok(h.includes("$('settingsBtn').onclick=function(){"));
  assert.ok(h.includes('settingsOpen=!settingsOpen;sndClick();render();'));
  assert.ok(h.includes("sb.classList.toggle('on',settingsOpen)")); // 눌림 표시
  // 설정 메뉴는 열릴 때만 DOM에 렌더, 닫으면 제거(중복·잔류 없음)
  assert.ok(h.includes('renderSettingsModal();')); // v0.9.2부터 중앙 팝업으로 렌더
  assert.strictEqual((h.match(/id="vacCodeInput"/g)||[]).length,1);
  assert.strictEqual((h.match(/id="gcalLoad"/g)||[]).length,1);
  assert.ok(!h.includes('settingsToggle')); // 옛 패널 토글 제거
  const panel=h.slice(h.indexOf('function parentPanelHtml()'),h.indexOf('function closeSettings()'));
  assert.ok(!panel.includes('vacCodeInput')&&!panel.includes('gcalHtml()')&&!panel.includes('data-contact-save'));
  assert.ok(h.includes('function bindSettings()')&&h.includes('bindSettings();'));
  assert.ok(h.includes('settingsOpen=false;render();sndClick()')); // 부모모드 끄면 설정도 닫힘
});
console.log('\nv0.8.2 포함 총 '+pass+'개 테스트 통과');

/* v0.9 하단 메뉴 축소·숨김 / 참여자 자동 구분 / 자동 동기화 */
ok('v0.9 참여자 자동 구분 규칙',()=>{
  assert.deepStrictEqual(L.gcalAutoMembers('하민 병원 예약'),['kid1']);
  assert.deepStrictEqual(L.gcalAutoMembers('하준 축구'),['kid2']);
  assert.deepStrictEqual(L.gcalAutoMembers('박지성축구센터 크리스마스 휴무 (둘째 아들)'),['kid2']);
  assert.deepStrictEqual(L.gcalAutoMembers('하민 야구'),['kid1']);
  assert.deepStrictEqual(L.gcalAutoMembers('배드민턴 레슨 (하민·하은)'),['kid1','haeun']);
  assert.deepStrictEqual(L.gcalAutoMembers('하은 방송댄스'),['haeun']);
  assert.deepStrictEqual(L.gcalAutoMembers('와이프 생일'),['mom']);
  assert.deepStrictEqual(L.gcalAutoMembers('하민 생일'),['kid1']);
  assert.deepStrictEqual(L.gcalAutoMembers('아버지 생일'),L.FAMILY_ALL);
  assert.deepStrictEqual(L.gcalAutoMembers('카니발 타이어 점검'),['dad']);
  assert.deepStrictEqual(L.gcalAutoMembers('아빠 겨울방학'),L.FAMILY_ALL);
  assert.deepStrictEqual(L.gcalAutoMembers('소노벨 비발디파크 숙박'),L.FAMILY_ALL);
  assert.deepStrictEqual(L.gcalAutoMembers('뭔지 모를 일정'),L.FAMILY_ALL);});
ok('v0.9 자동 동기화 병합: 추가·수정·삭제·수동 보호',()=>{
  const g=(id,title,start)=>({id,calendarId:'fam',calendarName:'가족',title,start,
    end:start,allDay:false,location:'',description:''});
  const manual={id:'m1',memberId:'kid1',memberIds:['kid1'],date:'2026-12-21',time:'10:00',
    title:'직접 만든 일정',repeat:'none',repeatDays:[],repeatUntil:'',exceptions:[]};
  const old=L.gcalToDashEvent(g('a','하준 축구','2026-12-26T10:00'),['dad','mom','kid1','kid2','haeun'],'g-old');
  const edited=L.gcalToDashEvent(g('b','하민 야구','2026-12-26T11:00'),['kid1'],'g-edited');
  edited.memberIds=['kid1','dad'];edited.memberId='kid1';edited.memberManual=true;
  const gone=L.gcalToDashEvent(g('c','하은 방송댄스','2026-12-26T11:00'),['haeun'],'g-gone');
  const outside=L.gcalToDashEvent(g('d','먼 미래 일정','2027-06-01T10:00'),['dad'],'g-out');
  const res=L.gcalSyncMerge([manual,old,edited,gone,outside],
    [g('a','하준 축구','2026-12-26T10:30'),g('b','하민 야구','2026-12-26T11:00'),
     g('e','배드민턴 레슨','2026-12-21T18:30')],
    {from:'2026-12-20',to:'2027-03-20',calendarIds:['fam'],newId:(x,n)=>'g-new-'+n});
  assert.strictEqual(res.added,1);assert.strictEqual(res.updated,1);assert.strictEqual(res.removed,1);
  const byId={};res.events.forEach(e=>byId[e.id]=e);
  assert.ok(byId['m1']); // 수동 일정 유지
  assert.strictEqual(byId['g-old'].time,'10:30'); // 시간 수정 반영
  assert.deepStrictEqual(byId['g-old'].memberIds,['kid2']); // 참여자 자동 교정
  assert.deepStrictEqual(byId['g-edited'].memberIds,['kid1','dad']); // 수동 수정 보호
  assert.ok(!byId['g-gone']); // 구글에서 지워진 일정 제거
  assert.ok(byId['g-out']); // 범위 밖 유지
  assert.deepStrictEqual(byId['g-new-0'].memberIds,['kid1','haeun']);
  // tombstone: 부모가 지운 일정은 되살리지 않음
  const res2=L.gcalSyncMerge([],[g('z','하준 축구','2026-12-26T10:00')],
    {from:'2026-12-20',to:'2027-03-20',calendarIds:['fam'],
     tombstones:[L.gcalIdentityKey(g('z','하준 축구','2026-12-26T10:00'))]});
  assert.strictEqual(res2.added,0);assert.strictEqual(res2.events.length,0);});
ok('v0.9 UI: 작은 하단 메뉴·숨김 토글·자동 동기화·버전',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('id="tabsHideBtn"')&&h.includes('id="tabsShowBtn"'));
  assert.ok(h.includes("localStorage.getItem('fd_tabs_hidden')"));
  assert.ok(h.includes('body.tabs-hidden nav#tabs{display:none}'));
  assert.ok(h.includes('nav#tabs button .tab-icon svg{width:23px'));
  assert.ok(h.includes('gcalAutoSync')&&h.includes('10*60*1000')&&h.includes('startGcalAutoSync()'));
  assert.ok(h.includes("c.name==='가족'")); // 선택 없으면 가족 캘린더
  assert.ok(h.includes('gcalSyncMerge')&&h.includes('fd_gcal_last_sync'));
  assert.ok(h.includes('gcalWhoHtml(g)')); // 미리보기 자동 참여자
  assert.ok(h.includes('memberManual=true')); // 수동 수정 보호 표시
  assert.ok(h.includes('gcalTombstones'));
  assert.ok(h.includes('logic.js?v=110'));
  assert.ok(!h.includes('data-gcal-member')); // 전역 참여자 선택 제거
});
console.log('\nv0.9.0 포함 총 '+pass+'개 테스트 통과');

/* v0.9.1 실기기 피드백: 토글 위치·중앙 정렬 / 구글 중심 동기화 */
ok('v0.9.1 가족 아닌 생일 제외 판정',()=>{
  assert.strictEqual(L.gcalIsExcluded('김인영님의 생일'),true);
  assert.strictEqual(L.gcalIsExcluded('김재현 생일'),true);
  assert.strictEqual(L.gcalIsExcluded('하민 생일'),false);
  assert.strictEqual(L.gcalIsExcluded('와이프 생일'),false);
  assert.strictEqual(L.gcalIsExcluded('아버지 생일'),false);
  assert.strictEqual(L.gcalIsExcluded('장모님 생일'),false);
  assert.strictEqual(L.gcalIsExcluded('하준 축구'),false);});
ok('v0.9.1 동기화: 제외 생일·미선택 캘린더·옛 가져오기 정리',()=>{
  const g=(id,cal,title,start)=>({id,calendarId:cal,calendarName:cal,title,start,
    end:start,allDay:false,location:'',description:''});
  const manual={id:'m1',memberId:'kid1',memberIds:['kid1'],date:'2026-12-23',time:'',
    title:'직접 만든 일정',repeat:'none',repeatDays:[],repeatUntil:'',exceptions:[]};
  // 이미 들어와 있는 친구 생일 (가족 캘린더에서 온 것처럼)
  const friendBday=L.gcalToDashEvent(g('fb','fam','김인영님의 생일','2026-12-23'),['dad'],'g-friend');
  // 선택되지 않은 기본 캘린더에서 예전에 가져온 방송댄스 (구글에서는 삭제됨)
  const dance=L.gcalToDashEvent(g('dc','primary','하은이 방송댄스','2026-12-26T11:00'),['haeun'],'g-dance');
  // sourceKey/calendarId 없는 옛 가져오기: 구글에 같은 일정이 있어 갱신돼야 함
  const legacy={id:'g-legacy',memberId:'dad',memberIds:['dad'],date:'2026-12-26',time:'10:00',
    title:'하준 축구',repeat:'none',repeatDays:[],repeatUntil:'',exceptions:[],source:'gcal'};
  // 옛 가져오기 반복 일정: 구글에 없음 -> 제거
  const legacyRepeat={id:'g-legacy-rep',memberId:'haeun',memberIds:['haeun'],date:'2026-08-01',time:'11:00',
    title:'하은 방송댄스',repeat:'weekly',repeatDays:[6],repeatUntil:'',exceptions:[],source:'gcal'};
  // 옛 가져오기 단건: 구글에 없음 -> 제거
  const legacyGone={id:'g-legacy-gone',memberId:'dad',memberIds:['dad'],date:'2026-12-27',time:'09:00',
    title:'사라진 일정',repeat:'none',repeatDays:[],repeatUntil:'',exceptions:[],source:'gcal',calendarName:'가족'};
  const res=L.gcalSyncMerge([manual,friendBday,dance,legacy,legacyRepeat,legacyGone],
    [g('fb','fam','김인영님의 생일','2026-12-23'),
     g('s1','fam','하준 축구','2026-12-26T10:00'),
     g('hb','fam','하민 생일','2027-03-03')],
    {from:'2026-12-20',to:'2027-03-20',calendarIds:['fam'],newId:(x,n)=>'g-new-'+n});
  const byId={};res.events.forEach(e=>byId[e.id]=e);
  assert.ok(byId['m1']); // 직접 만든 수동 일정 유지
  assert.ok(!byId['g-friend']); // 친구 생일 기존 것도 제거, 다시 안 들어옴
  assert.ok(!byId['g-dance']); // 미선택 캘린더 일정 제거
  assert.ok(!byId['g-legacy-rep']); // 반복 옛 가져오기 제거
  assert.ok(!byId['g-legacy-gone']); // 구글에 없는 옛 가져오기 제거
  assert.ok(byId['g-legacy']); // 제목+날짜+시간 매칭으로 유지·갱신
  assert.strictEqual(byId['g-legacy'].calendarId,'fam');
  assert.ok(byId['g-legacy'].sourceKey.includes('s1'));
  assert.deepStrictEqual(byId['g-legacy'].memberIds,['kid2']);
  assert.strictEqual(res.added,1); // 하민 생일만 추가
  assert.ok(res.events.some(e=>e.title==='하민 생일'));});
ok('v0.9.1 UI: 토글 같은 자리·세로 중앙·버전',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  // 숨김/보이기 토글 모두 오른쪽 아래 같은 고정 위치·크기
  assert.ok(h.includes('nav#tabs button#tabsHideBtn{position:fixed;right:calc(10px + env(safe-area-inset-right))'));
  assert.ok(h.includes('#tabsShowBtn{position:fixed;right:calc(10px + env(safe-area-inset-right))'));
  assert.ok((h.match(/bottom:calc\(6px \+ env\(safe-area-inset-bottom\)\)/g)||[]).length>=2);
  // 메뉴 버튼 아이콘+글자 세로 중앙
  assert.ok(h.includes('align-items:stretch'));
  assert.ok(h.includes('flex-direction:column;align-items:center;justify-content:center'));
  // 미리보기에서도 가족 아닌 생일 제외
  assert.ok(h.includes('gcalIsExcluded(g.title)')&&h.includes('가족 아님 · 제외'));
  assert.ok(h.includes('logic.js?v=110'));});
console.log('\nv0.9.1 포함 총 '+pass+'개 테스트 통과');

/* v0.9.2 실기기 사진 피드백: 얇은 하단 메뉴 / 진한 제목 / 새로고침 제거 / 설정 팝업 */
ok('v0.9.2 UI: 얇은 메뉴·진한 제목·새로고침 제거·설정 팝업·버전',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  // 아이콘·폰트 크기는 유지하고 바 여백만 축소
  assert.ok(h.includes('nav#tabs button .tab-icon svg{width:23px'));
  assert.ok(h.includes('nav#tabs button{max-width:190px;font-size:13px;padding:1px 4px 0}'));
  assert.ok(h.includes('padding:2px calc(56px + env(safe-area-inset-right)) calc(2px + env(safe-area-inset-bottom))'));
  // 제목 진한 잉크색
  assert.ok(h.includes('.logo h1{font-size:26px;color:#1f2937;font-weight:900'));
  assert.ok(!h.includes('color:#2f7a00'));
  // 상단 새로고침 버튼 제거, 동기화 시각 표시는 유지
  assert.ok(!h.includes('refreshBtn'));
  assert.ok(h.includes('id="syncState"'));
  // 설정은 메인 영역이 아니라 중앙 팝업, 배경 클릭·닫기 버튼으로 닫힘
  assert.ok(!h.includes('settingsArea'));
  assert.ok(h.includes('id="settingsModalRoot"')&&h.includes('settingsModalBack'));
  assert.ok(h.includes("e.target.id==='settingsModalBack'"));
  assert.ok(h.includes("$('settingsClose').onclick=closeSettings"));
  assert.ok(h.includes('max-height:92dvh;overflow-y:auto'));
  assert.ok(h.includes('logic.js?v=110'));});
console.log('\nv0.9.2 포함 총 '+pass+'개 테스트 통과');

/* v0.9.3: 부모 컨트롤 접기 / 모든 탭 한 화면 / 아이 프로필 사진 */
ok('v0.9.3 사진 dataURL 판정·상한',()=>{
  const tiny='data:image/jpeg;base64,'+Buffer.from('fakejpeg').toString('base64');
  assert.strictEqual(L.isPhotoDataUrl(tiny),true);
  assert.strictEqual(L.isPhotoDataUrl('https://example.com/a.jpg'),false);
  assert.strictEqual(L.isPhotoDataUrl('data:text/html;base64,PHNjcmlwdD4='),false);
  assert.strictEqual(L.isPhotoDataUrl(''),false);
  assert.strictEqual(L.isPhotoDataUrl(null),false);
  assert.ok(L.PHOTO_MAX_CHARS<=12000); // 시트 셀 제한 대비 상한
  assert.strictEqual(L.isPhotoDataUrl('data:image/jpeg;base64,'+'A'.repeat(25000)),false);}); // 옛 사진 상한 초과는 거부
ok('v0.9.3 사진 state 마이그레이션',()=>{
  const tiny='data:image/jpeg;base64,'+Buffer.from('fakejpeg').toString('base64');
  const s=L.migrateState({members:L.defaultState().members,photos:{kid1:tiny,kid2:'javascript:alert(1)',haeun:123}});
  assert.strictEqual(s.photos.kid1,tiny);
  assert.strictEqual(s.photos.kid2,undefined); // 잘못된 값 제거
  assert.strictEqual(s.photos.haeun,undefined);
  const old=L.migrateState({members:L.defaultState().members}); // 옛 state에 photos 없음
  assert.deepStrictEqual(old.photos,{});
  assert.deepStrictEqual(L.defaultState().photos,{});});
ok('v0.9.3 백엔드 큰 state 나눠 저장 왕복',()=>{
  const b=mockBackend();const big=L.defaultState();
  big.photos={kid1:'data:image/jpeg;base64,'+'A'.repeat(11000),
              kid2:'data:image/jpeg;base64,'+'B'.repeat(11000),
              haeun:'data:image/jpeg;base64,'+'C'.repeat(11000)};
  big.events=Array.from({length:300},(_,i)=>({id:'e'+i,memberId:'kid1',memberIds:['kid1'],
    date:'2026-12-21',time:'10:00',title:'일정 '+i+' '+'가'.repeat(40),repeat:'none',repeatDays:[],repeatUntil:'',exceptions:[],supply:''}));
  assert.ok(JSON.stringify(big).length>50000); // 셀 한 개 제한 초과 크기
  assert.strictEqual(b.post({action:'init',familyCode:'test1234',state:big}).version,1);
  const l=b.post({action:'load',familyCode:'test1234'});
  assert.strictEqual(l.ok,true);
  assert.strictEqual(l.state.photos.haeun,big.photos.haeun);
  assert.strictEqual(l.state.events.length,300);
  // 작아진 state로 다시 저장하면 남은 조각이 섞이지 않음
  const small=L.defaultState();
  assert.strictEqual(b.post({action:'save',familyCode:'test1234',baseVersion:1,state:small}).version,2);
  const l2=b.post({action:'load',familyCode:'test1234'});
  assert.deepStrictEqual(l2.state.photos,{});
  assert.strictEqual(l2.state.events.length,0);});
ok('v0.9.3 UI: 컨트롤 접기·한 화면·사진 등록·버전',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  // v0.10.3: 부모 컨트롤 중복 버튼 제거, PIN 변경만 남음
  assert.ok(!h.includes('id="panelToggleBtn"')&&!h.includes('id="quickBtn"'));
  assert.ok(h.includes('id="panelPin"'));
  // 모든 탭 한 화면: 달력 그리드 행 배분, 메시지 좌우 배치, 영역 안 스크롤
  assert.ok(h.includes('L.monthWeeks(y,mo)')); // 현재 달 주 수만큼만 행(v0.10.2)
  assert.ok(h.includes('body[data-tab="msg"] main{display:grid'));
  assert.ok(!h.includes('body[data-tab="today"] .kids-grid{height:100%')); // 카드 내부 스크롤 제거(v0.10.2)
  assert.ok(h.includes('class="card cal-card"'));
  // 프로필 사진: 카드 아이콘에서 변경(v0.10.5), 동그란 표시, 축소 저장
  assert.ok(h.includes('data-photo-change')&&h.includes('data-photo-input'));
  assert.ok(h.includes('data-photo-clear')&&h.includes('기본 캐릭터로'));
  assert.ok(h.includes('handlePhotoFile')&&h.includes('L.PHOTO_MAX_CHARS'));
  assert.ok(h.includes('avatar-photo')&&h.includes('border-radius:50%'));
  assert.ok(!h.includes('id="panelPhoto"')); // 사진 변경은 카드 아이콘에서만(v0.10.5)
  assert.ok(h.includes('logic.js?v=110'));});

/* v0.10.0: 메뉴 개편 / 아이별 체크리스트 */
ok('v0.10 체크 항목: 고정·요일·오늘만·자동 준비물',()=>{
  const st=L.migrateState(L.defaultState());
  st.checkItems=[
    {id:'a',kidId:'kid1',title:'양치',kind:'fixed',repeat:'daily',days:[],slot:'아침',date:'',needParent:false},
    {id:'b',kidId:'kid1',title:'훈련',kind:'fixed',repeat:'weekdays',days:[6],slot:'저녁',date:'',needParent:true},
    {id:'c',kidId:'kid1',title:'오늘만',kind:'today',repeat:'daily',days:[],slot:'하교 후',date:'2026-12-19',needParent:false},
    {id:'d',kidId:'kid2',title:'남의 것',kind:'fixed',repeat:'daily',days:[],slot:'아침',date:'',needParent:false}];
  st.supplies=[{id:'s1',memberId:'kid1',date:'2026-12-19',title:'색종이'}];
  const sat=L.checkItemsForDate(st,'kid1','2026-12-19').map(i=>i.title);
  assert.ok(sat.includes('양치')&&sat.includes('훈련')&&sat.includes('오늘만'));
  assert.ok(sat.some(t=>t.includes('준비물 챙기기: 색종이')));
  assert.ok(!sat.includes('남의 것'));
  const sun=L.checkItemsForDate(st,'kid1','2026-12-20').map(i=>i.title);
  assert.ok(sun.includes('양치')&&!sun.includes('훈련')&&!sun.includes('오늘만'));});
ok('v0.10 체크 기록: 토글·부모 확인·수동 삭제만',()=>{
  const st=L.migrateState(L.defaultState());
  assert.strictEqual(L.toggleCheckRecord(st,'kid1','2026-12-19','a'),true);
  L.confirmCheckRecord(st,'kid1','2026-12-19','a');
  assert.strictEqual(st.checkRecords['2026-12-19|kid1|a'].parentOk,true);
  assert.strictEqual(L.toggleCheckRecord(st,'kid1','2026-12-19','a'),false);
  assert.strictEqual(st.checkRecords['2026-12-19|kid1|a'].parentOk,false);
  L.toggleCheckRecord(st,'kid1','2026-12-20','a');
  assert.strictEqual(L.deleteCheckRecordsBefore(st,'2026-12-20'),1);
  assert.ok(st.checkRecords['2026-12-20|kid1|a']);});
ok('v0.10 UI: 메뉴 오늘/일정/체크/메시지·체크 탭·달러 숨김',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes("['today','home','오늘'],['schedule','cal','일정'],['check','check','체크'],['msg','mail','메시지'"));
  assert.ok(!h.includes("['vacation','beach','방학']"));
  assert.ok(h.includes('function vCheck()')&&h.includes('function vSchedule()'));
  assert.ok(h.includes('vacationPeriodHtml')&&h.includes('방학 기간'));
  assert.ok(h.includes('data-check-toggle')&&h.includes('data-vac-grade'));
  assert.ok(h.includes("id=\"checkRecordsDel\"")&&h.includes('자동으로 지워지지 않아요'));
  assert.ok(h.includes("$('dollarPill').style.display=parent?'':'none'"));
  assert.ok(h.includes('logic.js?v=110'));});

/* v0.10.2: 기기별 UI (패드 한 화면 / 아이폰 세로·가로) */
ok('v0.10.2 UI: 패드 높이 조건·폰 규칙·버전',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  // 패드 한 화면 규칙은 높이 700px 이상일 때만 (폰 가로 393~430px 제외)
  const pad=h.split('@media (min-width:1024px) and (min-height:700px) and (orientation:landscape)').length-1;
  assert.ok(pad>=3,'패드 미디어쿼리 높이 조건 '+pad);
  assert.ok(!h.includes('@media (min-width:1024px) and (orientation:landscape)'));
  // 폰 규칙: 세로(max-width) + 가로(max-height), 한 화면 강제 해제·스크롤 허용
  assert.ok(h.includes('@media (max-width:767px), (orientation:landscape) and (max-height:500px)'));
  assert.ok(h.includes('body{height:auto;overflow:visible}'));
  // 달력 셀 최소 높이 확보(세로 68px/가로 76px), 그리드 행 강제 해제
  assert.ok(h.includes('.month-cell{min-height:68px'));
  assert.ok(h.includes('.month-cell{min-height:76px}'));
  assert.ok(h.includes('.month-grid{flex:none;grid-template-rows:none'));
  // 체크/메시지/오늘 폰 배치
  assert.ok(h.includes('.check-grid{grid-template-columns:minmax(0,1fr)}'));
  assert.ok(h.includes('.check-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}'));
  assert.ok(h.includes('nav#tabs{position:fixed;padding:2px calc(52px'));
  assert.ok(h.includes('logic.js?v=110'));});

/* v0.10.2: 실기기 피드백 6건 */
ok('v0.10.2 월 달력 주 수: 현재 달만',()=>{
  assert.deepStrictEqual(L.monthWeeks(2026,11),{weeks:5,cells:35,firstDow:2,daysInMonth:31}); // 2026-12
  assert.strictEqual(L.monthWeeks(2026,1).weeks,4); // 2026-02 일요일 시작 28일
  assert.strictEqual(L.monthWeeks(2026,7).weeks,6); // 2026-08 토요일 시작 31일
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(!h.includes('for(var i=0;i<42;i++)'));});
ok('v0.10.2 주 보기 가로 행·부모 컨트롤 설정 팝업',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('class="week-events"')&&h.includes('.week-day{border:2px'));
  assert.ok(!h.includes('.week-grid{grid-template-columns:repeat(7'));
  const settings=h.slice(h.indexOf('function settingsHtml()'),h.indexOf('function bindSettings()'));
  assert.ok(settings.includes('parentPanelHtml()')); // 부모 컨트롤이 설정 팝업 안
  const today=h.slice(h.indexOf('function vToday()'),h.indexOf('function shopIcon()'));
  assert.ok(!today.includes('parentPanelHtml()')); // 오늘 탭 기본 화면에 없음
  assert.ok(h.includes("ans.classList.remove('show')")); // 묻기 토글 접기
  assert.ok(h.includes('body{height:auto;overflow-y:auto}'));}); // 열면 페이지 스크롤
ok('v0.10.2 체크 상태 순환·스케줄 자동·방학 판정',()=>{
  const st=L.defaultState();
  assert.strictEqual(L.cycleCheckRecord(st,'kid1','2026-12-20','a'),'done');
  assert.strictEqual(L.cycleCheckRecord(st,'kid1','2026-12-20','a'),'none');
  assert.strictEqual(L.cycleCheckRecord(st,'kid1','2026-12-20','a'),'etc');
  assert.strictEqual(L.cycleCheckRecord(st,'kid1','2026-12-20','a'),'');
  st.events=[{id:'e1',memberIds:['kid1'],date:'2026-12-21',time:'18:30',title:'배드민턴',supply:'라켓',repeat:'none',exceptions:[]}];
  const items=L.checkItemsForDate(st,'kid1','2026-12-21').filter(i=>i.auto); // v0.10.8 기본 항목 제외
  assert.strictEqual(items.length,1);
  assert.ok(items[0].title.includes('배드민턴')&&items[0].title.includes('라켓')&&items[0].slot==='저녁');
  assert.strictEqual(L.isVacationDay({kid1:{start:'2027-01-11',end:'2027-02-28'}},'kid1','2026-12-20'),false);
  assert.strictEqual(L.isVacationDay({kid1:{start:'2027-01-11',end:'2027-02-28'}},'kid1','2027-01-15'),true);
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('학기모드')&&h.includes('방학모드')&&h.includes('data-kid-check-add'));
  assert.ok(h.includes('details class="fold parent-tools"'));}); // 부모 도구 접힘
ok('v0.10.2 저장 방어: 재시도·오류 구분·사진 축소',()=>{
  assert.strictEqual(L.PHOTO_MAX_CHARS,7000);
  assert.ok(L.isPhotoDataUrl('data:image/jpeg;base64,'+'A'.repeat(11000))); // 옛 사진 불러오기 허용
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('netErrText')&&h.includes('네트워크 연결이 잠깐 끊겼어요'));
  assert.ok(h.includes('shrinkOversizePhotos')&&h.includes('saveBusy'));
  assert.ok(h.includes("apiPost({action:'save',familyCode:familyCode,baseVersion:version,state:state},2)"));});

/* v0.10.3: 부모 컨트롤 중복 정리 / 폼 겹침 / 키패드 / 타이머 */
ok('v0.10.3 부모 컨트롤: PIN 변경+현황만, 기능은 각 탭에',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  const panel=h.slice(h.indexOf('function parentPanelHtml()'),h.indexOf('function closeSettings()'));
  assert.ok(panel.includes('id="panelPin"')&&panel.includes('questSummaryHtml()'));
  ['panelEvent','panelSupply','panelQuest','panelMsg','panelPhoto','quickBtn','한 줄 빠른 등록']
    .forEach(id=>assert.ok(!panel.includes(id),id));
  assert.ok(!h.includes('function openSupplyForm')&&!h.includes('function openQuestForm'));
  // 일정 등록은 일정 탭(버튼+날짜 눌러 등록), 준비물 등록은 오늘 탭 묻기 안
  assert.ok(h.includes('id="calAddBtn"')&&h.includes('id="dateAddBtn"'));
  assert.ok(h.includes('data-supply-add')&&h.includes('내일 준비물 등록'));
  assert.ok(h.includes("date:todayStr(1),title:t")); // 내일 날짜로 저장
  // 할일 추가는 체크 탭, 메시지 답장은 메시지 탭, 사진은 카드 아이콘(v0.10.5)
  assert.ok(h.includes('data-check-add')&&h.includes('data-kid-check-add'));
  assert.ok(h.includes('data-reply'));
  const settings=h.slice(h.indexOf('function settingsHtml()'),h.indexOf('function bindSettings()'));
  assert.ok(!settings.includes('아이 프로필 사진')&&!settings.includes('data-photo-input'));});
ok('v0.10.3 일정 폼 날짜 칸 겹침 방지',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('.form-grid{grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(h.includes('.form-grid label{min-width:0'));
  assert.ok(h.includes('.form-grid input,.form-grid select{min-width:0;max-width:100%'));
  assert.ok(h.includes('input[type="date"]')&&h.includes('-webkit-appearance:none'));});
ok('v0.10.3 가족 코드·PIN 키패드 소리+눌림',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes("$('familyCode').addEventListener('input'"));
  assert.ok(h.includes("classList.add('typing')"));
  assert.ok(h.includes("b.classList.add('pressed')"));
  assert.ok(h.includes('.pin-pad button.pressed'));
  assert.ok(h.includes("if(k==='확인'){sndClick();submitPin();return}"));});
ok('v0.10.3 타이머 프리셋·알림 지점·카운트다운 볼륨',()=>{
  assert.deepStrictEqual(L.TIMER_PRESETS.map(p=>[p.label,p.seconds]),
    [['제로',0],['공부',1800],['숙제',1200],['정리',600],['독서',1200],['TV',1800],['게임',1800],['양치',210]]);
  assert.strictEqual(L.formatTimer(210),'03:30');
  assert.strictEqual(L.formatTimer(1800),'30:00');
  assert.strictEqual(L.formatTimerLabel(210),'3분 30초');
  assert.deepStrictEqual(L.timerAlertsDue(1800,601,600),[600]);
  assert.deepStrictEqual(L.timerAlertsDue(1800,301,300),[300]);
  assert.deepStrictEqual(L.timerAlertsDue(1800,61,60),[60]);
  assert.deepStrictEqual(L.timerAlertsDue(600,600,599),[]); // 정리 10분은 시작 알림 없음
  assert.ok(L.timerTickVolume(1)>L.timerTickVolume(5));
  assert.ok(L.timerTickVolume(5)>L.timerTickVolume(10));
  assert.strictEqual(L.timerTickVolume(11),0);
  assert.strictEqual(L.clampTimerSeconds(10),30);
  assert.strictEqual(L.clampTimerSeconds(99999),180*60);});
ok('v0.10.4 아이별 타이머 3개 동시·독립·사이렌 3분 자동 멈춤',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('id="timerBtn"')&&h.includes('⏱️ 타이머'));
  assert.ok(h.includes("var timerKids=['kid1','kid2','haeun']"));
  assert.ok(h.includes('function timerCardHtml(id)')&&h.includes('timer-grid'));
  assert.ok(h.includes('data-timer-preset')&&h.includes('data-timer-adjust'));
  assert.ok(h.includes("'timerStart-'+id")&&h.includes("'timerReset-'+id"));
  assert.ok(h.includes('⏸ 일시정지')&&h.includes('🔕 사이렌 끄기'));
  assert.ok(h.includes('function startTimerSiren(id)')&&h.includes('function clearTimerSiren(t)'));
  assert.ok(h.includes('TIMER_SIREN_AUTO_STOP_MS=3*60*1000'));
  assert.ok(h.includes('setTimeout(function(){clearTimerSiren(t)},TIMER_SIREN_AUTO_STOP_MS)'));
  assert.ok(h.includes('timer-done-banner')&&h.includes('시간 끝!'));
  assert.ok(h.includes("navigator.wakeLock.request('screen')"));
  assert.ok(h.includes('L.timerAlertsDue(')&&h.includes('L.timerTickVolume(whole)'));
  assert.ok(h.includes('if(!timerUI.open)openTimer()')); // 닫아둬도 끝나면 다시 열림
  assert.ok(h.includes('grid-template-columns:repeat(3,minmax(0,1fr))')); // 패드 가로 3개 나란히
  assert.ok(h.includes('.timer-grid{grid-template-columns:minmax(0,1fr)}')); // 폰 세로 나열
  assert.ok(h.includes('· v0.10.10'));});

ok('v0.10.5 프로필 아이콘 변경·설정 영역 삭제·PIN 요구',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('data-photo-change')&&h.includes('function openPhotoModal(kidId)'));
  assert.ok(h.includes('pendingPhotoKid')&&h.includes('openParentModal()'));
  assert.ok(h.includes('data-photo-clear')&&h.includes('기본 캐릭터로'));
  const settings=h.slice(h.indexOf('function settingsHtml()'),h.indexOf('function bindSettings()'));
  assert.ok(!settings.includes('photo-row')&&!settings.includes('data-photo'));});
ok('v0.10.5 타이머 전체 제어·하단 정보',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('id="timerAllStart"')&&h.includes('전체 시작'));
  assert.ok(h.includes('id="timerAllPause"')&&h.includes('전체 일시정지'));
  assert.ok(h.includes('id="timerAllReset"')&&h.includes('전체 리셋'));
  assert.ok(h.includes('function timerAllStart()')&&h.includes('function timerAllPause()')&&h.includes('function timerAllReset()'));
  assert.ok(h.includes('timer-info-bar')&&h.includes('오늘 일정'));
  assert.ok(h.includes('timer-card-info')&&h.includes('오늘 체크')&&h.includes('다음 일정'));});
ok('v0.10.5 타이머 항목 시간 설정·추가·서버 저장',()=>{
  const st=L.migrateState({members:L.defaultState().members}); // 옛 state
  assert.deepStrictEqual(st.timerPresets.map(p=>p.label),['제로','공부','숙제','정리','독서','TV','게임','양치']);
  const up=L.updateTimerPreset(st,'study',{seconds:25*60,label:'공부'});
  assert.strictEqual(up.seconds,1500);
  const added=L.addTimerPreset(st,{label:'피아노',icon:'🎹',seconds:15*60},'piano');
  assert.strictEqual(added.id,'piano');assert.strictEqual(st.timerPresets.length,9);
  assert.strictEqual(L.removeTimerPreset(st,'piano'),true);
  assert.strictEqual(L.sanitizeTimerPresets([{id:'x',label:'',seconds:60}]).length,8); // 빈 항목은 기본값(제로 포함)
  assert.strictEqual(L.sanitizeTimerPresets([{id:'a',label:'양치',seconds:5}])[1].seconds,30); // 최소 30초(제로 다음)
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('id="timerEditBtn"')&&h.includes('항목 설정'));
  assert.ok(h.includes('data-tpe-save')&&h.includes('data-tpe-del')&&h.includes('id="tpeAdd"'));
  assert.ok(h.includes('L.updateTimerPreset(state')&&h.includes('L.addTimerPreset(state'));
  assert.ok(h.includes('timerPresets().map'));}); // 아이 화면은 저장된 항목 표시

ok('v0.10.6 타이머 음성 안내·화재경보기 소리',()=>{
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('function speakTimerAlert(id,at)'));
  assert.ok(h.includes('speechSynthesis')&&h.includes("u.lang='ko-KR'"));
  assert.ok(h.includes("member(id).name+', '+L.formatTimerLabel(at)+' 남았어요.'"));
  assert.ok(h.includes('speakTimerAlert(id,at);')); // 10·5·1분 전 알림이 음성으로
  assert.ok(h.includes('u.onerror=function(){timerAlertChime(at)}')); // 음성 불가 시 차임 대체
  assert.ok(h.includes('function primeTimerVoice()')); // iOS 제스처에서 음성 준비
  assert.ok(h.includes('L.timerTickVolume(whole)')); // 마지막 10초 카운트 소리 유지
  assert.ok(h.includes('화재경보기 소리')&&h.includes("osc.type='square'"));
  assert.ok(h.includes("lfo.type='square'")&&h.includes('lfo.frequency.value=1.25'));
  assert.ok(h.includes('TIMER_SIREN_AUTO_STOP_MS=3*60*1000')); // 3분 자동 멈춤 유지
  assert.ok(h.includes('🔕 사이렌 끄기'));}); // 끄기 버튼 유지

ok('v0.10.7 타이머 제로·리셋 초기화 0:00',()=>{
  assert.strictEqual(L.clampTimerSeconds(0),0);
  assert.strictEqual(L.formatTimer(0),'00:00');
  assert.strictEqual(L.formatTimerLabel(0),'0분');
  const st=L.migrateState({members:L.defaultState().members,timerPresets:[{id:'study',label:'공부',seconds:1800}]});
  assert.deepStrictEqual(st.timerPresets[0],{id:'zero',label:'제로',icon:'0️⃣',seconds:0}); // 옛 데이터에도 제로 자동 추가
  assert.strictEqual(L.removeTimerPreset(st,'zero'),false); // 제로 삭제 불가
  assert.strictEqual(L.updateTimerPreset(st,'zero',{seconds:600,label:'바꿈'}).seconds,0); // 제로 고정
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes("t.presetId='zero';t.total=0;t.remaining=0")); // 리셋·사이렌 끄기 후 0:00
  assert.ok(h.includes('제로예요. 시간을 먼저 골라줘')); // 0:00에서 시작 방지
  assert.ok(h.includes('초기화 기준이라 고정이에요')); // 항목 설정에서 제로 보호
  assert.ok(h.includes('· v0.10.10')&&h.includes('logic.js?v=110'));});



ok('v0.10.8 기본 체크 항목·30분·순서·없음/완료·내일 넣기빼기',()=>{
  const st=L.migrateState({members:L.defaultState().members});
  assert.deepStrictEqual(L.checkItemsForDate(st,'kid1','2026-12-21').map(i=>i.title),
    ['학교숙제','각 학원 숙제','독서','영어과외 숙제','수학과외 숙제']);
  assert.deepStrictEqual(L.checkItemsForDate(st,'kid2','2026-12-21').map(i=>i.title),
    ['학교숙제','각 학원 숙제','독서','듀오링고']);
  assert.ok(L.checkItemsForDate(st,'haeun','2026-12-21').every(i=>i.minutes===30));
  const n=st.checkItems.length; L.migrateState(st); assert.strictEqual(st.checkItems.length,n); // 중복 심기 없음
  L.setCheckStatus(st,'kid1','2026-12-20','def-kid1-school','done');
  L.setCheckStatus(st,'kid1','2026-12-20','def-kid1-academy','none');
  assert.deepStrictEqual(L.missedCheckItems(st,'kid1','2026-12-20').map(i=>i.title),
    ['독서','영어과외 숙제','수학과외 숙제']);
  L.carryCheckItem(st,'kid1','2026-12-20','2026-12-21','def-kid1-read',true);
  assert.strictEqual(L.checkItemsForDate(st,'kid1','2026-12-21').filter(i=>i.title==='독서')[0].missedYesterday,true);
  L.carryCheckItem(st,'kid1','2026-12-20','2026-12-21','def-kid1-read',false);
  assert.strictEqual(L.checkItemsForDate(st,'kid1','2026-12-21').filter(i=>i.title==='독서')[0].missedYesterday,false);
  assert.strictEqual(L.moveCheckItem(st,'kid1','def-kid1-read',-1),true);
  assert.strictEqual(L.checkItemsForDate(st,'kid1','2026-12-21')[1].title,'독서');
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('data-check-status')&&h.includes('data-check-move')&&h.includes('data-check-carry'));
  assert.ok(h.includes('data-missed-carry')&&h.includes('어제 안 한 것'));
  assert.ok(h.includes('data-check-timer')&&h.includes('⏱ '));
  assert.ok(h.includes('html,body{height:100dvh;overflow:hidden}')); // 패드 페이지 스크롤 차단·하단바 고정
  assert.ok(h.includes('body[data-tab="schedule"] main{display:flex;flex-direction:column}'));
  assert.ok(h.includes('· v0.10.10')&&h.includes('logic.js?v=110'));});
ok('v0.10.9 인라인 스크립트 문법 오류 없음(하얀 화면 방지)',()=>{
  const html=require('fs').readFileSync(__dirname+'/../index.html','utf8');const m=html.match(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(m); new Function(m[1]);});
ok('v0.10.10 단축어 답장 기록 appendReply',()=>{
  const b=mockBackend();const s=L.defaultState();
  s.requests.push({id:'r1',memberId:'kid1',to:'dad',text:'집에 잘 있어요',status:'대기',read:false,reply:''});
  b.post({action:'init',familyCode:'test1234',state:s});
  assert.strictEqual(b.post({action:'appendReply',familyCode:'wrong',to:'dad',text:'x'}).error,'bad_family_code');
  assert.strictEqual(b.post({action:'appendReply',familyCode:'test1234',to:'dad',text:'  '}).error,'empty_text');
  const r=b.post({action:'appendReply',familyCode:'test1234',to:'dad',text:'응, 곧 갈게'});
  assert.strictEqual(r.ok,true);
  let l=b.post({action:'load',familyCode:'test1234'});
  assert.strictEqual(l.state.requests[0].reply,'응, 곧 갈게');
  assert.strictEqual(l.state.requests[0].via,'shortcut');
  assert.strictEqual(l.state.requests[0].read,true);
  b.post({action:'appendReply',familyCode:'test1234',to:'mom',text:'엄마 답장'});
  l=b.post({action:'load',familyCode:'test1234'});
  const last=l.state.requests[l.state.requests.length-1];
  assert.strictEqual(last.to,'mom');assert.strictEqual(last.reply,'엄마 답장');
  const h=fs.readFileSync(__dirname+'/../index.html','utf8');
  assert.ok(h.includes('· v0.10.10')&&h.includes("r.via==='shortcut'"));
});
console.log('\nv0.10.10 포함 총 '+pass+'개 테스트 통과');
