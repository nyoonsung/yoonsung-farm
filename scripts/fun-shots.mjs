// 재미 요소 점검: 콤보 · 황금 나비 · 유성우 · 무지개 · 해적 선장 · 소리 설정.
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const server = await preview({ preview: { port: 4354 }, logLevel: 'silent' });
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on(
  'console',
  (m) => m.type() === 'error' && !/fonts|net::/.test(m.text()) && errs.push(m.text()),
);
await p.goto(server.resolvedUrls.local[0] + '?qa=1', { waitUntil: 'commit' });
await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
await p.click('#btn-new');
await p.waitForTimeout(800);
let n = 0;
const ok = (s) => console.log('✓', s, ++n);

// 콤보: 다 자란 당근 6칸을 빠르게 수확
await p.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  s.level = 8;
  s.xp = 1130; // 레벨 8 막 오른 상태 (레벨업 창이 클릭을 막지 않게)
  s.coins = 5000;
  s.crowTimer = 1e9;
  s.army.nextRaidAt = 1e9;
  s.fun.nextAt = 1e9;
  for (let x = 7; x <= 12; x++) {
    f.G.till(s, x, 8);
    s.tiles[8 * 20 + x].crop = {
      id: 'carrot',
      growth: 1,
      watered: false,
      bug: false,
      withered: false,
    };
  }
});
await p.waitForTimeout(400);
for (let x = 7; x <= 12; x++) {
  const pt = await p.evaluate(([x]) => window.__farm.screen(x, 8), [x]);
  await p.mouse.click(pt.x, pt.y);
  await p.waitForTimeout(120);
}
await p.waitForSelector('#combo:not([hidden])', { timeout: 5000 });
assert.match(await p.textContent('#combo'), /콤보/);
await p.screenshot({ path: 'qa-output/u1-combo.png' });
ok('연속 수확 콤보 표시');

// 황금 나비
await p.evaluate(() => window.__farm.F.forceFun(window.__farm.state, 'butterfly'));
await p.waitForTimeout(1500);
await p.waitForSelector('#funbar:not([hidden])');
await p.screenshot({ path: 'qa-output/u2-butterfly.png' });
const coins0 = await p.evaluate(() => window.__farm.state.coins);
const bp = await p.evaluate(() => {
  const f = window.__farm;
  const pos = f.F.butterflyPos(f.state);
  return f.worldToScreen(pos.x, pos.z, pos.y);
});
await p.mouse.click(bp.x, bp.y);
await p.waitForFunction((c) => window.__farm.state.coins > c, coins0, { timeout: 5000 });
ok('황금 나비 클릭해서 잡기');

// 유성우 + 무지개
await p.evaluate(() => {
  const f = window.__farm;
  f.state.time = 150 * 0.9;
  f.F.forceFun(f.state, 'stars');
});
await p.waitForFunction(() => window.__farm.state.fun.stars.length >= 2, null, { timeout: 30000 });
await p.waitForTimeout(1200);
await p.screenshot({ path: 'qa-output/u3-stars.png' });
const st = await p.evaluate(() => {
  const s = window.__farm.state.fun.stars[0];
  return window.__farm.screen(s.x, s.z);
});
const coins1 = await p.evaluate(() => window.__farm.state.coins);
await p.mouse.click(st.x, st.y);
await p.waitForFunction((c) => window.__farm.state.coins > c, coins1, { timeout: 5000 });
ok('떨어진 별 클릭해서 줍기');
await p.evaluate(() => {
  const f = window.__farm;
  f.state.time = 150 * 0.45;
  f.F.forceFun(f.state, 'rainbow');
});
await p.waitForTimeout(2500);
await p.screenshot({ path: 'qa-output/u4-rainbow.png' });
ok('풍년 무지개');

// 해적 선장
await p.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  s.fun.active = null;
  s.army.wave = 3;
  f.M.forceRaid(s);
  const spot = f.M.LANDINGS[3];
  Object.assign(s.army.raid, {
    angle: spot.a,
    lx: Math.cos(spot.a) * spot.r,
    lz: Math.sin(spot.a) * spot.r,
    t: 0.5,
  });
});
await p.waitForFunction(() => window.__farm.state.army.units.some((u) => u.boss), null, {
  timeout: 20000,
});
await p.evaluate(() => {
  const f = window.__farm;
  const boss = f.state.army.units.find((u) => u.boss);
  f.farm.focusOn(boss.x * 0.6, boss.z * 0.6);
});
await p.waitForTimeout(3500);
await p.screenshot({ path: 'qa-output/u5-captain.png' });
ok('해적 선장 등장');

// 소리 설정
await p.click('#menu-btn');
await p.click('[data-set=music]');
const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('yoonsung-farm-settings')));
assert.equal(saved.music, false);
ok('배경 음악 끄기 저장');
assert.deepEqual(errs, []);
ok('콘솔 오류 없음');
console.log(`\n${n}/${n} 통과`);
await b.close();
server.httpServer.close();
