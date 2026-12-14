import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.ts';
import {
  ACHIEVEMENTS,
  BUILDINGS,
  CROPS,
  DAY_LENGTH,
  GRID,
  ITEMS,
  ITEM_ORDER,
  LEVEL_XP,
  MAX_LEVEL,
  SEASON_DAYS,
} from '../src/data.ts';

const fresh = () => G.newGame(42);
const grow = (s, seconds, step = 0.1) => {
  const ev = [];
  for (let i = 0; i < seconds / step; i++) ev.push(...G.tick(s, step));
  return ev;
};
const C = 9; // 처음 갈아 둔 밭 좌표 (9,9)~(10,10)
const rich = (s, level = 30) => {
  s.level = level;
  s.xp = LEVEL_XP[level - 1];
  s.coins = 1e6;
  s.storageCap = 5000;
  s.crowTimer = 1e9; // 테스트 중 까마귀 방지
};
const calm = (s) => {
  s.weather = 'sunny';
  s.forecast = 'sunny';
};

test('새 게임: 20×20 지도, 가운데 8×8 땅, 밭 4칸, 첫 주문', () => {
  const s = fresh();
  assert.equal(s.tiles.length, GRID * GRID);
  assert.equal(G.ownedCount(s), 64);
  assert.equal(s.tiles.filter((t) => t.soil).length, 4);
  assert.equal(s.orders[0].lines[0].item, 'carrot');
  assert.equal(G.season(s), 'spring');
});

test('레벨 상한 50, 경험치 곡선은 증가', () => {
  assert.equal(MAX_LEVEL, 50);
  assert.equal(LEVEL_XP.length, 50);
  for (let i = 1; i < LEVEL_XP.length; i++)
    assert.ok(LEVEL_XP[i] - LEVEL_XP[i - 1] >= LEVEL_XP[i - 1] - (LEVEL_XP[i - 2] ?? 0));
  assert.equal(G.levelForXp(LEVEL_XP[49] + 10), 50);
});

test('심기 → 자라기 → 수확 (품질별 수량)', () => {
  const s = fresh();
  calm(s);
  assert.ok(G.plant(s, C, C, 'carrot').ok);
  grow(s, CROPS.carrot.growTime + 0.5);
  const r = G.harvest(s, C, C);
  assert.ok(r.ok);
  const h = r.events.find((e) => e.type === 'harvest');
  assert.equal(s.inv.carrot, CROPS.carrot.yield + h.stars - 1);
  assert.ok(s.codex.carrot);
});

test('비료: 빨리 자라고 ★3 확률이 오름, 수확하면 소모', () => {
  const s = fresh();
  calm(s);
  rich(s, 10);
  s.inv.fertilizer = 1;
  assert.ok(G.fertilize(s, C, C).ok);
  const t = G.tileAt(s, C, C);
  assert.ok(G.qualityOdds(s, t).star3 > G.qualityOdds(s, G.tileAt(s, C + 1, C)).star3);
  G.plant(s, C, C, 'wheat');
  G.plant(s, C + 1, C, 'wheat');
  grow(s, 20);
  assert.ok(t.crop.growth > G.tileAt(s, C + 1, C).crop.growth * 1.2);
  grow(s, 20);
  G.harvest(s, C, C);
  assert.equal(t.fert, false);
});

test('계절: 제철이 아니면 심을 수 없고, 계절이 바뀌면 시든다 (온실은 예외)', () => {
  const s = fresh();
  rich(s);
  calm(s);
  assert.equal(G.plant(s, C, C, 'tomato').ok, false, '봄에는 토마토 불가');
  assert.ok(G.plant(s, C, C, 'strawberry').ok);
  G.build(s, 7, 7, 'greenhouse');
  G.till(s, 8, 8);
  assert.ok(G.plant(s, 8, 8, 'tomato').ok, '온실 안은 가능');
  G.till(s, 8, 7);
  G.plant(s, 8, 7, 'strawberry');
  // 여름으로
  const ev = grow(s, DAY_LENGTH * SEASON_DAYS, 1);
  assert.ok(ev.some((e) => e.type === 'newseason' && e.season === 'summer'));
  assert.equal(G.tileAt(s, C, C).crop.withered, true, '밖의 딸기는 시듦');
  assert.equal(G.tileAt(s, 8, 7).crop.withered, false, '온실 속 딸기는 무사');
  assert.equal(G.harvest(s, C, C).ok, false);
  assert.ok(G.removeAt(s, C, C).ok);
});

