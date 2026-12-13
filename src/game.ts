// 윤성이네 농장 게임 로직. DOM·Three.js와 무관한 순수 상태 + 함수라서 Node에서 그대로 테스트한다.

import {
  BUILDINGS,
  CROPS,
  DAY_LENGTH,
  GRID,
  ITEMS,
  ITEM_ORDER,
  LEVEL_XP,
  MAX_LEVEL,
  PLOT,
  START_COINS,
  START_MAX,
  START_MIN,
  VILLAGERS,
  WATER_SPEEDUP,
  type BuildingId,
  type CropId,
  type ItemId,
} from './data.ts';

export interface Crop {
  id: CropId;
  growth: number; // 0~1
  watered: boolean;
}

export interface Tile {
  owned: boolean;
  soil: boolean;
  crop: Crop | null;
  building: number | null; // Building.uid
}

export interface Building {
  uid: number;
  type: BuildingId;
  x: number;
  z: number;
  progress: number;
  stored: number;
  working: boolean;
}

export interface OrderLine {
  item: ItemId;
  qty: number;
}

export interface Order {
  id: number;
  villager: number;
  lines: OrderLine[];
  reward: number;
  xp: number;
}

export interface GameState {
  version: 1;
  coins: number;
  xp: number;
  level: number;
  day: number;
  time: number; // 하루 안의 경과 초
  tiles: Tile[];
  buildings: Building[];
  inv: Record<ItemId, number>;
  priceMult: Record<ItemId, number>;
  prevMult: Record<ItemId, number>;
  orders: Order[];
  nextOrderIn: number;
  nextUid: number;
  rng: number;
  stats: { harvested: number; sold: number; ordersDone: number; earned: number };
}

export type GameEvent =
  | { type: 'harvest'; x: number; z: number; item: ItemId; qty: number }
  | { type: 'collect'; x: number; z: number; item: ItemId; qty: number }
  | { type: 'produced'; uid: number }
  | { type: 'levelup'; level: number }
  | { type: 'newday'; day: number }
  | { type: 'neworder'; id: number }
  | { type: 'coins'; amount: number };

export type Result = { ok: true; events: GameEvent[] } | { ok: false; reason: string };

const ok = (events: GameEvent[] = []): Result => ({ ok: true, events });
const fail = (reason: string): Result => ({ ok: false, reason });

// ---------- 난수 (저장 가능한 상태) ----------

