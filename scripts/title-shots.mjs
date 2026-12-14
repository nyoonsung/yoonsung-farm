// 시작 화면 로그인·회원가입 점검 (로컬 서버: npx wrangler dev --port 8799)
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
await p.goto(BASE + '/?qa=1', { waitUntil: 'commit' });
await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
await p.waitForSelector('#title-account [data-auth=signup]', { timeout: 20000 });
await p.waitForTimeout(1500);
await p.screenshot({ path: 'qa-output/t1-title-auth.png' });
console.log('✓ 시작 화면에 로그인·회원가입 버튼');
await p.click('[data-auth=signup]');
await p.waitForSelector('form.auth input[name=password2]');
await p.screenshot({ path: 'qa-output/t2-title-signup.png' });
const name = `시작${Date.now().toString(36).slice(-4)}`;
await p.fill('input[name=name]', name);
await p.fill('input[name=password]', 'pw1234');
await p.fill('input[name=password2]', 'pw1234');
await p.click('form.auth [type=submit]');
await p.waitForFunction(() => document.getElementById('title').hidden, null, { timeout: 15000 });
console.log('✓ 가입하면 바로 게임 시작');
await p.reload({ waitUntil: 'commit' });
await p.waitForFunction(() => window.__farm, null, { timeout: 60000 });
await p.waitForFunction(
  (n) => document.getElementById('title-account').textContent.includes(n),
  name,
  { timeout: 20000 },
);
await p.waitForTimeout(800);
await p.screenshot({ path: 'qa-output/t3-title-loggedin.png' });
console.log('✓ 다시 들어오면 로그인된 이름 표시');
await p.click('[data-logout]');
await p.waitForSelector('#title-account [data-auth=login]', { timeout: 10000 });
console.log('✓ 시작 화면에서 로그아웃');
assert.deepEqual(errs, []);
console.log('\n4/4 통과');
await b.close();
