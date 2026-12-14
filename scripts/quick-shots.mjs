// 빠른 화면 확인: 꾸며 둔 농장을 계절·날씨·UI별로 찍는다 → qa-output/q-*.png
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

mkdirSync('qa-output', { recursive: true });
const server = await preview({ preview: { port: 4331 }, logLevel: 'silent' });
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on(
  'console',
  (m) => m.type() === 'error' && !m.text().includes('ERR_TUNNEL') && errors.push(m.text()),
);
await p.goto(server.resolvedUrls.local[0] + '?qa=1');
await p.waitForTimeout(2500);
await p.click('#btn-new');
await p.evaluate(() => {
  const f = window.__farm;
  const s = f.state;
  const G = f.G;
  s.level = 30;
  s.xp = 18000;
  s.coins = 99999;
  s.storageCap = 2000;
  s.crowTimer = 1e9;
  for (const [x, z] of [
    [4, 6],
    [4, 8],
    [4, 10],
    [4, 12],
    [14, 6],
    [14, 8],
    [14, 10],
    [14, 12],
  ])
    G.buyPlot(s, x, z);
  const B = [
    ['coop', 6, 6],
    ['barn', 7, 6],
    ['sheep', 8, 6],
    ['windmill', 9, 6],
    ['bakery', 10, 6],
    ['dairy', 11, 6],
    ['jam', 12, 6],
    ['juicer', 13, 6],
    ['beehive', 4, 9],
    ['greenhouse', 5, 12],
    ['scarecrow', 9, 10],
    ['sprinkler', 12, 10],
    ['compost', 4, 7],
    ['oilpress', 14, 6],
    ['sugarmill', 15, 7],
    ['loom', 15, 6],
    ['fountain', 15, 10],
    ['flowerbed', 14, 11],
    ['bench', 15, 11],
    ['lamp', 14, 9],
    ['arch', 15, 12],
    ['statue', 14, 13],
    ['picnic', 15, 13],
    ['birdbath', 14, 12],
    ['tree', 4, 13],
  ];
  for (const [t, x, z] of B) G.build(s, x, z, t);
  for (const k of Object.keys(s.inv)) s.inv[k] = 12;
  const crops = [
    'carrot',
    'wheat',
    'potato',
    'strawberry',
    'radish',
    'corn',
    'tomato',
    'blueberry',
    'sunflower',
    'pumpkin',
    'cabbage',
    'grape',
    'sugarcane',
  ];
  let k = 0;
  for (let z = 7; z <= 13; z++)
    for (let x = 6; x <= 13; x++) {
      if (s.tiles[z * 20 + x].building) continue;
      G.till(s, x, z);
      const c = crops[k++ % crops.length];
      s.tiles[z * 20 + x].crop = {
        id: c,
        growth: (k % 4) / 3,
        watered: k % 3 === 0,
        bug: false,
        withered: false,
      };
    }
  s.tiles[8 * 20 + 7].crop.bug = true;
  s.crows.push({ x: 11, z: 11, t: 999 });
  s.tiles[11 * 20 + 11].crop = {
    id: 'corn',
    growth: 0.7,
    watered: false,
    bug: false,
    withered: false,
  };
  for (let i = 0; i < 400; i++) G.tick(s, 0.1);
  s.time = 150 * 0.42;
  s.weather = 'sunny';
  s.crowTimer = 1e9;
});
const shot = async (name, wait = 1500) => {
  await p.waitForTimeout(wait);
  await p.screenshot({ path: `qa-output/q-${name}.png` });
};
await shot('spring');
await p.evaluate(() => window.__farm.farm.controls.target.set(6, 0, 4));
await p.evaluate(() => {
  const c = window.__farm.farm.camera;
  c.position.set(6, 12, 15);
});
await shot('closeup');
await p.evaluate(() => {
  window.__farm.farm.controls.target.set(0, 0, 1);
  window.__farm.farm.camera.position.set(0, 24, 26);
});
// 화면 UI
await p.keyboard.press('6');
await shot('build-picker', 600);
await p.keyboard.press('1');
await p.evaluate(() => window.__farm.setTab('storage'));
await shot('storage', 600);
await p.evaluate(() => window.__farm.setTab('goals'));
await shot('goals', 600);
await p.evaluate(() => window.__farm.setTab('orders'));
// 건물 창
{
  const pt = await p.evaluate(() => window.__farm.screen(10, 6));
  await p.evaluate(() => {
    const b = window.__farm.G.buildingAt(window.__farm.state, 10, 6);
    b.out = {};
  });
  await p.mouse.click(pt.x, pt.y - 10);
  await shot('building', 800);
  await p.keyboard.press('Escape');
}
// 계절·날씨
await p.evaluate(() => {
  const s = window.__farm.state;
  s.day = 9;
  s.weather = 'rain';
});
await shot('fall-rain', 6000);
await p.evaluate(() => {
  const s = window.__farm.state;
  s.day = 13;
  s.weather = 'snow';
});
await shot('winter-snow', 7000);
await p.evaluate(() => {
  const s = window.__farm.state;
  s.day = 5;
  s.weather = 'storm';
  s.time = 150 * 0.9;
});
await shot('summer-night-storm', 5000);
console.log(errors.length ? `오류: ${errors.slice(0, 5).join(' | ')}` : '콘솔 오류 없음');
await b.close();
server.httpServer.close();
