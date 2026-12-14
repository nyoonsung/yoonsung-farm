// 첫 번째 계정 로봇 점검 (빈 로컬 서버 필요: npx wrangler dev --port 8799 --persist-to /tmp/새폴더)
// /join 링크로 가입 → 첫 계정은 로봇을 받고, 두 번째 계정은 못 받는다 → 로봇이 일하고 해적을 막는다.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8799';
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errs = [];
const page = async (path) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + path, { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
  return p;
};
let n = 0;
const ok = (s) => console.log('✓', s, ++n);
const tag = Date.now().toString(36).slice(-4);

// 1) /join 링크: 바로 회원가입 창
const A = await page('/join?qa=1');
await A.waitForSelector('form.auth input[name=password2]', { timeout: 30000 });
ok('/join 링크로 들어오면 바로 회원가입 창');
await A.fill('input[name=name]', `주인${tag}`);
await A.fill('input[name=password]', 'pw1234');
await A.fill('input[name=password2]', 'pw1234');
await A.click('form.auth [type=submit]');
await A.waitForSelector('#robot-btn:not([hidden])', { timeout: 15000 });
ok('첫 번째 계정은 자동 농사 로봇을 받음');

// 2) 두 번째 계정은 로봇 없음 (?login 링크로 로그인 창이 열리는지도 확인)
const B = await page('/?login&qa=1');
await B.waitForSelector('form.auth', { timeout: 30000 });
assert.equal(await B.$('form.auth input[name=password2]'), null, '로그인 창');
await B.click('[data-switch]');
await B.fill('input[name=name]', `손님${tag}`);
await B.fill('input[name=password]', 'pw1234');
await B.fill('input[name=password2]', 'pw1234');
await B.click('form.auth [type=submit]');
await B.waitForFunction(
  () => document.getElementById('online-btn').textContent.includes('접속'),
  null,
  { timeout: 15000 },
);
assert.equal(await B.$eval('#robot-btn', (e) => e.hidden), true);
ok('두 번째 계정은 로봇 없음');

// 3) 로봇이 주문 보고 농사짓기
await A.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  s.level = 6;
  s.xp = 610;
  s.coins = 3000;
  s.crowTimer = 1e9;
  s.army.nextRaidAt = 1e9;
  s.fun.nextAt = 1e9;
  s.weather = 'sunny';
  document.getElementById('side').classList.add('folded');
  s.orders = [{ id: 77, villager: 1, lines: [{ item: 'carrot', qty: 4 }], reward: 120, xp: 10 }];
});
// 로봇은 먼저 밭을 갈고(개간) 나서 심는다
await A.waitForFunction(() => window.__farm.state.tiles.some((t) => t.crop), null, {
  timeout: 180000,
});
await A.waitForTimeout(1500);
await A.screenshot({ path: 'qa-output/r1-robot-farming.png' });
ok('로봇이 주문에 맞춰 씨앗을 심음');
await A.click('[data-speed="2"]').catch(() => {});
await A.evaluate(() => {
  for (const t of window.__farm.state.tiles) if (t.crop) t.crop.growth = 1;
});
await A.waitForFunction(() => !window.__farm.state.orders.some((o) => o.id === 77), null, {
  timeout: 90000,
});
ok('로봇이 거둬서 주문 납품');

// 4) 해적 수비
await A.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  f.M.forceRaid(s);
  const spot = f.M.LANDINGS[3];
  Object.assign(s.army.raid, {
    angle: spot.a,
    lx: Math.cos(spot.a) * spot.r,
    lz: Math.sin(spot.a) * spot.r,
    t: 0.3,
  });
});
await A.waitForFunction(() => window.__farm.state.army.raid?.phase === 'fight', null, {
  timeout: 30000,
});
await A.waitForFunction(() => window.__farm.state.stats.pirates >= 1, null, { timeout: 120000 });
await A.evaluate(() => {
  const f = window.__farm;
  f.farm.focusOn(f.robot.x, f.robot.z);
});
await A.waitForTimeout(2500);
await A.screenshot({ path: 'qa-output/r2-robot-defense.png' });
ok('로봇이 레이저로 해적을 물리침');

// 5) 로봇 끄기
// 레벨업·침략 결과 창이 떠 있으면 모두 닫는다
await A.evaluate(() => {
  window.__farm.state.army.raid = null;
  window.__farm.state.army.units = [];
});
for (let i = 0; i < 6 && (await A.$eval('#modal', (m) => !m.hidden)); i++) {
  await A.keyboard.press('Escape');
  await A.waitForTimeout(300);
}
await A.click('#robot-btn');
assert.equal(await A.evaluate(() => window.__farm.robot.enabled), false);
ok('로봇 버튼으로 끄기');
assert.deepEqual(errs, []);
ok('콘솔 오류 없음');
console.log(`\n${n}/${n} 통과`);
await b.close();