test('다시 자라는 작물: 수확 후 절반부터 다시 자람', () => {
  const s = fresh();
  rich(s);
  calm(s);
  G.plant(s, C, C, 'strawberry');
  grow(s, 50);
  G.harvest(s, C, C);
  const c = G.tileAt(s, C, C).crop;
  assert.equal(c.id, 'strawberry');
  assert.equal(c.growth, CROPS.strawberry.regrow);
});

test('날씨: 비는 자동으로 물, 폭염은 물 안 준 작물을 늦춤, 눈은 겨울 작물만', () => {
  const s = fresh();
  rich(s);
  s.weather = 'rain';
  G.plant(s, C, C, 'carrot');
  G.tick(s, 0.1);
  assert.equal(G.tileAt(s, C, C).crop.watered, true);

  const h = fresh();
  rich(h);
  h.weather = 'heat';
  G.plant(h, C, C, 'wheat');
  G.plant(h, C + 1, C, 'wheat');
  G.water(h, C + 1, C);
  h.time = DAY_LENGTH * 0.3;
  grow(h, 5);
  const a = G.tileAt(h, C, C).crop.growth;
  const b = G.tileAt(h, C + 1, C).crop.growth;
  assert.ok(b > a * 3, '물 준 작물이 훨씬 빠름');

  const w = fresh();
  rich(w);
  w.day = SEASON_DAYS * 3 + 1; // 겨울
  w.weather = 'snow';
  assert.equal(G.season(w), 'winter');
  G.plant(w, C, C, 'radish');
  assert.equal(G.plant(w, C + 1, C, 'carrot').ok, false);
  grow(w, 5);
  assert.ok(G.tileAt(w, C, C).crop.growth > 0);
});

test('벌레: 생기면 성장이 멈추고, 잡으면 다시 자람', () => {
  const s = fresh();
  rich(s);
  calm(s);
  G.plant(s, C, C, 'wheat');
  const c = G.tileAt(s, C, C).crop;
  c.bug = true;
  grow(s, 3);
  assert.equal(c.growth, 0);
  assert.ok(G.removeBug(s, C, C).ok);
  assert.equal(s.stats.bugs, 1);
  grow(s, 1);
  assert.ok(c.growth > 0);
});

test('까마귀: 쫓지 않으면 작물을 먹고, 허수아비 근처는 안전', () => {
  const s = fresh();
  rich(s, 10);
  calm(s);
  s.time = DAY_LENGTH * 0.4;
  G.plant(s, C, C, 'carrot');
  G.tileAt(s, C, C).crop.growth = 0.6;
  s.crowTimer = 0;
  let ev = G.tick(s, 0.1);
  assert.ok(ev.some((e) => e.type === 'crow'));
  assert.ok(G.shooCrow(s, C, C).ok);
  assert.equal(s.stats.crows, 1);
  s.crowTimer = 0;
  G.tick(s, 0.1);
  ev = grow(s, 13);
  assert.ok(ev.some((e) => e.type === 'crowate'));
  assert.equal(G.tileAt(s, C, C).crop, null);

  G.plant(s, C, C, 'carrot');
  G.tileAt(s, C, C).crop.growth = 0.6;
  G.build(s, 7, 7, 'scarecrow');
  s.crowTimer = 0;
  G.tick(s, 0.1);
  assert.equal(s.crows.length, 0, '허수아비 범위 안은 까마귀가 오지 않음');
});

test('생산 사슬과 건물 업그레이드', () => {
  const s = fresh();
  rich(s);
  calm(s);
  for (const [t, x] of [
    ['coop', 7],
    ['barn', 8],
    ['windmill', 11],
    ['bakery', 12],
    ['dairy', 7],
  ]) {
    assert.ok(G.build(s, x, t === 'dairy' ? 8 : 7, t).ok, t);
  }
  s.inv.wheat = 30;
  grow(s, 70);
  const coop = G.buildingAt(s, 7, 7);
  assert.ok(coop.out.egg >= 3);
  G.collect(s, 7, 7);
  G.collect(s, 11, 7);
  G.collect(s, 8, 7);
  assert.ok(s.inv.egg > 0 && s.inv.flour > 0 && s.inv.milk > 0);
  const t0 = G.recipeTime(coop);
  assert.ok(G.upgradeBuilding(s, coop.uid).ok);
  assert.ok(G.recipeTime(coop) < t0);
  assert.equal(G.buildingCapacity(coop), BUILDINGS.coop.capacity + 2);
  G.upgradeBuilding(s, coop.uid);
  assert.equal(G.upgradeBuilding(s, coop.uid).ok, false, '최대 3단계');
  // 레시피 바꾸기: 진행 중 재료 돌려받기
  const dairy = G.buildingAt(s, 7, 8);
  s.inv.milk = 5;
  G.tick(s, 0.1);
  assert.equal(dairy.working, true);
  const milk = s.inv.milk;
  G.setRecipe(s, dairy.uid, 1);
  assert.equal(s.inv.milk, milk + 2);
});

