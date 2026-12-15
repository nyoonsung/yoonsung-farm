// 로봇 건설 점검: 로봇이 스프링클러(격자 자리)·생산 건물·성/성벽/망루를 스스로 짓는지 (vite preview에서)
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const server = await preview({ preview: { port: 4361 }, logLevel: 'silent' });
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
  s.level = 10;
  s.xp = 2210;
  s.coins = 9000;
  s.crowTimer = 1e9;
  s.army.nextRaidAt = 1e9;
  s.fun.nextAt = 1e9;
  s.orders = [{ id: 501, villager: 2, lines: [{ item: 'bread', qty: 2 }], reward: 300, xp: 30 }];
  f.setRobotPerk(true);
  document.getElementById('side').classList.add('folded');
});
await p.click('[data-speed="2"]').catch(() => {});
for (let i = 0; i < 40; i++) {
  await p.waitForTimeout(10000);
  const st = await p.evaluate(() => ({
    types: window.__farm.state.buildings.map((q) => q.type),
    n: window.__farm.state.buildings.length,
    doing: window.__farm.robot.doing,
    modal: !document.getElementById('modal').hidden,
    coins: window.__farm.state.coins,
    task: JSON.stringify(window.__farm.robot.task),
  }));
  console.log(st.n, st.doing);
  if (['castle', 'sprinkler', 'bakery', 'windmill', 'coop'].every((t) => st.types.includes(t)))
    break;
}
await p.waitForTimeout(1500);
await p.screenshot({ path: 'qa-output/b1-robot-built.png' });
const r = await p.evaluate(() => {
  const s = window.__farm.state;
  return {
    types: s.buildings.map((q) => q.type),
    slots: s.buildings
      .filter((q) => q.type === 'sprinkler')
      .every((q) => [1, 4, 7, 12, 15, 18].includes(q.x) && [1, 4, 7, 12, 15, 18].includes(q.z)),
    coins: s.coins,
  };
});
console.log(r.types.join(','));
for (const t of ['sprinkler', 'bakery', 'windmill', 'coop', 'castle'])
  assert.ok(r.types.includes(t), `${t} 지음`);
assert.ok(r.slots, '스프링클러는 격자 자리');
assert.deepEqual(errs, []);
console.log('로봇 건설 점검 통과');
await b.close();
server.httpServer.close();
