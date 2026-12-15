import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(resolve(here, '..', 'gagebu.html'), 'utf8');
const kakaoFixtures = JSON.parse(readFileSync(resolve(here, 'fixtures', 'gagebu-kakao-ocr-qa.json'), 'utf8'));
const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
const failures = [];
const check = (name, fn) => {
  try { fn(); console.log(`✓ ${name}`); }
  catch (error) { failures.push(`${name}: ${error.message}`); console.error(`✗ ${name}`); }
};
const has = (needle) => assert.ok(html.includes(needle), `missing ${JSON.stringify(needle)}`);
const declarations = text => Object.fromEntries(text.split(';').map(part => part.split(/:(.*)/s).slice(0, 2).map(value => value.trim())).filter(([property, value]) => property && value));
const palettes = () => {
  const roots = [...css.matchAll(/:root\s*\{([^{}]*)\}/g)].map(match => declarations(match[1]));
  return [roots[0], Object.assign({}, roots[0], roots[1])];
};
const computedStyle = selector => {
  const result = {};
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1].split(',').map(value => value.trim()).includes(selector)) Object.assign(result, declarations(match[2]));
  }
  return result;
};
const resolveColor = (value, variables) => {
  const variable = value?.match(/^var\((--[\w-]+)\)$/)?.[1];
  return variable ? resolveColor(variables[variable], variables) : value;
};
const contrast = (foreground, background) => {
  const luminance = color => {
    let hex = color.slice(1);
    if (hex.length === 3) hex = [...hex].map(char => char + char).join('');
    const channels = hex.match(/../g).map(value => parseInt(value, 16) / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  };
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + .05) / (darker + .05);
};