test('창고 용량: 가득 차면 수확 불가, 확장하면 가능', () => {
  const s = fresh();
  calm(s);
  s.inv.wheat = s.storageCap;
  G.plant(s, C, C, 'carrot');
  grow(s, 30);
  assert.equal(G.harvest(s, C, C).ok, false);
  s.coins = 1e5;
  assert.ok(G.upgradeStorage(s).ok);
  assert.ok(G.harvest(s, C, C).ok);
});

test('시장: 많이 팔수록 값이 내려가고, 아름다움이 값을 올림', () => {
  const s = fresh();
  rich(s);
  s.hot = s.glut = null;
  const p0 = G.price(s, 'cheese');
  s.inv.cheese = 40;
  G.sell(s, 'cheese', 20);
  assert.ok(G.price(s, 'cheese') < p0);
  const before = G.price(s, 'bread');
  for (let i = 0; i < 6; i++) G.build(s, 7 + i, 12, 'fountain');
  assert.ok(G.beauty(s) >= 150);
  assert.ok(G.price(s, 'bread') > before);
  assert.ok(G.beautyBonus(s) <= 0.4);
});

test('땅 구매: 맞닿은 2×2만, 값은 점점 오름', () => {
  const s = fresh();
  s.coins = 1e5;
  assert.equal(G.canBuyPlot(s, 0, 0), false);
  assert.ok(G.canBuyPlot(s, 5, 8));
  const p1 = G.plotPrice(s);
  assert.ok(G.buyPlot(s, 5, 8).ok);
  assert.ok(G.plotPrice(s) > p1);
});

test('주문 · 특급 주문 만료 · 최대 개수', () => {
  const s = fresh();
  calm(s);
  s.inv.carrot = 10;
  const o = s.orders[0];
  assert.ok(G.fulfillOrder(s, o.id).ok);
  assert.equal(s.coins, 80 + o.reward);
  grow(s, 200, 1);
  assert.equal(s.orders.length, G.maxOrders(s));
  s.orders[0].expires = G.now(s) + 1;
  const ev = grow(s, 2, 0.5);
  assert.ok(ev.some((e) => e.type === 'orderexpired'));
});

test('화물선: 레벨 8부터 오고, 상자를 다 채우면 큰 보상', () => {
  const s = fresh();
  rich(s, 12);
  for (const t of ['coop', 'windmill']) G.build(s, t === 'coop' ? 7 : 8, 7, t);
  G.tick(s, 0.1);
  assert.ok(s.ship);
  for (const c of s.ship.crates) s.inv[c.item] += c.qty;
  const coins = s.coins;
  const n = s.ship.crates.length;
  let last;
  for (let i = 0; i < n; i++) last = G.fillCrate(s, i);
  assert.ok(last.events.some((e) => e.type === 'shipdone'));
  assert.ok(s.coins > coins);
  assert.equal(s.ship, null);
  assert.equal(s.stats.ships, 1);
});

test('축제: 레벨 5부터 계절마다 열리고, 다 내면 성공', () => {
  const s = fresh();
  rich(s, 6);
  G.tick(s, 0.1);
  const f = s.festival;
  assert.ok(f);
  for (const l of f.lines) s.inv[l.item] += l.qty;
  f.lines.forEach((_, i) => G.deliverFestival(s, i));
  assert.equal(f.complete, true);
  assert.equal(s.stats.festivals, 1);
});

test('업적: 달성하면 보상 받기, 두 번은 안 됨', () => {
  const s = fresh();
  s.stats.harvested = 10;
  assert.ok(G.claimableAchievements(s).some((a) => a.id === 'h1'));
  const coins = s.coins;
  assert.ok(G.claimAchievement(s, 'h1').ok);
  assert.equal(s.coins, coins + ACHIEVEMENTS.find((a) => a.id === 'h1').reward);
  assert.equal(G.claimAchievement(s, 'h1').ok, false);
});

