// 성·군사·해적 침략·걷기 모드 스크린샷 (헤드리스 Chrome).
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const server = await preview({ preview: { port: 4352 }, logLevel: 'silent' });
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => {
  if (m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text())) errs.push(m.text());
});
await p.goto(server.resolvedUrls.local[0] + '?qa=1');
await p.waitForTimeout(2000);
await p.click('#btn-new');
await p.waitForTimeout(600);
await p.evaluate(() => {
  const f = window.__farm;
  f.settings.quality = 'high';
  f.farm.autoQuality = false;
  const s = f.state;
  const G = f.G;
  s.level = 14;
  s.xp = 4300;
  s.coins = 60000;
  s.crowTimer = 1e9;
  s.time = 150 * 0.42;
  G.build(s, 9, 6, 'castle');
  for (let x = 6; x <= 13; x++) if (x !== 9 && x !== 10) G.build(s, x, 13, 'wall');
  G.build(s, 7, 12, 'tower');
  G.build(s, 12, 12, 'tower');
  G.build(s, 10, 12, 'barracks');
  G.build(s, 8, 12, 'cannon');
  for (const [x, z] of [
    [9, 9],
    [10, 9],
    [9, 10],
    [10, 10],
  ])
    G.plant(s, x, z, 'carrot');
  s.army.wallHp = f.M.wallMax(s);
  s.army.raid = null;
  s.army.nextRaidAt = 1e9;
});
await p.waitForTimeout(1500);
await p.screenshot({ path: 'qa-output/a1-castle.png' });
await p.evaluate(() => {
  const f = window.__farm;
  f.M.forceRaid(f.state);
  const spot = f.M.LANDINGS[3];
  Object.assign(f.state.army.raid, {
    angle: spot.a,
    lx: Math.cos(spot.a) * spot.r,
    lz: Math.sin(spot.a) * spot.r,
    t: 4,
  });
  f.farm.focusOn(Math.cos(spot.a) * 22, Math.sin(spot.a) * 22);
});
await p.waitForTimeout(2500);
await p.screenshot({ path: 'qa-output/a2-ship.png' });
await p.waitForFunction(() => window.__farm.state.army.raid?.phase === 'fight', null, {
  timeout: 60000,
});
await p.waitForTimeout(2500);
await p.screenshot({ path: 'qa-output/a3-battle.png' });
// 걷기 모드로 해적에게 다가가 공격
await p.evaluate(() => {
  const f = window.__farm;
  f.toggleMode();
  const pr = f.state.army.units.find((u) => u.side === 'pirate');
  if (pr) f.farm.heroPos.set(pr.x, 0, pr.z - 1.2);
});
await p.waitForTimeout(1200);
for (let i = 0; i < 3; i++) {
  await p.keyboard.press('Space');
  await p.waitForTimeout(450);
}
await p.screenshot({ path: 'qa-output/a4-walk-fight.png' });
const res = await p.evaluate(async () => {
  const f = window.__farm;
  for (let i = 0; i < 200 && f.state.army.raid; i++) await new Promise((r) => setTimeout(r, 150));
  return { raid: !!f.state.army.raid, pirates: f.state.stats.pirates, raids: f.state.stats.raids };
});
await p.waitForTimeout(800);
await p.screenshot({ path: 'qa-output/a5-raid-end.png' });
await p.keyboard.press('Escape');
// 시장으로 걸어가기
await p.evaluate(() => {
  const f = window.__farm;
  f.farm.heroPos.set(-14, 0, 21.5);
  f.farm.setMode('walk');
});
await p.keyboard.down('KeyS');
await p.waitForFunction(() => window.__farm.farm.heroPlace() === 'market', null, {
  timeout: 30000,
});
await p.keyboard.up('KeyS');
await p.waitForTimeout(800);
const market = await p.evaluate(() => ({
  hint: document.getElementById('walk-hint').textContent,
  bonus: window.__farm.G.getMarketBonus(),
}));
await p.screenshot({ path: 'qa-output/a6-market.png' });
console.log(JSON.stringify({ res, market, errs }));
await b.close();
server.httpServer.close();