check('approved semantic color tokens exist', () => {
  has('--green:#16794b'); has('--red:#c64138'); has('--blue:#245ac1'); has('--nav:#1f2923');
});
check('redesigned surfaces retain a usable dark color scheme', () => {
  assert.match(html, /@media\(prefers-color-scheme:dark\)\{:root\{[\s\S]*?--dock:/);
  has('background:var(--dock)'); has('background:var(--segment)'); has('border-bottom:1px solid var(--line)');
});
check('mobile top bar has previous/next month controls and a year-month label', () => {
  has('class="month-nav"'); has('onclick="moveMonth(-1)"'); has('onclick="moveMonth(1)"'); has('id="monthLabel"');
});
check('available balance hero and consistent won formatter are present', () => {
  has('이번 달 사용 가능액'); has('class="balance-hero'); has("toLocaleString('ko-KR')+'원'");
});
check('four-item bottom navigation exposes summary history fixed and year', () => {
  has('class="bottom-nav"');
  for (const label of ['요약', '내역', '고정', '연간']) has(`>${label}</button>`);
});
check('income category and person controls remain accessible', () => {
  has("setV('income')"); has("setV('cat')"); has("setPerson('권능')"); has('id="catFilter"');
});
check('interactive controls meet the 44px touch-target rule without resizing choice inputs', () => {
  assert.match(html, /button,input:not\(\[type=checkbox\]\):not\(\[type=radio\]\),select,textarea\{[^}]*min-height:44px/);
  assert.doesNotMatch(html, /button,input,select,textarea\{[^}]*min-height:44px/);
});
check('summary uses a simplified calculation stack', () => {
  has('class="summary-calc"'); has('현재 사용 가능액'); has('고정지출 구성');
});
check('summary keeps total-asset and family-note editors accessible', () => {
  assert.match(html, /<button[^>]*onclick="editAsset\(\)"[^>]*>총자산 수정/);
  assert.match(html, /<button[^>]*onclick="editFamilyNote\(\)"[^>]*>가족 메모 수정/);
});
check('category summaries expand to show individual expenses on tap', () => {
  has('catOpen:null');
  has('function toggleCategoryDetails(cat)');
  has('class="cat-summary-button"');
  has('aria-expanded="${open}"');
  assert.match(html, /const open=S\.catOpen===cat/);
  assert.match(html, /open\?`<div class="cat-detail-list">[\s\S]*?catItems\.map\(e=>`[\s\S]*?cat-detail-name[\s\S]*?e\.name[\s\S]*?cat-detail-meta[\s\S]*?e\.date[\s\S]*?e\.who[\s\S]*?cat-detail-amount[\s\S]*?e\.amt/);
});
check('fixed expenses are view-first with explicit edit mode and save bar', () => {
  has('fixedEdit:false'); has('function toggleFixedEdit()'); has('고정지출 관리'); has('class="fixed-save-dock"');
});
check('fixed editing is an isolated draft until save', () => {
  has('fixedDraft:null');
  has('function createFixedDraft('); has('function setFixedDraftField('); has('function fixedDraftPayload(');
  assert.match(html, /function beginFixedEdit\(\)[\s\S]*?getFixedForMonth\(S\.month\)[\s\S]*?getSavForMonth\(S\.month\)/);
  assert.match(html, /oninput="setFixedDraftField\(S\.fixedDraft,'fixed'/);
  assert.match(html, /oninput="setFixedDraftField\(S\.fixedDraft,'savings'/);
  assert.match(html, /function addFixed\(tag\)[\s\S]*?S\.fixedDraft[\s\S]*?render\(\)/);
  assert.match(html, /function delFixed\(id\)[\s\S]*?S\.fixedDraft[\s\S]*?render\(\)/);
  assert.match(html, /function addSaving\(\)[\s\S]*?S\.fixedDraft[\s\S]*?render\(\)/);
  assert.match(html, /function delSaving\(id\)[\s\S]*?S\.fixedDraft[\s\S]*?render\(\)/);
  assert.match(html, /function cancelFixedEdit\(\)\{S\.fixedEdit=false;S\.fixedDraft=null;render\(\);\}/);
  has('const fixedDraftTotal=fi.reduce');
  assert.match(html, /function goMonth\(m\)[^\n]*S\.fixedDraft=null/);
});
check('fixed draft helpers clone rows and produce names plus monthly maps', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function saveFixed'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const result=vm.runInContext(`(()=>{const sourceF=[{id:'f1',name:'Rent',amt:100,tag:'공통'}],sourceS=[{id:'s1',name:'Save',amt:50}];const draft=createFixedDraft(sourceF,sourceS);setFixedDraftField(draft,'fixed','f1','name','Rent 2');setFixedDraftField(draft,'fixed','f1','amt','125');appendFixedDraftItem(draft,'savings',{id:'s2',name:'Invest',amt:75});removeFixedDraftItem(draft,'savings','s1');const payload=fixedDraftPayload(draft,sourceF,sourceS);return {sourceF,sourceS,draft,payload};})()`,context);
  assert.equal(result.sourceF[0].name,'Rent');
  assert.equal(result.sourceS.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(result.payload)),{fixed:[{id:'f1',name:'Rent 2',amt:100,tag:'공통'}],savings:[{id:'s2',name:'Invest',amt:75}],fixedMap:{f1:125},savingsMap:{s2:75}});
});
check('empty expense state has an explicit primary CTA', () => {
  has('아직 등록된 지출이 없어요'); has('첫 지출 추가하기'); has('onclick="openForm(null)"');
});
check('green CTA foreground meets WCAG AA contrast in light and dark palettes', () => {
  const addSavingStyle = declarations(html.match(/<button onclick="addSaving\(\)" style="([^"]+)"/)?.[1] ?? '');
  for (const [name, style] of [['.empty-cta', computedStyle('.empty-cta')], ['add-saving button', addSavingStyle]]) {
    for (const [index, variables] of palettes().entries()) {
      const ratio = contrast(resolveColor(style.color, variables), resolveColor(style.background, variables));
      assert.ok(ratio >= 4.5, `${name} ${index ? 'dark' : 'light'} contrast is ${ratio.toFixed(2)}:1`);
    }
    assert.equal(style.color, 'var(--on-green)', `${name} must use --on-green`);
  }
});
check('sharing-code copy matches validation rules', () => {
  has('영문·숫자·_·- 조합으로 3~20자');
  assert.ok(!html.includes('아무 단어나 괜찮아요!'), 'misleading unrestricted-code copy remains');
});
check('Google Vision text with missing signs and won units still imports every Money transaction', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const visionText=`6:19
Busan
<
머니 2
egood
NELTE || 39
16,284원
전체
충전
사용
9월
GS25수영광안점
2026.9.7. 오후 12:53:28
머니+포인트 결제
ET
-8,706원
결제
코페이_키오스크_1
2026.9.7. 오후 12:09:32
머니+포인트 결제
-58,984
결제
메가엠지씨커피 강남중앙점
3,287원
2026.9.6. 오전 9:16:03
결제
머니+포인트 결제
코리아세븐강남중앙점
-2,673원
2026.9.6. 오전 9:15:11
결제
머니+포인트 결제
의신상회
2026.9.5. 오후 1:18:30
머니+포인트 결제
5,493원
결제
씨유 광장시장점
2026.9.5. 오후 12:26:12
머니+포인트 결제
1,501원
결제`;
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(visionText)},8)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-09-07',name:'GS25수영광안점',amt:8706},
    {date:'2026-09-07',name:'코페이_키오스크_1',amt:58984},
    {date:'2026-09-06',name:'메가엠지씨커피 강남중앙점',amt:3287},
    {date:'2026-09-06',name:'코리아세븐강남중앙점',amt:2673},
    {date:'2026-09-05',name:'의신상회',amt:5493},
    {date:'2026-09-05',name:'씨유 광장시장점',amt:1501}
  ]);
});

