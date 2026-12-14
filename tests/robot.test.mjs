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
  assert.equal(s.tiles[9 * 20 + 9].crop.bug, false);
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
