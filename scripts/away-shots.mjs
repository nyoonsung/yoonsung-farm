// 로봇 "자리 비운 동안" 점검 (빈 로컬 서버: npx wrangler dev --port 8799 --persist-to /tmp/새폴더)
// 첫 계정 가입 → 로봇이 스스로 개간·농사 → 3시간 전에 나간 것처럼 꾸미고 다시 들어오기 → 결과 창.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8799';
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
const boot = async (path) => {
  await p.goto(BASE + path, { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
};
let n = 0;
const ok = (s) => console.log('✓', s, ++n);

await boot('/join?qa=1');
await p.waitForSelector('form.auth input[name=password2]', { timeout: 30000 });
await p.fill('input[name=name]', `주인${Date.now().toString(36).slice(-4)}`);
await p.fill('input[name=password]', 'pw1234');
await p.fill('input[name=password2]', 'pw1234');
await p.click('form.auth [type=submit]');
await p.waitForSelector('#robot-btn:not([hidden])', { timeout: 15000 });
await p.evaluate(() => {
  const s = window.__farm.state;
  s.level = 6;
  s.xp = 610;
  s.coins = 2000;
  document.getElementById('side').classList.add('folded');
});
// 로봇이 스스로 빈 땅을 개간 (사람 속도라 몇 칸만 확인)
const soil0 = await p.evaluate(() => window.__farm.state.tiles.filter((t) => t.soil).length);
await p.waitForFunction(
  (n) => window.__farm.state.tiles.filter((t) => t.soil).length >= n + 3,
  soil0,
  {
    timeout: 180000,
  },
);
await p.waitForTimeout(1200);
await p.screenshot({ path: 'qa-output/w1-robot-tilled.png' });
ok('로봇이 스스로 땅을 개간');
// 3시간 전에 나간 것처럼
const before = await p.evaluate(() => ({
  level: window.__farm.state.level,
  coins: window.__farm.state.coins,
}));
await p.evaluate(() => {
  window.__farm.state.army.nextRaidAt = 0;
  localStorage.setItem('yoonsung-farm-save-v1', JSON.stringify(window.__farm.state));
});
await p.evaluate(() =>
  localStorage.setItem('yoonsung-farm-robot-seen', String(Date.now() - 3 * 3600 * 1000)),
);
// 저장은 게임이 하므로, 새로고침 직전 seen만 덮어쓰고 바로 이동
await p.evaluate(() => {
  window.onbeforeunload = null;
});
await p.goto('about:blank');
await p.evaluate(() => 0);
await boot('/?qa=1');
await p.evaluate(() =>
  localStorage.setItem('yoonsung-farm-robot-seen', String(Date.now() - 3 * 3600 * 1000)),
);
await p.waitForSelector('#btn-continue:not([hidden])', { timeout: 20000 });
await p.waitForFunction(
  () => document.getElementById('title-account').textContent.includes('로봇'),
  null,
  { timeout: 20000 },
);
await p.click('#btn-continue');
await p.waitForFunction(
  () => document.querySelector('#modal h2')?.textContent.includes('다녀오셨어요'),
  null,
  {
    timeout: 120000,
  },
);
await p.waitForTimeout(500);
await p.screenshot({ path: 'qa-output/w2-away-report.png' });
const after = await p.evaluate(() => ({
  level: window.__farm.state.level,
  coins: window.__farm.state.coins,
  text: document.querySelector('#modal').innerText,
}));
assert.ok(after.level > before.level, `레벨 ${before.level} → ${after.level}`);
ok(`3시간 자리 비움 → 결과 창 (레벨 ${before.level} → ${after.level})`);
assert.deepEqual(errs, []);
ok('콘솔 오류 없음');
console.log(`\n${n}/${n} 통과`);
await b.close();