check('Money parser does not turn an explicit positive credit into an expense', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const parsed=vm.runInContext(`parseTransactions('머니+포인트 결제\\n환불 상점\\n2026.9.8. 오후 1:00:00\\n+10,000원\\n결제',8)`,context);
  assert.equal(parsed.items.length,0);
});

check('Money parser keeps a merchant and amount that OCR places on one line', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const parsed=vm.runInContext(`parseTransactions('머니+포인트 결제\\n테스트상점 -12,300원\\n2026.9.8. 오후 1:00:00\\n결제',8)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-09-08',name:'테스트상점',amt:12300}
  ]);
});

check('Money parser keeps cancellation markers inside their own transaction block', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text='머니+포인트 결제\n정상상점\n2026.9.8. 오후 1:00:00\n-1,000원\n다음상점\n2026.9.9. 오후 1:00:00\n결제 취소\n-2,000원';
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},8)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-09-08',name:'정상상점',amt:1000}
  ]);
});

check('Money parser rejects non-finite or unsafe OCR amounts', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const huge='9'.repeat(400);
  const text=`머니+포인트 결제\n오인식상점\n2026.9.8. 오후 1:00:00\n${huge}원\n결제`;
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},8)`,context);
  assert.equal(parsed.items.length,0);
});

check('Money parser does not borrow a neighboring transaction amount when two merchant lines precede their own dates', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  // 실사용 캡처: OCR이 "상호명1→상호명2→날짜2→금액2→라벨→금액1" 순서로 줄을 섞어 반환한다.
  // 날짜2(2026.10.23)의 앵커에서 거꾸로 올라가다 금액 없는 "상호명2"를 만나면 멈춰야 하며,
  // "상호명1"은 건드리지 않고 그 뒤(정방향)에서 자신의 금액(189,992원)을 찾아야 한다.
  const text=[
    '가마솥팥칼국수',
    '-27,051원',
    '2026.10.24. 오후 12:08:38',
    '머니+포인트 결제',
    '리오라여성의원',
    '2026.10.23. 오전 11:15:50',
    '주식회사 영하푸드',
    '2026.10.21. 오후 6:22:19',
    '189,992원',
    '머니+포인트 결제',
    '1,790원',
    '머니+포인트 결제',
  ].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-10-24',name:'가마솥팥칼국수',amt:27051},
    {date:'2026-10-23',name:'리오라여성의원',amt:189992},
    {date:'2026-10-21',name:'주식회사 영하푸드',amt:1790},
  ]);
});

