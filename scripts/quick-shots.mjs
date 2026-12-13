// 빠른 화면 확인: 꾸며 둔 농장의 낮·밤 스크린샷 두 장 → qa-output/q-day.png, q-night.png
import { preview } from 'vite';
import { chromium } from 'playwright-core';
const server = await preview({ preview: { port: 4331 }, logLevel: 'silent' });
const b = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
await p.goto(server.resolvedUrls.local[0] + '?qa=1');
await p.waitForTimeout(2500);
await p.click('#btn-new');
await p.evaluate(() => {
  const f = window.__farm,
    s = f.state,
    G = f.G;
  s.level = 6;
  s.xp = 650;
  s.coins = 5000;
  s.inv.wheat = 20;
  G.buyPlot(s, 2, 6);
  G.buyPlot(s, 10, 6);
  G.build(s, 4, 4, 'coop');
  G.build(s, 9, 4, 'windmill');
  G.build(s, 8, 4, 'bakery');
  G.build(s, 5, 7, 'sprinkler');
  const crops = ['carrot', 'wheat', 'strawberry', 'pumpkin'];
  let k = 0;
  for (let z = 6; z <= 9; z++)
    for (let x = 6; x <= 9; x++) {
      G.till(s, x, z);
      G.plant(s, x, z, crops[k++ % 4]);
    }
  for (let i = 0; i < 300; i++) G.tick(s, 0.1);
  s.time = 150 * 0.42;
});
await p.waitForTimeout(1500);
await p.screenshot({ path: 'qa-output/q-day.png' });
await p.evaluate(() => (window.__farm.state.time = 150 * 0.92));
await p.waitForTimeout(1500);
await p.screenshot({ path: 'qa-output/q-night.png' });
await b.close();
server.httpServer.close();
