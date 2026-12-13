// 헤드리스 Chrome으로 실제 클릭 플레이를 하며 화면을 확인한다. → qa-output/
import { mkdirSync, existsSync } from 'node:fs';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

mkdirSync('qa-output', { recursive: true });
const exe = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium'].find(
  (p) => p && existsSync(p),
);
const server = await preview({ preview: { port: 4321 }, logLevel: 'silent' });
const browser = await chromium.launch({
  executablePath: exe,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// 이 검증 환경은 Google Fonts에 접속할 수 없어 글꼴 요청 오류는 제외한다
page.on(
  'console',
  (m) => m.type() === 'error' && !m.text().includes('ERR_TUNNEL') && errors.push(m.text()),
);
const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const S = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__farm.state)));
const clickTile = async (x, z) => {
  const p = await page.evaluate(([x, z]) => window.__farm.screen(x, z), [x, z]);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(60);
};
const fastForward = (sec) =>
  page.evaluate((sec) => {
    const f = window.__farm;
    for (let i = 0; i < sec * 10; i++) f.G.tick(f.state, 0.1);
  }, sec);

try {
  await page.goto(server.resolvedUrls.local[0] + '?qa=1');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'qa-output/01-title.png' });
  await page.click('#btn-new');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'qa-output/02-start.png' });
  check('시작 화면 → 게임', await page.isVisible('#toolbar'));

  // 심기: 도구 3 + 밭 4칸 클릭
  await page.keyboard.press('3');
  for (const [x, z] of [
    [6, 6],
    [7, 6],
    [6, 7],
    [7, 7],
  ])
    await clickTile(x, z);
  let s = await S();
  check('클릭으로 당근 4칸 심기', s.tiles.filter((t) => t.crop).length === 4, `코인 ${s.coins}`);
  // 빈 풀밭 드래그로 밀 심기 (자동 밭 갈기)
  await page.click('[data-crop="wheat"]');
  const a = await page.evaluate(() => window.__farm.screen(5, 8));
  const b = await page.evaluate(() => window.__farm.screen(8, 8));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
  s = await S();
  check('끌어서 여러 칸에 밀 심기', s.tiles.filter((t) => t.crop?.id === 'wheat').length >= 3);
  await page.keyboard.press('4');
  for (const [x, z] of [
    [6, 6],
    [7, 6],
  ])
    await clickTile(x, z);
  s = await S();
  check('물 주기', s.tiles.filter((t) => t.crop?.watered).length === 2);
  await fastForward(8);
  await page.mouse.move(
    await page.evaluate(() => window.__farm.screen(6, 7).x),
    await page.evaluate(() => window.__farm.screen(6, 7).y),
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'qa-output/03-growing.png' });
  check('작물 툴팁', await page.isVisible('#tooltip'), await page.textContent('#tooltip'));

  await fastForward(30);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'qa-output/04-ready.png' });
  await page.keyboard.press('1');
  for (const [x, z] of [
    [6, 6],
    [7, 6],
    [6, 7],
    [7, 7],
  ])
    await clickTile(x, z);
  s = await S();
  check('손으로 수확', s.inv.carrot === 8, `당근 ${s.inv.carrot}`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'qa-output/05-harvest.png' });

  await page.click('[data-order]');
  await page.waitForTimeout(300);
  s = await S();
  check('주문 납품', s.stats.ordersDone === 1, `코인 ${s.coins}, xp ${s.xp}`);
  await page.click('[data-tab="storage"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'qa-output/05b-storage.png' });
  await page.click('[data-sell="carrot"][data-n="all"]');
  await page.click('[data-tab="orders"]');
  s = await S();
  check('시장 판매', s.inv.carrot === 0);

  // 레벨업 → 모달
  await page.evaluate(() => {
    const f = window.__farm;
    f.state.xp = 39;
    f.state.coins = 2000;
  });
  await fastForward(1);
  await page.keyboard.press('1');
  const ready = await page.evaluate(() =>
    window.__farm.state.tiles.findIndex((t) => t.crop && t.crop.growth >= 1),
  );
  if (ready >= 0) await clickTile(ready % 14, Math.floor(ready / 14));
  await page.waitForTimeout(700);
  check('레벨업 창', await page.isVisible('#modal'), await page.textContent('#modal-card h2'));
  await page.screenshot({ path: 'qa-output/06-levelup.png' });
  await page.click('[data-close]');

  // 땅 사기: 손 도구로 잠긴 땅 클릭
  await clickTile(2, 6);
  await page.waitForTimeout(200);
  check('땅 구매 창', await page.isVisible('#modal'));
  await page.click('[data-yes]');
  s = await S();
  check('땅 구매', s.tiles[6 * 14 + 2].owned);

  // 건물: 레벨 6으로 올려 건설 도구로 클릭
  await page.evaluate(() => {
    const f = window.__farm;
    f.state.level = 6;
    f.state.xp = 600;
    f.state.coins = 3000;
    f.state.inv.wheat = 12;
  });
  await page.keyboard.press('5');
  {
    const p = await page.evaluate(() => window.__farm.screen(9, 7));
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'qa-output/06b-build-ghost.png' });
  }
  for (const [type, x, z] of [
    ['coop', 4, 4],
    ['windmill', 9, 4],
    ['bakery', 8, 4],
    ['sprinkler', 5, 7],
    ['coop', 4, 5],
  ]) {
    await page.click(`[data-build="${type}"]`);
    await clickTile(x, z);
  }
  s = await S();
  check('건물 5채 건설', s.buildings.length === 5, s.buildings.map((b) => b.type).join(','));
  await page.keyboard.press('3');
  await page.click('[data-crop="pumpkin"]');
  for (const [x, z] of [
    [4, 8],
    [5, 8],
    [4, 9],
    [5, 9],
  ])
    await clickTile(x, z);
  await page.click('[data-crop="strawberry"]');
  for (const [x, z] of [
    [6, 8],
    [7, 8],
    [6, 9],
    [7, 9],
  ])
    await clickTile(x, z);
  await page.click('[data-crop="carrot"]');
  for (const [x, z] of [
    [6, 6],
    [7, 6],
    [6, 7],
    [7, 7],
    [8, 6],
    [8, 7],
  ])
    await clickTile(x, z);
  await fastForward(42);
  await page.keyboard.press('1');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'qa-output/07-busy-farm.png' });
  s = await S();
  check(
    '닭장·풍차 생산',
    s.buildings.find((b) => b.type === 'coop').stored > 0 &&
      s.buildings.find((b) => b.type === 'windmill').stored > 0,
  );
  await clickTile(4, 4);
  await clickTile(9, 4);
  s = await S();
  // 거둔 달걀·밀가루는 빵집이 곧바로 재료로 가져갈 수 있다
  check(
    '생산품 거두기',
    s.buildings.find((b) => b.type === 'coop').stored === 0 &&
      (s.inv.egg > 0 || s.buildings.find((b) => b.type === 'bakery').working),
    `달걀 ${s.inv.egg}, 밀가루 ${s.inv.flour}`,
  );
  await fastForward(40);
  s = await S();
  check(
    '빵집 생산',
    s.buildings.find((b) => b.type === 'bakery').stored > 0 ||
      s.buildings.find((b) => b.type === 'bakery').working,
  );

  await page.evaluate(() => (window.__farm.state.time = 150 * 0.42));
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'qa-output/07b-busy-day.png' });
  // 밤
  await page.evaluate(() => (window.__farm.state.time = 150 * 0.9));
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'qa-output/08-night.png' });
  // 노을
  await page.evaluate(() => (window.__farm.state.time = 150 * 0.74));
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'qa-output/09-dusk.png' });

  // 저장 → 새로고침 → 이어하기
  await page.evaluate(() => (window.__farm.state.time = 150 * 0.45));
  await page.waitForTimeout(5600);
  await page.reload();
  await page.waitForTimeout(1200);
  check('이어하기 버튼', await page.isVisible('#btn-continue'));
  await page.click('#btn-continue');
  s = await S();
  check('저장된 농장 불러오기', s.buildings.length === 5);
  check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' / '));
} catch (e) {
  check('스크립트', false, e.stack);
  await page.screenshot({ path: 'qa-output/zz-error.png' });
} finally {
  await browser.close();
  server.httpServer.close();
}
const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed}/${results.length} 통과`);
process.exit(passed === results.length ? 0 : 1);