check('Money parser amount-borrowing is bounded to the immediately-following segment and cannot steal a distant transaction amount', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  // "상호명B"는 자기 구간에도, 바로 다음 구간에도 금액이 없다(진짜로 금액 인식이 실패한 경우).
  // 그 뒤에 전혀 무관한 "상호명C"의 금액(99,000원)이 있어도, 그건 두 구간 너머이므로
  // 빌려오면 안 되고 "상호명B" 거래는 그냥 skip해야 한다. "상호명C"는 자기 금액을 그대로 받는다.
  const text=[
    '상호명A',
    '-1,000원',
    '2026.10.24. 오후 12:00:00',
    '머니+포인트 결제',
    '상호명B',
    '2026.10.23. 오전 11:00:00',
    '머니+포인트 결제',
    '상호명C',
    '2026.10.22. 오전 10:00:00',
    '-99,000원',
    '머니+포인트 결제',
  ].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-10-24',name:'상호명A',amt:1000},
    {date:'2026-10-22',name:'상호명C',amt:99000},
  ]);
});

check('Money parser suppresses a FIFO-borrowed amount whose own cancellation marker sits past the owning transactions segment boundary', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  // "상호명1"은 자기 구간에 금액이 없어 대기열에 들어간다. "상호명2" 구간에서 금액이 발견되면
  // 대기 중인 "상호명1"이 그 금액을 받는다. 그런데 그 금액 바로 뒤에 "결제 취소"가 붙어 있다면,
  // 그 취소 표시는 "상호명2"의 구간(a.next) 밖에 있더라도 실제 금액을 받은 "상호명1"의
  // 거래로 반드시 반영되어야 한다 — 즉 "상호명1"은 등록되면 안 된다.
  const text=[
    '상호명1',
    '2026.10.24. 오후 12:00:00',
    '머니+포인트 결제',
    '상호명2',
    '2026.10.23. 오전 11:00:00',
    '머니+포인트 결제',
    '-5,000원',
    '결제 취소',
  ].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[]);
});

check('Kakao calendar OCR pairs forward merchant names and classifies incoming transfers', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  for(const fixture of kakaoFixtures.slice(0,2)){
    const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(fixture.raw)},7)`,context);
    const actual=JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt,kind,selected})=>({date,name,amt,kind,selected}))));
    assert.deepEqual(actual,fixture.expected,fixture.id);
  }
});

check('Kakao detail OCR uses each day total to select real outflows and suppress excluded transfers', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  for(const fixture of kakaoFixtures.slice(2,5)){
    const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(fixture.raw)},7)`,context);
    const actual=JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt,kind,selected})=>({date,name,amt,kind,selected}))));
    assert.deepEqual(actual,fixture.expected,fixture.id);
  }
});

check('Kakao detail OCR accepts a plain Pay Money header and a Today transaction block', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text=`4:07 $
←
(TALK
LTE
Till 40
내역
카드만들기
<
•
9월 페이머니
출금 4,000원 입금 106,025원
출금 (송금, 결제 등)
오늘 2,600원
이번 달 예산 설정하고
확인하기
실시간 지출 그래프 확인해요
무학로 슈퍼
pay
-600원
삼립부산푸드유통
pay
2,000원
9일 수요일 -1,400원
pay
(주)휴디앤씨
-1,400원
8월 내역 더보기`;
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},8)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt,kind,selected})=>({date,name,amt,kind,selected})))),[
    {date:'2026-09-10',name:'무학로 슈퍼',amt:600,kind:'expense',selected:true},
    {date:'2026-09-10',name:'삼립부산푸드유통',amt:2000,kind:'expense',selected:true},
    {date:'2026-09-09',name:'(주)휴디앤씨',amt:1400,kind:'expense',selected:true}
  ]);
});

check('Kakao detail detection preserves the separator-only Pay Money marker', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text='· 페이머니\n9일 수요일 -1,400원\n(주)휴디앤씨\npay\n-1,400원';
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},8)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-09-09',name:'(주)휴디앤씨',amt:1400}
  ]);
});

check('generic Pay Money prose does not hijack normal day-based imports', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text='9월 페이머니 적립 안내\n9일 수요일\n-1,400원\n일반상점';
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},8)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-09-09',name:'일반상점',amt:1400}
  ]);
});

