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

test('돌발 이벤트: 레벨 2부터, 나비·별 잡기 보상, 무지개는 성장 2배, 상인은 판매가 2배', async () => {
  const F = await import('../src/fun.ts');
  const s = setup(5);
  const coins = s.coins;
  F.forceFun(s, 'butterfly');
  assert.ok(F.butterflyPos(s));
  const ev = F.catchButterfly(s);
  assert.equal(ev[0].type, 'funcatch');
  assert.ok(s.coins > coins);
  assert.equal(F.butterflyPos(s), null, '한 번만 잡힘');
  assert.equal(F.catchButterfly(s).length, 0);

  F.forceFun(s, 'stars');
  const fell = [];
  for (let i = 0; i < 60; i++) fell.push(...F.tickFun(s, 0.1));
  const star = fell.find((e) => e.type === 'starfall');
  assert.ok(star);
  const c2 = s.coins;
  assert.equal(F.catchStar(s, star.x, star.z)[0].type, 'funcatch');
  assert.ok(s.coins > c2);

  F.forceFun(s, 'merchant');
  const item = s.fun.active.item;
  const before = G.price(s, item);
  s.fun.active = null;
  assert.ok(Math.abs(before / G.price(s, item) - 2) < 0.2);

  const a = G.newGame(3);
  const b = G.newGame(3);
  for (const g of [a, b]) {
    g.weather = 'sunny';
    g.tiles[9 * 20 + 9].crop = {
      id: 'carrot',
      growth: 0,
      watered: false,
      bug: false,
      withered: false,
    };
  }
  F.forceFun(a, 'rainbow');
  G.tick(a, 5);
  G.tick(b, 5);
  const ga = a.tiles[9 * 20 + 9].crop.growth;
  const gb = b.tiles[9 * 20 + 9].crop.growth;
  assert.ok(Math.abs(ga / gb - 2) < 0.01);

  const low = setup(1);
  for (let i = 0; i < 2000; i++) F.tickFun(low, 0.5);
  assert.equal(low.fun.active, null);
});

test('콤보: 5콤보마다 보너스, 해적 선장은 3차 침략마다', () => {
  const s = setup(6);
  assert.equal(G.comboBonus(s, 4).length, 0);
  const c = s.coins;
  assert.equal(G.comboBonus(s, 5)[0].type, 'combo');
  assert.ok(s.coins > c);
  s.army.wave = 3;
  M.forceRaid(s);
  run(s, M.RAID_WARN + 0.2);
  assert.equal(s.army.units.filter((u) => u.boss).length, 1);
});

test('가로등: 밤에 불빛 안은 벌레 없고 20% 빨리 자람, 마을 밝기는 하나에 10%', () => {
  const s = setup(10);
  assert.equal(G.villageLight(s), 0);
  assert.ok(G.build(s, 9, 7, 'lamp').ok);
  assert.equal(G.villageLight(s), 0.1);
  assert.equal(G.effectRadius(s.buildings.at(-1)), 2);
  const mk = () => ({ id: 'carrot', growth: 0, watered: false, bug: false, withered: false });
  s.tiles[9 * 20 + 9].crop = mk(); // 불빛 안 (2칸 거리)
  s.tiles[13 * 20 + 13].crop = mk(); // 불빛 밖
  s.weather = 'sunny';
  s.time = 150 * 0.95; // 밤
  assert.ok(G.isNight(s));
  G.tick(s, 1);
  const lit = s.tiles[9 * 20 + 9].crop.growth;
  const dark = s.tiles[13 * 20 + 13].crop.growth;
  assert.ok(Math.abs(lit / dark - 1.2) < 0.01, `${lit} / ${dark}`);
  // 벌레: 오래 돌려도 불빛 안엔 안 생긴다
  for (let i = 0; i < 400; i++) {
    s.time = 150 * 0.95;
    s.tiles[9 * 20 + 9].crop.growth = 0;
    s.tiles[13 * 20 + 13].crop.growth = 0;
    G.tick(s, 0.5);
  }
  assert.equal(s.tiles[9 * 20 + 9].crop.bug, false);
});