export function rand(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const zeroItems = (v: number) =>
  Object.fromEntries(ITEM_ORDER.map((k) => [k, v])) as Record<ItemId, number>;

// ---------- 생성 ----------

export function newGame(seed = Date.now() >>> 0): GameState {
  const tiles: Tile[] = [];
  for (let z = 0; z < GRID; z++) {
    for (let x = 0; x < GRID; x++) {
      const owned = x >= START_MIN && x <= START_MAX && z >= START_MIN && z <= START_MAX;
      tiles.push({ owned, soil: false, crop: null, building: null });
    }
  }
  // 시작할 때 밭 4칸은 미리 갈아 둔다
  for (const [x, z] of [
    [6, 6],
    [7, 6],
    [6, 7],
    [7, 7],
  ]) {
    tiles[z * GRID + x].soil = true;
  }
  const s: GameState = {
    version: 1,
    coins: START_COINS,
    xp: 0,
    level: 1,
    day: 1,
    time: DAY_LENGTH * 0.3,
    tiles,
    buildings: [],
    inv: zeroItems(0),
    priceMult: zeroItems(1),
    prevMult: zeroItems(1),
    orders: [],
    nextOrderIn: 4,
    nextUid: 1,
    rng: seed,
    stats: { harvested: 0, sold: 0, ordersDone: 0, earned: 0 },
  };
  s.orders.push(makeOrder(s, [{ item: 'carrot', qty: 4 }]));
  return s;
}

export const inBounds = (x: number, z: number) => x >= 0 && z >= 0 && x < GRID && z < GRID;

export function tileAt(s: GameState, x: number, z: number): Tile | null {
  return inBounds(x, z) ? s.tiles[z * GRID + x] : null;
}

export function buildingAt(s: GameState, x: number, z: number): Building | null {
  const t = tileAt(s, x, z);
  return t?.building ? (s.buildings.find((b) => b.uid === t.building) ?? null) : null;
}

// ---------- 경험치 · 레벨 ----------

export function levelForXp(xp: number): number {
  let lv = 1;
  for (let i = 0; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) lv = i + 1;
  return Math.min(lv, MAX_LEVEL);
}

export function xpProgress(s: GameState): { cur: number; need: number; ratio: number } {
  if (s.level >= MAX_LEVEL) return { cur: 1, need: 1, ratio: 1 };
  const lo = LEVEL_XP[s.level - 1];
  const hi = LEVEL_XP[s.level];
  return { cur: s.xp - lo, need: hi - lo, ratio: (s.xp - lo) / (hi - lo) };
}

function addXp(s: GameState, amount: number, events: GameEvent[]): void {
  s.xp += amount;
  const lv = levelForXp(s.xp);
  while (s.level < lv) {
    s.level++;
    events.push({ type: 'levelup', level: s.level });
  }
}

function addCoins(s: GameState, amount: number, events: GameEvent[]): void {
  s.coins += amount;
  s.stats.earned += amount;
  events.push({ type: 'coins', amount });
}

// ---------- 땅 ----------

export function plotOrigin(x: number, z: number): [number, number] {
  return [Math.floor(x / PLOT) * PLOT, Math.floor(z / PLOT) * PLOT];
}

export function ownedCount(s: GameState): number {
  return s.tiles.filter((t) => t.owned).length;
}

export function plotPrice(s: GameState): number {
  const start = (START_MAX - START_MIN + 1) ** 2;
  const bought = (ownedCount(s) - start) / (PLOT * PLOT);
  return 50 + Math.round(bought) * 30;
}

/** 2×2 구역을 살 수 있는가: 아직 안 샀고, 가진 땅과 맞닿아 있어야 한다. */
export function canBuyPlot(s: GameState, x: number, z: number): boolean {
  const [ox, oz] = plotOrigin(x, z);
  let adjacent = false;
  for (let dz = 0; dz < PLOT; dz++) {
    for (let dx = 0; dx < PLOT; dx++) {
      const t = tileAt(s, ox + dx, oz + dz);
      if (!t || t.owned) return false;
      for (const [nx, nz] of [
        [ox + dx + 1, oz + dz],
        [ox + dx - 1, oz + dz],
        [ox + dx, oz + dz + 1],
        [ox + dx, oz + dz - 1],
      ]) {
        if (tileAt(s, nx, nz)?.owned) adjacent = true;
      }
    }
  }
  return adjacent;
}

export function buyPlot(s: GameState, x: number, z: number): Result {
  if (!canBuyPlot(s, x, z)) return fail('가진 땅과 맞닿은 구역만 살 수 있어요');
  const price = plotPrice(s);
  if (s.coins < price) return fail(`코인이 부족해요 (${price}코인 필요)`);
  s.coins -= price;
  const [ox, oz] = plotOrigin(x, z);
  for (let dz = 0; dz < PLOT; dz++)
    for (let dx = 0; dx < PLOT; dx++) s.tiles[(oz + dz) * GRID + ox + dx].owned = true;
  const events: GameEvent[] = [];
  addXp(s, 5, events);
  return ok(events);
}

// ---------- 밭 ----------

export function till(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.owned) return fail('내 땅이 아니에요');
  if (t.building) return fail('건물이 있어요');
  if (t.soil) return fail('이미 갈아 둔 밭이에요');
  t.soil = true;
  return ok();
}

export function plant(s: GameState, x: number, z: number, crop: CropId): Result {
  const t = tileAt(s, x, z);
  const def = CROPS[crop];
  if (!t?.owned) return fail('내 땅이 아니에요');
  if (!t.soil) return fail('먼저 밭을 갈아 주세요');
  if (t.crop) return fail('이미 작물이 자라고 있어요');
  if (s.level < def.unlockLevel)
    return fail(`${def.name}는 레벨 ${def.unlockLevel}부터 심을 수 있어요`);
  if (s.coins < def.seedCost) return fail('씨앗을 살 코인이 부족해요');
  s.coins -= def.seedCost;
  t.crop = { id: crop, growth: 0, watered: false };
  return ok();
}

export function water(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.crop) return fail('물을 줄 작물이 없어요');
  if (t.crop.growth >= 1) return fail('이미 다 자랐어요');
  if (t.crop.watered) return fail('이미 촉촉해요');
  t.crop.watered = true;
  return ok();
}