check('card app detection takes precedence over the Kakao-style calendar shell', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text='전체 카드\n입출금\n8월\n26일 수요일\n-5,100원\n가맹점 | 부산 동백전 체크카드';
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},7)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-08-26',name:'가맹점',amt:5100}
  ]);
});

check('card app detection handles stacked merchant/card-name lines (coupang style)', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text=['전체 카드','입·출금','10월','31일 토요일','쿠팡','coupang','(신) 쿠팡 와우 카드','-5,500원','하늘약국','-8,980원','부산 동백전 체크카드(후불)','대한의원','-60,200원','부산 동백전 체크카드(후불)'].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-10-31',name:'쿠팡',amt:5500},
    {date:'2026-10-31',name:'하늘약국',amt:8980},
    {date:'2026-10-31',name:'대한의원',amt:60200},
  ]);
});

check('card app forward amount fallback does not cross into the next merchant block', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  // 쿠팡 거래는 로고형(금액이 카드명 뒤)이지만 실제로는 금액이 아예 없는 비정상 OCR 손실.
  // 바로 다음 거래(하늘약국)의 상호명·카드명·금액이 2줄 이내에 있어도 쿠팡에 잘못 붙으면 안 된다.
  const text=['31일 토요일','쿠팡','coupang','(신) 쿠팡 와우 카드','하늘약국','-8,980원','부산 동백전 체크카드(후불)'].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-10-31',name:'하늘약국',amt:8980},
  ]);
});

check('card app backward merchant fallback rejects receipt chrome text as a merchant name', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  for(const chrome of ['포인트 적립','쿠폰 사용','즉시할인','스탬프 적립','리워드 지급','N포인트 적립','통신비 할인','제휴 할인']){
    const text=['31일 토요일',chrome,'-5,500원','부산 동백전 체크카드(후불)'].join(String.fromCharCode(10));
    const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
    assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[],`"${chrome}" must not be captured as a merchant name`);
  }
});

check('card app backward merchant fallback does not reject real merchant names containing common chrome-like words', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  for(const merchant of ['우대정육점','혜택약국','제휴병원']){
    const text=['31일 토요일',merchant,'-5,500원','부산 동백전 체크카드(후불)'].join(String.fromCharCode(10));
    const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
    assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
      {date:'2026-10-31',name:merchant,amt:5500},
    ],`"${merchant}" must still be captured as a real merchant name`);
  }
});

check('card app logo-layout (coupang style) skips a receipt chrome banner between card-name and amount', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  for(const chrome of ['쿠폰 사용','즉시할인','스탬프 적립','리워드 지급','통신비 할인','제휴 할인']){
    const text=['31일 토요일','쿠팡','coupang','(신) 쿠팡 와우 카드',chrome,'-5,500원'].join(String.fromCharCode(10));
    const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
    assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
      {date:'2026-10-31',name:'쿠팡',amt:5500},
    ],`chrome banner "${chrome}" must not drop the real coupang transaction`);
  }
});

check('card app logo-layout amount search borrows an already-confirmed day across a scrambled next-day header', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  // 실사용 캡처(가야포차 화면): 27일의 "고성댁" 거래 금액이 OCR 줄바꿈 순서상
  // "다음 날(26일) 헤더" 뒤로 떠내려와 있다. day=27이 이미 확정된 뒤이므로
  // 다음 날 헤더 한 줄만 건너뛰고 금액을 찾아야 한다(날짜는 27일 그대로 유지).
  const text=['10월','27일 화요일','고성댁','부산 동백전 체크카드(후불)','26일 월요일','-31,000원'].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[
    {date:'2026-10-27',name:'고성댁',amt:31000},
  ]);
});

check('card app logo-layout amount search never borrows a day when no day has been confirmed yet', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  // 아직 어떤 날짜 헤더도 거치지 않은 상태(= 접힌 "오늘" 영역처럼 날짜 텍스트 자체가 없음)에서
  // 금액이 다음 날짜 헤더 뒤에 있다면, 날짜를 알 수 없으므로 억지로 추정해 기록하지 않고 skip한다.
  const text=['10월','쿠팡','coupang','(신) 쿠팡 와우 카드','28일 수요일','-8,010원'].join(String.fromCharCode(10));
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},9)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({date,name,amt})=>({date,name,amt})))),[]);
});

