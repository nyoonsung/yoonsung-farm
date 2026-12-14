// 헤드리스 Chrome으로 실제 클릭 플레이를 하며 기능을 확인한다. → qa-output/
// 클릭·키 입력은 실제 브라우저 이벤트로 보내고, 시간 빨리 감기와 상태 읽기만 ?qa 훅을 쓴다.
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
  results.push({ name, pass: !!pass });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const S = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__farm.state)));
const T = (s, x, z) => s.tiles[z * 20 + x];
const clickTile = async (x, z, dy = 0) => {
  const p = await page.evaluate(([x, z]) => window.__farm.screen(x, z), [x, z]);
  await page.mouse.click(p.x, p.y + dy);
  await page.waitForTimeout(60);
};
const fastForward = (sec) =>
  page.evaluate((sec) => {
    const f = window.__farm;
    for (let i = 0; i < sec * 10; i++) f.G.tick(f.state, 0.1);
  }, sec);
const setState = (fn) => page.evaluate(fn);
const closeModalIfOpen = async () => {
  if (await page.isVisible('#modal')) await page.keyboard.press('Escape');
};

try {
  // 이전 버전 저장을 넣어 두고 시작 → 이어하기에서 변환되는지 확인
  await page.goto(server.resolvedUrls.local[0] + '?qa=1');
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const tiles = Array.from({ length: 196 }, (_, i) => ({
      owned: i % 14 >= 4 && i % 14 <= 9 && i >= 56 && i < 140,
      soil: false,
      crop: null,
      building: null,
    }));
    tiles[6 * 14 + 6] = {
      owned: true,
      soil: true,
      crop: { id: 'carrot', growth: 0.5, watered: false },
      building: null,
    };
    localStorage.setItem(
      'sunny-farm-save-v1',
      JSON.stringify({
        version: 1,
        coins: 321,
        xp: 50,
        level: 2,
        day: 2,
        time: 40,
        tiles,
        buildings: [],
        inv: { carrot: 5, wheat: 0, strawberry: 0, pumpkin: 0, egg: 0, flour: 0, bread: 0 },
        orders: [],
        nextUid: 10,
        rng: 3,
        stats: { harvested: 9, sold: 0, ordersDone: 0, earned: 0 },
      }),
    );
  });
  await page.reload();
  await page.waitForTimeout(1500);
  check('이전 저장 → 이어하기 버튼', await page.isVisible('#btn-continue'));
  await page.click('#btn-continue');
  await page.waitForTimeout(400);
  let s = await S();
  check(
    '이전 저장 변환 (코인·작물 위치)',
    s.version === 2 && s.coins === 321 && T(s, 10, 10).crop?.id === 'carrot',
    `코인 ${s.coins}`,
  );

  // 새로 시작
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'qa-output/01-title.png' });
  await page.click('#btn-new');
  await page.waitForTimeout(800);
  check('시작 화면 → 게임', await page.isVisible('#toolbar'));
  await page.screenshot({ path: 'qa-output/02-start.png' });
  await setState(() => (window.__farm.state.crowTimer = 1e9));

  // 심기
  await page.keyboard.press('3');
  for (const [x, z] of [
    [9, 9],
    [10, 9],
    [9, 10],
    [10, 10],
  ])
    await clickTile(x, z);
  s = await S();
  check('클릭으로 당근 4칸 심기', s.tiles.filter((t) => t.crop).length === 4, `코인 ${s.coins}`);
  await page.click('[data-crop="wheat"]');
  const a = await page.evaluate(() => window.__farm.screen(8, 12));
  const b = await page.evaluate(() => window.__farm.screen(11, 12));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
  s = await S();
  check('끌어서 여러 칸에 밀 심기', s.tiles.filter((t) => t.crop?.id === 'wheat').length >= 3);
  await page.keyboard.press('4');
  await clickTile(9, 9);
  await clickTile(10, 9);
  s = await S();
  check('물 주기', s.tiles.filter((t) => t.crop?.watered).length >= 2);

  // 제철이 아닌 작물은 못 심음 (레벨 올려서 토마토)
  await setState(() => {
    const st = window.__farm.state;
    st.level = 6;
    st.xp = 600;
    st.coins = 500;
    window.__farm.renderTools();
  });
  await page.keyboard.press('3');
  await page.click('[data-crop="tomato"]');
  await clickTile(7, 7);
  s = await S();
  check(
    '봄에는 토마토(여름 작물)를 심을 수 없음',
    !T(s, 7, 7).crop && (await page.textContent('#toast span')).includes('계절'),
    await page.textContent('#toast span'),
  );

  await fastForward(30);
  await page.keyboard.press('1');
  for (const [x, z] of [
    [9, 9],
    [10, 9],
    [9, 10],
    [10, 10],
  ])
    await clickTile(x, z);
  s = await S();
  check('손으로 수확 (품질 보너스 포함)', s.inv.carrot >= 8, `당근 ${s.inv.carrot}`);
  await page.screenshot({ path: 'qa-output/03-harvest.png' });

  await page.click('[data-order]');
  await page.waitForTimeout(300);
  s = await S();
  check('주문 납품', s.stats.ordersDone === 1, `코인 ${s.coins}`);
  await page.click('[data-tab="storage"]');
  await page.waitForTimeout(200);
  if (s.inv.carrot > 0) await page.click('[data-sell="carrot"][data-n="all"]');
  s = await S();
  check('시장 판매', s.inv.carrot === 0);
  await page.click('[data-tab="orders"]');

  // 벌레 · 까마귀
  await setState(() => {
    const st = window.__farm.state;
    st.tiles[12 * 20 + 8].crop.bug = true;
    st.tiles[12 * 20 + 9].crop.growth = 0.6;
    st.crows.push({ x: 9, z: 12, t: 999 });
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'qa-output/04-crow-bug.png' });
  await clickTile(8, 12);
  await clickTile(9, 12);
  s = await S();
  check('벌레 잡기', !T(s, 8, 12).crop.bug && s.stats.bugs === 1);
  check('까마귀 쫓기', s.crows.length === 0 && s.stats.crows === 1);

  // 땅 사기
  await clickTile(4, 8);
  await page.waitForTimeout(200);
  check('땅 구매 창', await page.isVisible('#modal'));
  await page.click('[data-yes]');
  s = await S();
  check('땅 구매', T(s, 4, 8).owned);

  // 건설: 분류 탭 → 건물 고르기 → 클릭
  await setState(() => {
    const st = window.__farm.state;
    st.coins = 20000;
    st.inv.wheat = 30;
    st.inv.carrot = 10;
  });
  await page.keyboard.press('6');
  const builds = [
    ['animal', 'coop', 6, 6],
    ['craft', 'windmill', 7, 6],
    ['craft', 'bakery', 8, 6],
    ['farm', 'scarecrow', 9, 11],
    ['farm', 'compost', 6, 8],
    ['decor', 'flowerbed', 12, 6],
  ];
  for (const [cat, type, x, z] of builds) {
    await page.click(`[data-cat="${cat}"]`);
    await page.click(`[data-build="${type}"]`);
    await clickTile(x, z);
  }
  s = await S();
  check(
    '분류별 건물·장식 건설',
    s.buildings.length === builds.length,
    s.buildings.map((b) => b.type).join(','),
  );
  check(
    '장식이 아름다움을 올림',
    s.buildings.some((b) => b.type === 'flowerbed') && (await page.textContent('#beauty')) !== '0',
  );
  await page.screenshot({ path: 'qa-output/05-built.png' });

  // 생산 · 건물 창 · 업그레이드 · 레시피
  await fastForward(45);
  await page.keyboard.press('1');
  await clickTile(6, 6, -8);
  s = await S();
  check('닭장 달걀 거두기', s.inv.egg > 0, `달걀 ${s.inv.egg}`);
  await clickTile(6, 8, -8);
  s = await S();
  check('퇴비통 비료 거두기', s.inv.fertilizer > 0, `비료 ${s.inv.fertilizer}`);
  await clickTile(6, 6, -8);
  await page.waitForTimeout(300);
  check('건물 창 열기', await page.isVisible('.modal-card.wide'));
  await page.screenshot({ path: 'qa-output/06-building-panel.png' });
  await page.click('[data-upgrade]');
  s = await S();
  check('건물 업그레이드', s.buildings.find((q) => q.type === 'coop').level === 2);
  await closeModalIfOpen();
  // 첫 클릭은 쌓인 밀가루를 거두고, 다음 클릭에 건물 창이 열린다
  for (let i = 0; i < 3 && !(await page.isVisible('[data-recipe="1"]')); i++) {
    await closeModalIfOpen();
    await clickTile(7, 6, -8);
    await page.waitForTimeout(250);
  }
  if (await page.isVisible('[data-recipe="1"]')) await page.click('[data-recipe="1"]');
  s = await S();
  check(
    '레시피 바꾸기 (풍차 → 옥수수가루)',
    s.buildings.find((q) => q.type === 'windmill').recipe === 1,
  );
  await closeModalIfOpen();

  // 비료
  await page.keyboard.press('5');
  await clickTile(12, 9);
  s = await S();
  check(
    '비료 주기',
    T(s, 12, 9).fert === undefined ? false : T(s, 12, 9).fert || !T(s, 12, 9).soil,
    `soil ${T(s, 12, 9).soil}`,
  );
  await page.keyboard.press('2');
  await clickTile(13, 9);
  await page.keyboard.press('5');
  await clickTile(13, 9);
  s = await S();
  check('갈아 둔 밭에 비료', T(s, 13, 9).fert === true);

  // 화물선 · 축제 · 업적
  await setState(() => {
    const st = window.__farm.state;
    st.level = 12;
    st.xp = 3200;
    st.nextShipAt = 0;
  });
  await fastForward(0.2);
  await setState(() => {
    const st = window.__farm.state;
    for (const c of st.ship.crates) st.inv[c.item] += c.qty;
    for (const l of st.festival.lines) st.inv[l.item] += l.qty;
    st.stats.harvested = Math.max(st.stats.harvested, 10);
  });
  await page.waitForTimeout(300);
  await closeModalIfOpen(); // 레벨업 창
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'qa-output/07-ship.png' });
  const crates = (await S()).ship.crates.length;
  for (let i = 0; i < crates; i++) {
    await closeModalIfOpen(); // 경험치로 레벨업 창이 뜰 수 있다
    await page.click(`[data-crate="${i}"]`);
    await page.waitForTimeout(80);
  }
  await closeModalIfOpen();
  s = await S();
  check('화물선 상자 채워 보내기', s.stats.ships === 1 && !s.ship);
  await page.click('[data-tab="goals"]');
  await page.waitForTimeout(200);
  const festN = s.festival.lines.length;
  for (let i = 0; i < festN; i++) {
    await closeModalIfOpen();
    if (await page.isEnabled(`[data-fest="${i}"]`)) await page.click(`[data-fest="${i}"]`);
    await page.waitForTimeout(80);
  }
  s = await S();
  check('계절 축제 성공', s.festival.complete && s.stats.festivals === 1);
  await closeModalIfOpen();
  await page.click('[data-ach="h1"]');
  await closeModalIfOpen();
  s = await S();
  check('업적 보상 받기', s.achievements.h1 === true);
  await page.screenshot({ path: 'qa-output/08-goals.png' });
  await page.click('[data-tab="orders"]');

  // 계절 바뀜 → 시든 작물 + 알림 (봄 작물 딸기를 심어 두고 여름으로 넘긴다)
  await closeModalIfOpen();
  await setState(() => {
    const st = window.__farm.state;
    const G = window.__farm.G;
    G.till(st, 12, 10);
    G.plant(st, 12, 10, 'strawberry');
    st.day = 4;
    st.time = 149.5;
  });
  await page
    .waitForFunction(
      () => document.querySelector('#modal-card h2')?.textContent?.includes('여름'),
      null,
      { timeout: 30000 },
    )
    .catch(() => undefined);
  s = await S();
  check(
    '여름이 되면 계절 알림',
    (await page.isVisible('#modal')) && (await page.textContent('#modal-card h2')).includes('여름'),
  );
  await page.screenshot({ path: 'qa-output/09-season.png' });
  await closeModalIfOpen();
  check('제철이 지난 밖의 작물(딸기)은 시듦', T(s, 12, 10).crop?.withered === true);

  // 창고 확장
  await page.click('[data-tab="storage"]');
  const cap = (await S()).storageCap;
  await page.click('[data-storage]');
  s = await S();
  check('창고 확장', s.storageCap === cap + 75);

  // 밤 · 저장
  await setState(() => (window.__farm.state.time = 150 * 0.9));
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'qa-output/10-night.png' });
  await page.waitForTimeout(5600);
  await page.reload();
  await page.waitForTimeout(1200);
  await page.click('#btn-continue');
  s = await S();
  check('저장된 농장 불러오기', s.buildings.length === builds.length && s.stats.ships === 1);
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
