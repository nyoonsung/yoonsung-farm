// 창 접기 점검: 펼친 화면 → 하나씩 접기 → C로 모두 접기/펴기.
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const server = await preview({ preview: { port: 4353 }, logLevel: 'silent' });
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
await p.evaluate(() => localStorage.removeItem('yoonsung-farm-fold'));
await p.click('#btn-new');
await p.waitForTimeout(1200);
const folded = () =>
  p.evaluate(() =>
    ['side', 'toolbar', 'guide'].map((id) =>
      document.getElementById(id).classList.contains('folded'),
    ),
  );
assert.deepEqual(await folded(), [false, false, false]);
await p.click('#side-toggle');
await p.click('#tools-toggle');
await p.waitForTimeout(500);
assert.deepEqual((await folded()).slice(0, 2), [true, true]);
await p.screenshot({ path: 'qa-output/f1-side-tools-folded.png' });
await p.click('#side-toggle');
await p.click('#tools-toggle');
await p.keyboard.press('KeyC');
await p.waitForTimeout(500);
assert.deepEqual(await folded(), [true, true, true]);
await p.screenshot({ path: 'qa-output/f2-all-folded.png' });
await p.keyboard.press('KeyC');
await p.waitForTimeout(400);
assert.deepEqual(await folded(), [false, false, false]);
await p.keyboard.press('KeyC');
await p.reload({ waitUntil: 'commit' });
await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
assert.deepEqual(await folded(), [true, true, true], '새로고침해도 기억');
assert.deepEqual(errs, []);
console.log('창 접기 점검 통과');
await b.close();
server.httpServer.close();
