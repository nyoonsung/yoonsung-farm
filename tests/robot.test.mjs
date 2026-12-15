import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.ts';
import * as M from '../src/military.ts';
import { Robot } from '../src/robot.ts';
import { LEVEL_XP } from '../src/data.ts';

const setup = (level = 8) => {
  const s = G.newGame(11);
  s.level = level;
  s.xp = LEVEL_XP[level - 1];
  s.coins = 3000;
  s.crowTimer = 1e9;
  s.weather = 'sunny';
  s.forecast = 'sunny';
  s.army.nextRaidAt = 1e9;
  s.fun.nextAt = 1e9;
  return s;
};
const run = (s, r, seconds, step = 0.1) => {
  const ev = [];
  for (let i = 0; i < seconds / step; i++) {
    ev.push(...G.tick(s, step), ...M.tickArmy(s, step));
    const st = r.update(s, step);
    if (st) ev.push(...st.events);
  }
  return ev;
};

test('로봇: 주문에 필요한 작물을 심고 길러 거두고 납품한다', () => {
  const s = setup();
  s.orders = [{ id: 99, villager: 0, lines: [{ item: 'carrot', qty: 4 }], reward: 100, xp: 10 }];
  const r = new Robot();
  const ev = run(s, r, 200);
  assert.ok(
    ev.some((e) => e.type === 'harvest'),
    '수확함',
  );
  assert.ok(!s.orders.some((o) => o.id === 99), '주문 납품됨');
  assert.ok(s.stats.ordersDone >= 1);
});

test('로봇: 해적이 오면 레이저로 수비한다', () => {
  const s = setup(10);
  M.forceRaid(s);
  const r = new Robot();
  const ev = run(s, r, 150);
  assert.ok(
    ev.some((e) => e.type === 'herohit'),
    '해적 공격',
  );
  assert.equal(s.army.raid, null, '침략 끝');
  assert.ok(s.stats.pirates >= 1);
});

test('로봇: 까마귀·벌레 처리, 꺼 두면 아무것도 안 함', () => {
  const s = setup();
  s.tiles[9 * 20 + 9].crop = {
    id: 'carrot',
    growth: 0.5,
    watered: true,
    bug: true,
    withered: false,
  };
  s.crows.push({ x: 10, z: 10, t: 30 });
  s.tiles[10 * 20 + 10].crop = {
    id: 'carrot',
    growth: 0.5,
    watered: true,
    bug: false,
    withered: false,
  };
  const off = new Robot();
  off.enabled = false;
  const s2 = structuredClone(s);
  run(s2, off, 5);
  assert.equal(s2.tiles[9 * 20 + 9].crop.bug, true);
  const r = new Robot();
  run(s, r, 30);
  assert.ok(!s.tiles[9 * 20 + 9].crop?.bug, '벌레 잡음 (그새 다 자라 거뒀을 수도)');
  assert.equal(s.crows.length, 0);
});

test('로봇: 빈 땅을 스스로 개간하고, 밭이 다 차고 돈이 넉넉하면 옆 땅을 사서 넓힌다', () => {
  const s = setup(10);
  s.coins = 500; // 심을 돈이 적으면 개간부터
  const r = new Robot();
  run(s, r, 120);
  assert.ok(r.count.tilled > 10, `개간 ${r.count.tilled}칸`);

  const full = setup(10);
  full.coins = 50000;
  full.tiles.forEach((t) => {
    if (t.owned && !t.building) {
      t.soil = true;
      t.crop = { id: 'pumpkin', growth: 0.1, watered: true, bug: false, withered: false };
    }
  });
  const owned = G.ownedCount(full);
  run(full, new Robot(), 10);
  assert.ok(G.ownedCount(full) > owned, '옆 땅을 삼');
});

import { runOffline } from '../src/robot.ts';

test('자리 비운 동안: 사람 속도의 50%로, 12시간도 빠르게 계산', async () => {
  const s = setup(8);
  s.army.nextRaidAt = 0; // 해적도 온다
  const r = new Robot();
  const t0 = performance.now();
  const rep = await runOffline(s, r, 3600);
  const ms = performance.now() - t0;
  assert.ok(ms < 4000, `계산 시간 ${Math.round(ms)}ms`);
  // 0.4초에 한 칸 × 50% → 1시간에 최대 4,500번 일한다
  const work = rep.harvested + rep.planted;
  assert.ok(work > 150 && work < 4500, `일한 양 ${work}`);
  assert.ok(rep.orders > 0);
  assert.ok(rep.raidsWon + rep.raidsLost > 0, '해적 침략도 지나감');
  console.log('    1시간 결과', JSON.stringify(rep), `${Math.round(ms)}ms`);

  const day = setup(8);
  const t1 = performance.now();
  const rep12 = await runOffline(day, new Robot(), 12 * 3600);
  console.log('    12시간 결과', JSON.stringify(rep12), `${Math.round(performance.now() - t1)}ms`);
  assert.ok(performance.now() - t1 < 60000);
});

test('자리 비운 동안 효율은 화면에서 일하는 양의 50% 안팎', async () => {
  const a = setup(10);
  const b = structuredClone(a);
  const live = new Robot();
  run(a, live, 600);
  const off = new Robot();
  await runOffline(b, off, 600);
  const ratio = off.count.actions / live.count.actions;
  console.log(
    '    10분 일한 양: 화면',
    live.count.actions,
    '/ 자리 비움',
    off.count.actions,
    `(${ratio.toFixed(2)})`,
  );
  assert.ok(ratio > 0.38 && ratio < 0.62, `비율 ${ratio}`);
});

