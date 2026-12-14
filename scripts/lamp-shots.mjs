// 가로등 점검: 밤에 가로등 없는 농장 vs 가로등 세운 농장, 범위 미리 보기.
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const server = await preview({ preview: { port: 4360 }, logLevel: 'silent' });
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
await p.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  s.level = 6;
  s.xp = 600;
  s.coins = 5000;
  s.crowTimer = 1e9;
  s.army.nextRaidAt = 1e9;
  s.fun.nextAt = 1e9;
  s.time = 150 * 0.92;
  s.weather = 'sunny';
  f.farm.autoQuality = false;
  document.getElementById('side').classList.add('folded');
  for (const [x, z] of [
    [8, 8],
    [11, 8],
    [8, 11],
    [11, 11],
  ])
    f.G.plant(s, x, z, 'carrot');
});
await p.click('[data-speed="0"]');
await p.waitForTimeout(3500);
await p.screenshot({ path: 'qa-output/l1-night-dark.png' });
await p.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  for (const [x, z] of [
    [7, 7],
    [12, 7],
    [7, 12],
    [12, 12],
    [9, 6],
    [10, 13],
    [6, 9],
    [13, 10],
  ])
    f.G.build(s, x, z, 'lamp');
});
await p.waitForTimeout(3500);
await p.screenshot({ path: 'qa-output/l2-night-lamps.png' });
// 건설 도구로 가로등을 고르면 범위가 보인다
await p.keyboard.press('6');
await p.evaluate(() => {
  window.__farm.setTool('build');
});
await p.click('[data-cat="decor"]');
await p.click('[data-build="lamp"]');
const pt = await p.evaluate(() => window.__farm.screen(13, 6));
await p.mouse.move(pt.x, pt.y);
await p.waitForTimeout(1500);
const tip = await p.textContent('#tooltip');
assert.match(tip, /마을 밝기 80%/);
await p.screenshot({ path: 'qa-output/l3-range.png' });
assert.deepEqual(errs, []);
console.log('가로등 점검 통과');
await b.close();
server.httpServer.close();