check('ambiguous Kakao day-total subsets preserve semantic default selection', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parseTransactions'));
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  const text='8월. 페이머니\n1일 토요일 -10,000원\n송금 카카오페이머니→ 이*능\npay\n-10,000원\n정상상점\npay\n-10,000원';
  const parsed=vm.runInContext(`parseTransactions(${JSON.stringify(text)},7)`,context);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(({name,selected})=>({name,selected})))),[
    {name:'송금 카카오페이머니→ 이*능',selected:false},
    {name:'정상상점',selected:true}
  ]);
});

check('Firebase keys and existing feature entry points are preserved', () => {
  for (const token of [
    'gorr-66f73', "'gagebu_room'", "'fgm'+YY+'_'+m", "'sgm'+YY+'_'+m",
    'function saveExp()', 'function saveInc()', 'function commitImport()',
    'function useFav(id)', 'function applyFilter()', 'function goMonth(m)'
  ]) has(token);
});

check('expense form has a separate optional memo field distinct from the merchant name', () => {
  assert.match(html, /<label>메모 \(선택\)<\/label><input type="text" id="fMemo"[^>]*placeholder="[^"]*"[^>]*value="\$\{esc\(e\.memo\|\|''\)\}"/);
});

check('saveExp reads the memo field and stores it on both new and edited expenses', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function saveExp'));
  assert.match(script, /const memo=\(document\.getElementById\('fMemo'\)\?\.value\|\|''\)\.trim\(\)/);
  assert.match(script, /\{\.\.\.x,date,cat,name,amt,who,memo\}/);
  assert.match(script, /\{id,date,cat,name,amt,who,memo\}/g);
});

check('a present memo renders as its own small column between the name and the amount, not stacked under the name', () => {
  assert.match(html, /<\/div>\s*\$\{e\.memo\?`<div class="exp-memo"[\s\S]*?>\$\{esc\(e\.memo\)\}<\/div>`:''\}\s*<div class="exp-amt/);
  assert.match(html, /cat-detail-meta">\$\{esc\(e\.date\?dayLabel\(e\.date\):'날짜 없음'\)\} · \$\{esc\(e\.who\|\|'사용자 없음'\)\}\$\{e\.memo\?' · '\+esc\(e\.memo\):''\}/);
});

check('the memo column fills the available middle space and truncates long text', () => {
  assert.match(html, /\.exp-memo\{[^}]*flex:1[^}]*overflow:hidden[^}]*text-overflow:ellipsis[^}]*white-space:nowrap/);
});

check('tapping a memo opens the full text separately instead of toggling the row actions', () => {
  assert.match(html, /\$\{e\.memo\?`<div class="exp-memo"\s+onclick="\$\{S\.selMode\?'':`event\.stopPropagation\(\);viewMemo\('\$\{e\.id\}'\)`\}"/);
  has('function viewMemo(id)');
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function viewMemo'));
  let alerted=null;
  const context={localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:{addEventListener(){},scrollY:0,scrollTo(){}},document:{addEventListener(){},querySelector(){return null}},console,Date,Math,JSON,Number,String,Array,Object,Set,Map,RegExp,URLSearchParams,alert:m=>{alerted=m;},crypto:{randomUUID:()=> 'test-id'}};
  vm.createContext(context); vm.runInContext(script,context);
  vm.runInContext(`S={month:0};let exps={0:[{id:'x1',memo:'매우 긴 메모 내용이 여기에 들어갑니다 전체를 보고 싶어요'}]};getExps=m=>exps[m]||[];viewMemo('x1');`,context);
  assert.equal(alerted,'매우 긴 메모 내용이 여기에 들어갑니다 전체를 보고 싶어요');
});

check('copying an expense to today preserves its memo', () => {
  const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function copyExp'));
  assert.match(script, /cat:e\.cat,name:e\.name,amt:Number\(e\.amt\)\|\|0,who:e\.who,memo:e\.memo/);
});

if (failures.length) {
  console.error(`\n${failures.length} assertion group(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nAll gagebu UI assertions passed.');
