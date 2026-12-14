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
  run(s, r, 8);
  assert.equal(s.tiles[9 * 20 + 9].crop.bug, false);
  assert.equal(s.crows.length, 0);
});