test('주문 품목은 실제로 만들 수 있는 것만', () => {
  const s = fresh();
  const items = G.availableItems(s);
  assert.deepEqual(items.sort(), ['carrot', 'wheat']);
  rich(s, 6);
  G.build(s, 7, 7, 'coop');
  G.build(s, 8, 7, 'windmill');
  G.build(s, 11, 7, 'bakery');
  const more = G.availableItems(s);
  for (const k of ['egg', 'flour', 'bread']) assert.ok(more.includes(k), k);
  assert.ok(!more.includes('cake'), '설탕·우유 없이 케이크는 아님');
});

test('이전 저장(v1, 14×14) 불러오기: 가운데로 옮겨짐', () => {
  const tiles = Array.from({ length: 196 }, (_, i) => ({
    owned: i === 6 * 14 + 6,
    soil: i === 6 * 14 + 6,
    crop: i === 6 * 14 + 6 ? { id: 'carrot', growth: 0.5, watered: true } : null,
    building: null,
  }));
  tiles[4 * 14 + 4] = { owned: true, soil: false, crop: null, building: 7 };
  const v1 = {
    version: 1,
    coins: 500,
    xp: 130,
    level: 3,
    day: 2,
    time: 30,
    tiles,
    buildings: [{ uid: 7, type: 'coop', x: 4, z: 4, progress: 0, stored: 2, working: false }],
    inv: { carrot: 3, wheat: 1, strawberry: 0, pumpkin: 0, egg: 1, flour: 0, bread: 0 },
    orders: [],
    nextUid: 50,
    rng: 5,
    stats: { harvested: 20, sold: 5, ordersDone: 2, earned: 300 },
  };
  const s = G.deserialize(JSON.stringify(v1));
  assert.ok(s);
  assert.equal(s.version, 2);
  assert.equal(s.coins, 500);
  assert.equal(G.tileAt(s, 10, 10).crop.id, 'carrot');
  assert.equal(G.buildingAt(s, 8, 8).out.egg, 2);
  assert.ok(G.canBuyPlot(s, 6, 8) || G.canBuyPlot(s, 7, 8), '옮긴 땅도 2×2 구역에 맞음');
  assert.equal(s.inv.carrot, 3);
  assert.equal(s.stats.harvested, 20);
  // 다시 저장 → 불러오기
  assert.deepEqual(G.deserialize(G.serialize(s)), s);
});

test('저장 형식이 망가졌으면 무시', () => {
  assert.equal(G.deserialize('{"version":9}'), null);
  assert.equal(G.deserialize('망가진 데이터'), null);
});

test('밸런스: 씨앗값보다 수확 가치가 큼, 가공품은 재료보다 비쌈', () => {
  for (const c of Object.values(CROPS))
    assert.ok(c.yield * ITEMS[c.id].price * 0.7 > c.seedCost, c.id);
  for (const b of Object.values(BUILDINGS)) {
    for (const r of b.recipes) {
      const cost = Object.entries(r.inputs).reduce((n, [k, q]) => n + ITEMS[k].price * q, 0);
      if (r.output === 'fertilizer') continue;
      assert.ok(ITEMS[r.output].price * r.qty > cost, `${r.output}`);
    }
  }
  assert.ok(ITEM_ORDER.length >= 35);
});

test('모두 수확: 작물·건물 생산품을 한 번에, 자동 다시 심기', () => {
  const s = fresh();
  rich(s, 3); // 레벨 3: 벌레가 아직 안 생김
  calm(s);
  for (const [x, z] of [
    [C, C],
    [C + 1, C],
    [C, C + 1],
  ])
    G.plant(s, x, z, 'carrot');
  G.build(s, 7, 7, 'coop');
  grow(s, 30);
  assert.equal(G.readyCount(s), 4);
  const coins = s.coins;
  const r = G.harvestAll(s, true);
  assert.equal(r.crops, 3);
  assert.equal(r.buildings, 1);
  assert.equal(r.replanted, 3);
  assert.ok(s.inv.carrot >= 6 && s.inv.egg >= 1);
  assert.equal(G.tileAt(s, C, C).crop.growth, 0, '다시 심어짐');
  assert.equal(s.coins, coins - 3 * CROPS.carrot.seedCost);
  assert.equal(G.readyCount(s), 0);
});

test('모두 수확: 창고가 차면 멈춤', () => {
  const s = fresh();
  calm(s);
  G.plant(s, C, C, 'carrot');
  grow(s, 30);
  s.inv.wheat = s.storageCap;
  const r = G.harvestAll(s);
  assert.equal(r.full, true);
  assert.equal(r.crops, 0);
});