export function harvest(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.crop) return fail('수확할 작물이 없어요');
  if (t.crop.growth < 1) return fail('아직 자라는 중이에요');
  const def = CROPS[t.crop.id];
  t.crop = null;
  s.inv[def.id] += def.yield;
  s.stats.harvested += def.yield;
  const events: GameEvent[] = [{ type: 'harvest', x, z, item: def.id, qty: def.yield }];
  addXp(s, def.xp, events);
  return ok(events);
}

// ---------- 건물 ----------

export function build(s: GameState, x: number, z: number, type: BuildingId): Result {
  const t = tileAt(s, x, z);
  const def = BUILDINGS[type];
  if (!t?.owned) return fail('내 땅에만 지을 수 있어요');
  if (t.building || t.crop) return fail('빈 칸에만 지을 수 있어요');
  if (s.level < def.unlockLevel)
    return fail(`${def.name}은 레벨 ${def.unlockLevel}부터 지을 수 있어요`);
  if (s.coins < def.cost) return fail(`코인이 부족해요 (${def.cost}코인 필요)`);
  s.coins -= def.cost;
  const b: Building = { uid: s.nextUid++, type, x, z, progress: 0, stored: 0, working: false };
  s.buildings.push(b);
  t.building = b.uid;
  t.soil = false;
  const events: GameEvent[] = [];
  addXp(s, Math.round(def.cost / 10), events);
  return ok(events);
}

export function collect(s: GameState, x: number, z: number): Result {
  const b = buildingAt(s, x, z);
  const def = b ? BUILDINGS[b.type] : null;
  if (!b || !def?.recipe?.output) return fail('거둘 것이 없어요');
  if (b.stored <= 0) return fail(`${def.name}에서 아직 만드는 중이에요`);
  const qty = b.stored;
  const item = def.recipe.output;
  b.stored = 0;
  s.inv[item] += qty;
  const events: GameEvent[] = [{ type: 'collect', x, z, item, qty }];
  addXp(s, qty * (item === 'bread' ? 8 : item === 'flour' ? 4 : 2), events);
  return ok(events);
}

export function removeAt(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.owned) return fail('내 땅이 아니에요');
  if (t.building) {
    const b = buildingAt(s, x, z);
    if (b) {
      const refund = Math.floor(BUILDINGS[b.type].cost / 2);
      s.coins += refund;
      s.buildings = s.buildings.filter((q) => q.uid !== b.uid);
    }
    t.building = null;
    return ok();
  }
  if (t.crop) {
    t.crop = null;
    return ok();
  }
  if (t.soil) {
    t.soil = false;
    return ok();
  }
  return fail('치울 것이 없어요');
}

// ---------- 시장 ----------

export function price(s: GameState, item: ItemId): number {
  return Math.max(1, Math.round(ITEMS[item].basePrice * s.priceMult[item]));
}

export function sell(s: GameState, item: ItemId, qty: number): Result {
  const n = Math.min(qty, s.inv[item]);
  if (n <= 0) return fail('팔 물건이 없어요');
  s.inv[item] -= n;
  s.stats.sold += n;
  const events: GameEvent[] = [];
  addCoins(s, price(s, item) * n, events);
  return ok(events);
}

function updatePrices(s: GameState): void {
  for (const k of ITEM_ORDER) {
    s.prevMult[k] = s.priceMult[k];
    const drift = (rand(s) - 0.5) * 0.36;
    const pull = (1 - s.priceMult[k]) * 0.35; // 평균으로 돌아가려는 힘
    s.priceMult[k] = Math.min(1.4, Math.max(0.7, s.priceMult[k] + drift + pull));
  }
}

// ---------- 주문 ----------

export function availableItems(s: GameState): ItemId[] {
  const out: ItemId[] = (Object.keys(CROPS) as CropId[]).filter(
    (c) => CROPS[c].unlockLevel <= s.level,
  );
  const has = (t: BuildingId) => s.buildings.some((b) => b.type === t);
  if (has('coop')) out.push('egg');
  if (has('windmill')) out.push('flour');
  if (has('bakery') && has('windmill') && has('coop')) out.push('bread');
  return out;
}

