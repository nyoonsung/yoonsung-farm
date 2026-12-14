import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.ts';
import * as M from '../src/military.ts';
import { LEVEL_XP } from '../src/data.ts';

const setup = (level = 10) => {
  const s = G.newGame(7);
  s.level = level;
  s.xp = LEVEL_XP[level - 1];
  s.coins = 5000;
  s.crowTimer = 1e9;
  return s;
};
const run = (s, seconds, step = 0.1) => {
  const ev = [];
  for (let i = 0; i < seconds / step; i++) ev.push(...M.tickArmy(s, step));
  return ev;
};

test('성: 하나만, 망루·병영·대포는 성이 있어야', () => {
  const s = setup();
  assert.equal(G.build(s, 7, 7, 'tower').ok, false);
  assert.ok(G.build(s, 8, 8, 'castle').ok);
  assert.equal(G.build(s, 8, 9, 'castle').ok, false);
  assert.ok(G.build(s, 7, 7, 'tower').ok);
  assert.ok(G.build(s, 7, 8, 'barracks').ok);
  assert.equal(M.soldierCount(s), 2);
  assert.ok(M.wallMax(s) >= 150);
});

test('해적: 낮은 레벨에선 안 오고, 레벨 6부터 예고 후 상륙', () => {
  const s = setup(3);
  run(s, 10);
  assert.equal(s.army.raid, null);
  s.level = 6;
  run(s, 1);
  assert.ok(s.army.nextRaidAt > 0);
  const ev = M.forceRaid(s);
  assert.equal(ev[0].type, 'raidwarn');
  const ev2 = run(s, M.RAID_WARN + 0.2);
  assert.ok(ev2.some((e) => e.type === 'raidstart'));
  assert.ok(s.army.units.filter((u) => u.side === 'pirate').length >= 3);
});

test('방어가 없으면 해적이 코인을 훔쳐 달아나고, 침략은 끝난다', () => {
  const s = setup(6);
  const coins = s.coins;
  M.forceRaid(s);
  const ev = run(s, 120);
  assert.ok(ev.some((e) => e.type === 'loot'));
  const end = ev.find((e) => e.type === 'raidend');
  assert.ok(end && !end.won && end.lost > 0);
  assert.ok(s.coins < coins);
  assert.equal(s.army.raid, null);
  assert.ok(s.army.nextRaidAt > G.now(s));
});

test('성·성벽·망루·병영이 있으면 막아 내고 보상', () => {
  const s = setup(12);
  G.build(s, 9, 6, 'castle');
  for (let x = 6; x <= 13; x++) G.build(s, x, 13, 'wall');
  G.build(s, 7, 12, 'tower');
  G.build(s, 12, 12, 'tower');
  G.build(s, 10, 12, 'barracks');
  run(s, 32); // 성벽 내구도 채우기
  assert.equal(s.army.wallHp, M.wallMax(s));
  const coins = s.coins;
  M.forceRaid(s);
  const ev = run(s, 160);
  const end = ev.find((e) => e.type === 'raidend');
  assert.ok(end, '침략이 끝남');
  assert.equal(end.won, true);
  assert.ok(end.reward > 0);
  assert.ok(s.coins > coins);
  assert.equal(s.stats.raids, 1);
  assert.ok(s.stats.pirates >= 3);
  assert.equal(s.army.wave, 2);
});

test('주인공 공격: 가까운 해적만 맞고, 쓰러뜨리면 훔친 코인 회수', () => {
  const s = setup(6);
  M.forceRaid(s);
  run(s, M.RAID_WARN + 0.2);
  const p = s.army.units.find((u) => u.side === 'pirate');
  p.loot = 40;
  p.hp = 1;
  const coins = s.coins;
  const ev = M.heroAttack(s, p.x + 0.5, p.z, 10);
  assert.equal(ev[0].type, 'herohit');
  assert.ok(ev.some((e) => e.type === 'unitdown'));
  assert.equal(s.coins, coins + 40);
  assert.equal(M.heroAttack(s, 999, 999, 10).length, 0);
});

test('저장·불러오기: 군사 상태 유지, 예전 저장은 기본값', () => {
  const s = setup(6);
  M.forceRaid(s);
  const back = G.deserialize(G.serialize(s));
  assert.equal(back.army.raid.phase, 'coming');
  const old = JSON.parse(G.serialize(G.newGame(1)));
  delete old.army;
  const o = G.deserialize(JSON.stringify(old));
  assert.deepEqual(o.army.units, []);
});
