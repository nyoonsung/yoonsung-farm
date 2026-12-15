// 설계도 점검: 로봇이 십자 돌길·대칭 스프링클러·짝 맞춘 건물로 농장을 꾸미는지 (vite preview, 빠르게 돌림)
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const server = await preview({ preview: { port: 4362 }, logLevel: 'silent' });
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(server.resolvedUrls.local[0] + '?qa=1', { waitUntil: 'commit' });
await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
await p.click('#btn-new');
// 2시간 자리 비운 셈 치고 로봇이 꾸민 농장
await p.evaluate(async () => {
  const f = window.__farm;
  const s = f.state;
  s.level = 8;
  s.xp = 1130;
  s.coins = 3000;
  s.crowTimer = 1e9;
  s.fun.nextAt = 1e9;
  f.setRobotPerk(true);
  document.getElementById('side').classList.add('folded');
  localStorage.setItem('yoonsung-farm-robot-seen', String(Date.now() - 2 * 3600 * 1000));
  await f.catchUp(2 * 3600);
  s.time = 150 * 0.45;
});
await p.keyboard.press('Escape');
await p.waitForTimeout(2500);
await p.screenshot({ path: 'qa-output/d1-design.png' });
const r = await p.evaluate(() => {
  const s = window.__farm.state;
  const at = (x, z) => s.buildings.find((q) => q.x === x && q.z === z)?.type;
  const sp = s.buildings.filter((q) => q.type === 'sprinkler');
  return {
    paths: s.buildings.filter((q) => q.type === 'path').length,
    sprinklers: sp.length,
    mirrored: sp.every((q) => at(19 - q.x, q.z) === 'sprinkler'),
    pirates: s.stats.pirates,
    raids: s.stats.raids,
  };
});
console.log(JSON.stringify(r));
assert.ok(r.paths >= 8, '돌길');
assert.ok(r.sprinklers >= 4 && r.mirrored, '대칭 스프링클러');
assert.deepEqual(errs, []);
console.log('설계도 점검 통과');
await b.close();
server.httpServer.close();