function makeOrder(s: GameState, fixed?: OrderLine[]): Order {
  let lines = fixed;
  if (!lines) {
    const pool = availableItems(s);
    const count = pool.length > 2 && rand(s) < 0.45 ? 2 : 1;
    lines = [];
    for (let i = 0; i < count; i++) {
      const item = pool[Math.floor(rand(s) * pool.length)];
      if (lines.some((l) => l.item === item)) continue;
      const base = ITEMS[item].basePrice;
      const qty = Math.max(
        1,
        Math.round((3 + rand(s) * 5) * Math.min(1, 12 / base) + s.level * 0.4),
      );
      lines.push({ item, qty });
    }
  }
  const value = lines.reduce((sum, l) => sum + ITEMS[l.item].basePrice * l.qty, 0);
  return {
    id: s.nextUid++,
    villager: Math.floor(rand(s) * VILLAGERS.length),
    lines,
    reward: Math.round(value * 1.6 + 10),
    xp: Math.round(value / 3) + 5,
  };
}

export function canFulfill(s: GameState, o: Order): boolean {
  return o.lines.every((l) => s.inv[l.item] >= l.qty);
}

export function fulfillOrder(s: GameState, id: number): Result {
  const o = s.orders.find((q) => q.id === id);
  if (!o) return fail('없는 주문이에요');
  if (!canFulfill(s, o)) return fail('재료가 부족해요');
  for (const l of o.lines) s.inv[l.item] -= l.qty;
  s.orders = s.orders.filter((q) => q.id !== id);
  s.stats.ordersDone++;
  const events: GameEvent[] = [];
  addCoins(s, o.reward, events);
  addXp(s, o.xp, events);
  if (s.nextOrderIn > 8) s.nextOrderIn = 8;
  return ok(events);
}

export function discardOrder(s: GameState, id: number): Result {
  if (!s.orders.some((q) => q.id === id)) return fail('없는 주문이에요');
  s.orders = s.orders.filter((q) => q.id !== id);
  s.nextOrderIn = Math.max(s.nextOrderIn, 15);
  return ok();
}

// ---------- 시간 진행 ----------

export const MAX_ORDERS = 3;

export function isNight(s: GameState): boolean {
  const t = s.time / DAY_LENGTH;
  return t < 0.18 || t > 0.8;
}

export function tick(s: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  s.time += dt;
  while (s.time >= DAY_LENGTH) {
    s.time -= DAY_LENGTH;
    s.day++;
    updatePrices(s);
    events.push({ type: 'newday', day: s.day });
  }

  // 스프링클러: 주변 8칸 작물에 물
  for (const b of s.buildings) {
    if (b.type !== 'sprinkler') continue;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const c = tileAt(s, b.x + dx, b.z + dz)?.crop;
        if (c && c.growth < 1) c.watered = true;
      }
  }

  for (const t of s.tiles) {
    if (!t.crop || t.crop.growth >= 1) continue;
    const def = CROPS[t.crop.id];
    t.crop.growth = Math.min(
      1,
      t.crop.growth + (dt / def.growTime) * (t.crop.watered ? WATER_SPEEDUP : 1),
    );
  }

  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    const r = def.recipe;
    if (!r) continue;
    if (!b.working) {
      if (b.stored >= def.capacity) continue;
      const inputs = Object.entries(r.inputs) as [ItemId, number][];
      if (!inputs.every(([k, n]) => s.inv[k] >= n)) continue;
      for (const [k, n] of inputs) s.inv[k] -= n;
      b.working = true;
      b.progress = 0;
    }
    b.progress += dt;
    if (b.progress >= r.time) {
      b.working = false;
      b.progress = 0;
      b.stored++;
      events.push({ type: 'produced', uid: b.uid });
    }
  }

  if (s.orders.length < MAX_ORDERS) {
    s.nextOrderIn -= dt;
    if (s.nextOrderIn <= 0) {
      const o = makeOrder(s);
      s.orders.push(o);
      s.nextOrderIn = 20 + rand(s) * 15;
      events.push({ type: 'neworder', id: o.id });
    }
  }
  return events;
}

// ---------- 저장 ----------

export function serialize(s: GameState): string {
  return JSON.stringify(s);
}

export function deserialize(json: string): GameState | null {
  try {
    const s = JSON.parse(json) as GameState;
    if (s?.version !== 1 || !Array.isArray(s.tiles) || s.tiles.length !== GRID * GRID) return null;
    for (const k of ITEM_ORDER) {
      s.inv[k] ??= 0;
      s.priceMult[k] ??= 1;
      s.prevMult[k] ??= 1;
    }
    return s;
  } catch {
    return null;
  }
}
