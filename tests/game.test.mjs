import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.ts';
import { CROPS, GRID, LEVEL_XP } from '../src/data.ts';

const fresh = () => G.newGame(42);
const grow = (s, seconds) => {
  for (let i = 0; i < seconds * 10; i++) G.tick(s, 0.1);
};

test('새 게임: 가운데 6×6 땅, 밭 4칸, 첫 주문(당근)', () => {
  const s = fresh();
  assert.equal(G.ownedCount(s), 36);
  assert.equal(s.tiles.filter((t) => t.soil).length, 4);
  assert.equal(s.orders.length, 1);
  assert.equal(s.orders[0].lines[0].item, 'carrot');
  assert.equal(s.coins, 80);
});

test('심기 → 자라기 → 수확', () => {
  const s = fresh();
  assert.equal(G.plant(s, 6, 6, 'carrot').ok, true);
  assert.equal(s.coins, 80 - CROPS.carrot.seedCost);
  assert.equal(G.harvest(s, 6, 6).ok, false);
  grow(s, CROPS.carrot.growTime + 0.5);
  const r = G.harvest(s, 6, 6);
  assert.equal(r.ok, true);
  assert.equal(s.inv.carrot, CROPS.carrot.yield);
  assert.equal(G.tileAt(s, 6, 6).soil, true, '수확 후에도 밭은 남음');
});

test('물을 주면 두 배 빨리 자람', () => {
  const s = fresh();
  G.plant(s, 6, 6, 'wheat');
  G.plant(s, 7, 6, 'wheat');
  G.water(s, 6, 6);
  grow(s, CROPS.wheat.growTime / 2 + 0.2);
  assert.equal(G.tileAt(s, 6, 6).crop.growth, 1);
  assert.ok(G.tileAt(s, 7, 6).crop.growth < 0.6);
});

test('밭을 갈지 않은 곳·남의 땅·잠긴 작물은 심을 수 없음', () => {
  const s = fresh();
  assert.equal(G.plant(s, 5, 5, 'carrot').ok, false);
  assert.equal(G.till(s, 0, 0).ok, false);
  G.till(s, 5, 5);
  assert.equal(G.plant(s, 5, 5, 'strawberry').ok, false);
});

test('땅 구매: 맞닿은 2×2만, 값은 점점 오름', () => {
  const s = fresh();
  s.coins = 1000;
  assert.equal(G.canBuyPlot(s, 0, 0), false);
  assert.equal(G.canBuyPlot(s, 2, 4), true);
  const p1 = G.plotPrice(s);
  assert.equal(G.buyPlot(s, 2, 4).ok, true);
  assert.equal(G.ownedCount(s), 40);
  assert.ok(G.plotPrice(s) > p1);
  assert.equal(G.canBuyPlot(s, 2, 4), false);
});

test('생산 사슬: 닭장 → 풍차 → 빵집', () => {
  const s = fresh();
  s.coins = 5000;
  s.xp = LEVEL_XP[5];
  s.level = 6;
  assert.ok(G.build(s, 4, 4, 'coop').ok);
  assert.ok(G.build(s, 5, 4, 'windmill').ok);
  assert.ok(G.build(s, 8, 4, 'bakery').ok);
  s.inv.wheat = 6;
  grow(s, 45);
  const coop = G.buildingAt(s, 4, 4);
  assert.equal(coop.stored, 2);
  assert.equal(G.buildingAt(s, 5, 4).stored, 2);
  assert.equal(s.inv.wheat, 0);
  G.collect(s, 4, 4);
  G.collect(s, 5, 4);
  assert.equal(s.inv.egg, 2);
  assert.equal(s.inv.flour, 2);
  grow(s, 31);
  assert.equal(G.buildingAt(s, 8, 4).stored, 1);
  G.collect(s, 8, 4);
  assert.equal(s.inv.bread, 1);
});

test('닭장은 용량까지만 쌓임', () => {
  const s = fresh();
  s.coins = 500;
  s.level = 2;
  G.build(s, 4, 4, 'coop');
  grow(s, 200);
  assert.equal(G.buildingAt(s, 4, 4).stored, 4);
});

test('스프링클러는 주변 작물에 물을 줌', () => {
  const s = fresh();
  s.coins = 500;
  s.level = 2;
  G.build(s, 5, 6, 'sprinkler');
  G.plant(s, 6, 6, 'carrot');
  G.plant(s, 7, 6, 'carrot');
  G.tick(s, 0.1);
  assert.equal(G.tileAt(s, 6, 6).crop.watered, true);
  assert.equal(G.tileAt(s, 7, 6).crop.watered, false);
});

test('주문 완료·판매 → 코인·경험치, 경계를 넘으면 레벨업', () => {
  const s = fresh();
  s.inv.carrot = 10;
  const o = s.orders[0];
  assert.equal(G.fulfillOrder(s, o.id).ok, true);
  assert.equal(s.coins, 80 + o.reward);
  assert.equal(s.xp, o.xp);
  assert.equal(G.fulfillOrder(s, o.id).ok, false, '이미 완료한 주문');

  const before = s.coins;
  G.sell(s, 'carrot', 99);
  assert.equal(s.inv.carrot, 0);
  assert.ok(s.coins > before);

  s.xp = LEVEL_XP[1] - 1;
  G.plant(s, 6, 6, 'carrot');
  grow(s, CROPS.carrot.growTime + 0.5);
  const r = G.harvest(s, 6, 6);
  assert.ok(r.events.some((e) => e.type === 'levelup' && e.level === 2));
  assert.equal(s.level, 2);
});

test('주문은 최대 3개까지 자동으로 들어옴, 해금된 품목만', () => {
  const s = fresh();
  grow(s, 120);
  assert.equal(s.orders.length, G.MAX_ORDERS);
  for (const o of s.orders)
    for (const l of o.lines) assert.ok(['carrot', 'wheat'].includes(l.item));
});

test('하루가 지나면 시세가 바뀌고 범위 안에 머묾', () => {
  const s = fresh();
  let days = 0;
  for (let i = 0; i < 40; i++) {
    days += G.tick(s, 150).filter((e) => e.type === 'newday').length;
    for (const m of Object.values(s.priceMult)) assert.ok(m >= 0.7 && m <= 1.4);
  }
  assert.equal(days, 40);
});

test('저장 → 불러오기', () => {
  const s = fresh();
  G.plant(s, 6, 6, 'carrot');
  const back = G.deserialize(G.serialize(s));
  assert.deepEqual(back, s);
  assert.equal(G.deserialize('{"version":2}'), null);
  assert.equal(G.deserialize('망가진 데이터'), null);
  assert.equal(back.tiles.length, GRID * GRID);
});

test('밸런스: 당근만 키워도 손해 보지 않음', () => {
  for (const c of Object.values(CROPS)) {
    assert.ok(
      c.yield * { carrot: 6, wheat: 3, strawberry: 12, pumpkin: 80 }[c.id] * 0.7 > c.seedCost,
      c.id,
    );
  }
});