import * as P from '../src/planner.ts';

test('건설 계획: 주문에 빵이 있으면 빵집·풍차·닭장을 짓고 레시피를 맞춘다', () => {
  const s = setup(8);
  s.coins = 8000;
  s.orders = [{ id: 5, villager: 0, lines: [{ item: 'bread', qty: 2 }], reward: 200, xp: 20 }];
  const d = P.demand(s);
  assert.ok(d.producers.has('bakery') && d.producers.has('windmill') && d.producers.has('coop'));
  assert.ok(d.crops.get('wheat') > 0, '밀까지 거꾸로 따라감');
  const reserved = new Set();
  const built = [];
  for (let i = 0; i < 10; i++) {
    const st = P.planBuild(s, reserved);
    if (st?.built) built.push(st.built.type);
  }
  for (const t of ['bakery', 'windmill', 'coop']) assert.ok(built.includes(t), `${t} 지음`);
  P.tuneRecipes(s, P.demand(s));
  const bakery = s.buildings.find((b) => b.type === 'bakery');
  assert.equal(bakery.recipe, 0, '빵 레시피');
  // 생산 건물은 땅 가장자리에
  for (const b of s.buildings.filter((q) => q.type !== 'sprinkler')) {
    const edge = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dz]) => !G.tileAt(s, b.x + dx, b.z + dz)?.owned);
    assert.ok(edge, `${b.type}는 가장자리`);
  }
});

test('건설 계획: 스프링클러를 3칸 격자 자리에 지어 밭을 덮고, 로봇은 그 자리를 비워 둔다', () => {
  const s = setup(6);
  s.coins = 5000;
  const r = new Robot();
  run(s, r, 120);
  const sp = s.buildings.filter((b) => b.type === 'sprinkler');
  assert.ok(sp.length >= 4, `스프링클러 ${sp.length}개`);
  assert.ok(
    sp.every((b) => P.isSlot(b.x, b.z)),
    '모두 격자 자리',
  );
  const soil = s.tiles.map((t, i) => [t, i]).filter(([t]) => t.soil && t.owned);
  const covered = soil.filter(([, i]) =>
    G.coveredBy(s, i % 20, Math.floor(i / 20), 'sprinkler'),
  ).length;
  assert.ok(covered / soil.length > 0.6, `물 받는 밭 ${covered}/${soil.length}`);
});

test('건설 계획: 다음 해적 무리를 막을 만큼 성·성벽·망루를 채우고, 돈을 다 쓰지 않는다', () => {
  const s = setup(16);
  s.coins = 20000;
  s.army.wave = 6;
  const reserved = new Set();
  for (let i = 0; i < 60; i++) P.planBuild(s, reserved);
  const types = s.buildings.map((b) => b.type);
  assert.ok(types.includes('castle'), '성');
  assert.ok(types.includes('tower'), '망루');
  const c = P.defenseCheck(s);
  assert.ok(c.wallHave >= c.wallNeed, `성벽 ${c.wallHave}/${c.wallNeed}`);
  assert.ok(c.dpsHave >= c.dpsNeed, `화력 ${c.dpsHave}/${c.dpsNeed}`);
  assert.ok(s.coins >= P.reserveCoins(s), `씨앗값 남김 ${s.coins}`);
});

test('설계도: 십자 돌길·대칭 스프링클러, 길 위 밭·건물은 치우고 돌길을 깐다', () => {
  const s = setup(10);
  s.coins = 20000;
  // 길 자리(x=9)에 밭과 건물, 설계도 밖 스프링클러(10,13)
  G.till(s, 9, 7);
  G.build(s, 9, 12, 'flowerbed');
  G.build(s, 10, 13, 'sprinkler');
  const reserved = new Set();
  for (let i = 0; i < 80; i++) P.planBuild(s, reserved);
  assert.equal(G.tileAt(s, 9, 7).soil, false, '길 위 밭 없앰');
  const at = (x, z) => G.buildingAt(s, x, z)?.type;
  assert.equal(at(9, 12), 'path', '길 위 꽃밭 치우고 돌길');
  assert.ok(
    !s.buildings.some((b) => b.type === 'sprinkler' && !P.isSlot(b.x, b.z)),
    '설계도 밖 스프링클러 없음',
  );
  // 스프링클러는 좌우 대칭
  for (const b of s.buildings.filter((q) => q.type === 'sprinkler'))
    assert.equal(at(P.mirrorX(b.x), b.z), 'sprinkler', `(${b.x},${b.z})의 거울 자리`);
  // 돌길이 깔림
  assert.ok(s.buildings.filter((b) => b.type === 'path').length >= 8);
});

test('설계도: 같은 종류 건물은 거울 자리에 짝을 맞춘다', () => {
  const s = setup(10);
  s.coins = 30000;
  const reserved = new Set();
  for (let i = 0; i < 120; i++) P.planBuild(s, reserved);
  const lamps = s.buildings.filter((b) => b.type === 'lamp');
  if (lamps.length >= 2) {
    const paired = lamps.filter((b) => lamps.some((q) => q.x === P.mirrorX(b.x) && q.z === b.z));
    assert.ok(paired.length >= lamps.length - 1, `가로등 짝 ${paired.length}/${lamps.length}`);
  }
});
