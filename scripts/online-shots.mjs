// 온라인 화면 점검: 로컬 서버(npx wrangler dev --port 8799)에 두 브라우저로 접속해
// 회원가입 → 접속자 → 거래소에 올리기/사기 → 우편함 받기를 실제로 클릭해 본다.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8799';
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errs = [];
const open = async (who) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  // 샌드박스에선 구글 폰트가 막혀 페이지 로딩이 멈추므로 바로 실패 처리
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(`${who}: ${e.message}`));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/fonts|ERR_TUNNEL|net::|401/.test(m.text()))
      errs.push(`${who}: ${m.text()}`);
  });
  await p.goto(BASE + '/?qa=1', { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
  await p.waitForTimeout(1500);
  await p.click('#btn-new');
  await p.waitForSelector('#online-btn:not([hidden])', { timeout: 20000 });
  return p;
};
const tag = Date.now().toString(36).slice(-4);
const signup = async (p, name) => {
  await p.click('#online-btn');
  await p.click('[data-switch]');
  await p.fill('input[name=name]', name);
  await p.fill('input[name=password]', 'pw1234');
  await p.fill('input[name=password2]', 'pw1234');
  await p.click('form.auth [type=submit]');
  await p.waitForFunction(
    () => document.getElementById('online-btn').textContent.includes('접속'),
    null,
    { timeout: 15000 },
  );
  await p.waitForTimeout(300);
};
let n = 0;
const ok = (s) => console.log('✓', s, ++n);

const A = await open('A');
const Bp = await open('B');
const nameA = `농부${tag}`;
const nameB = `윤성${tag}`;
await signup(A, nameA);
ok('A 회원가입');
await signup(Bp, nameB);
ok('B 회원가입');
await A.evaluate(() => {
  const s = window.__farm.state;
  s.inv.egg = 20;
  s.coins = 500;
});
await Bp.evaluate(() => (window.__farm.state.coins = 1000));
await A.waitForFunction(
  () => document.getElementById('online-btn').textContent.includes('2명'),
  null,
  { timeout: 15000 },
);
ok('접속자 2명 표시');
await A.click('#online-btn');
await A.waitForSelector('.prow');
await A.screenshot({ path: 'qa-output/o1-players.png' });
// 거래소에 달걀 5개 올리기
await A.click('[data-otab=market]');
await A.waitForSelector('.sellform');
await A.selectOption('.sellform select', 'egg');
await A.fill('.sellform input[name=qty]', '5');
await A.fill('.sellform input[name=price]', '120');
await A.click('.sellform button');
await A.waitForFunction(() => window.__farm.state.inv.egg === 15, null, { timeout: 10000 });
ok('A가 달걀 5개를 올림 (창고에서 빠짐)');
await A.waitForSelector('[data-cancel]');
await A.screenshot({ path: 'qa-output/o2-market.png' });
// B가 산다
await Bp.click('#online-btn');
await Bp.click('[data-otab=market]');
await Bp.waitForSelector('[data-buy]');
await Bp.click('[data-buy]');
await Bp.waitForFunction(
  () => window.__farm.state.inv.egg === 5 && window.__farm.state.coins === 880,
  null,
  {
    timeout: 10000,
  },
);
ok('B가 샀어요 (달걀 +5, 코인 -120)');
// A 우편함
await A.waitForFunction(() => document.querySelector('#online-btn em')?.textContent === '1', null, {
  timeout: 10000,
});
await A.click('[data-otab=mail]');
await A.waitForSelector('[data-claim]');
await A.screenshot({ path: 'qa-output/o3-mail.png' });
await A.click('[data-claim]');
await A.waitForFunction(() => window.__farm.state.coins === 620, null, { timeout: 10000 });
ok('A가 우편함에서 판매 대금 120코인 받음');
// 선물
await Bp.click('[data-otab=players]');
await Bp.waitForSelector(`[data-gift]`);
await Bp.click('[data-gift]');
await Bp.selectOption('.sellform select', 'egg');
await Bp.fill('.sellform input[name=qty]', '2');
await Bp.click('[data-send]');
await Bp.waitForFunction(() => window.__farm.state.inv.egg === 3, null, { timeout: 10000 });
ok('B가 A에게 달걀 2개 선물');
// 다시 로그인하면 서버 농장 고르기
await A.evaluate(() => (window.__farm.state.level = 9));
await A.click('[data-otab=account]');
await A.click('[data-upload]');
await A.waitForTimeout(500);
assert.deepEqual(errs, []);
ok('콘솔 오류 없음');
console.log(`\n${n}/${n} 통과`);
await b.close();
