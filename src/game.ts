// 윤성이네 농장 게임 규칙. DOM·Three.js와 무관한 순수 상태 + 함수라서 Node에서 그대로 테스트한다.

import {
  ACHIEVEMENTS,
  BEAUTY_MAX_BONUS,
  BEAUTY_PER_PERCENT,
  BUILDINGS,
  CROPS,
  CROP_ORDER,
  DAY_LENGTH,
  GRID,
  ITEMS,
  ITEM_ORDER,
  LEVEL_XP,
  MAX_LEVEL,
  PLOT,
  SEASONS,
  SEASON_DAYS,
  START_COINS,
  START_MAX,
  START_MIN,
  START_STORAGE,
  STORAGE_STEP,
  VILLAGERS,
  WATER_SPEEDUP,
  WEATHER_TABLE,
  type Achievement,
  type BuildingId,
  type CropId,
  type ItemId,
  type Season,
  type StatKey,
  type Weather,
} from './data.ts';

export interface Crop {
  id: CropId;
  growth: number; // 0~1
  watered: boolean;
  bug: boolean;
  withered: boolean;
}

export interface Tile {
  owned: boolean;
  soil: boolean;
  fert: boolean;
  crop: Crop | null;
  building: number | null; // Building.uid
}

export interface Building {
  uid: number;
  type: BuildingId;
  x: number;
  z: number;
  level: number;
  recipe: number;
  progress: number;
  working: boolean;
  out: Partial<Record<ItemId, number>>;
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
  /** 특급 주문: 이 절대 시각(초)까지 납품해야 한다. */
  expires?: number;
}

export interface Crate {
  item: ItemId;
  qty: number;
  filled: boolean;
}
export interface Ship {
  id: number;
  crates: Crate[];
  reward: number;
  xp: number;
  leaveAt: number;
}

export interface FestivalLine {
  item: ItemId;
  qty: number;
  done: number;
}
export interface Festival {
  season: Season;
  year: number;
  lines: FestivalLine[];
  reward: number;
  xp: number;
  complete: boolean;
}

export interface Crow {
  x: number;
  z: number;
  t: number;
}

export type Stats = Record<StatKey, number>;

// ---------- 군사 ----------
export interface Unit {
  id: number;
  side: 'pirate' | 'soldier';
  x: number;
  z: number;
  hp: number;
  max: number;
  atk: number;
  cd: number;
  state: 'walk' | 'siege' | 'flee' | 'guard';
  loot: number;
  /** 병사가 지키는 자리 */
  px: number;
  pz: number;
  /** 해적 선장 (3차 침략마다) */
  boss?: boolean;
}
export interface Raid {
  phase: 'coming' | 'fight';
  t: number;
  angle: number;
  lx: number;
  lz: number;
  wave: number;
  total: number;
  killed: number;
  lost: number;
}
export interface Army {
  wallHp: number;
  nextRaidAt: number;
  wave: number;
  raid: Raid | null;
  units: Unit[];
  nextId: number;
  cds: Record<number, number>;
}
export const newArmy = (): Army => ({
  wallHp: 0,
  nextRaidAt: 0,
  wave: 1,
  raid: null,
  units: [],
  nextId: 1,
  cds: {},
});

// ---------- 돌발 이벤트 ----------
export type FunKind = 'butterfly' | 'merchant' | 'rainbow' | 'stars';
export interface FunEvent {
  type: FunKind;
  start: number;
  end: number;
  item?: ItemId;
  seed: number;
  caught: boolean;
  got: number;
}
export interface Fun {
  nextAt: number;
  active: FunEvent | null;
  stars: { x: number; z: number; until: number }[];
  starTimer: number;
}
export const newFun = (): Fun => ({ nextAt: 0, active: null, stars: [], starTimer: 0 });

export interface GameState {
  version: 2;
  army: Army;
  fun: Fun;
  coins: number;
  xp: number;
  level: number;
  day: number;
  time: number;
  weather: Weather;
  forecast: Weather;
  tiles: Tile[];
  buildings: Building[];
  inv: Record<ItemId, number>;
  storageCap: number;
  priceMult: Record<ItemId, number>;
  prevMult: Record<ItemId, number>;
  soldToday: Record<ItemId, number>;
  hot: ItemId | null;
  glut: ItemId | null;
  orders: Order[];
  nextOrderIn: number;
  ship: Ship | null;
  nextShipAt: number;
  festival: Festival | null;
  crows: Crow[];
  crowTimer: number;
  achievements: Record<string, boolean>;
  codex: Partial<Record<ItemId, boolean>>;
  nextUid: number;
  rng: number;
  stats: Stats;
}

export type GameEvent =
  | {
      type: 'harvest';
      x: number;
      z: number;
      item: ItemId;
      qty: number;
      stars: number;
      golden: boolean;
    }
  | { type: 'collect'; x: number; z: number; items: [ItemId, number][] }
  | { type: 'produced'; uid: number }
  | { type: 'levelup'; level: number }
  | { type: 'newday'; day: number }
  | { type: 'newseason'; season: Season; withered: number }
  | { type: 'neworder'; id: number }
  | { type: 'orderexpired' }
  | { type: 'ship'; arrived: boolean }
  | { type: 'shipdone'; reward: number }
  | { type: 'festivaldone'; reward: number }
  | { type: 'crow'; x: number; z: number }
  | { type: 'crowate'; x: number; z: number }
  | { type: 'shoo'; x: number; z: number }
  | { type: 'bug'; x: number; z: number }
  | { type: 'achievement'; id: string }
  | { type: 'discover'; item: ItemId }
  | { type: 'coins'; amount: number }
  | { type: 'raidwarn'; angle: number; wave: number }
  | { type: 'raidstart'; count: number }
  | { type: 'raidend'; won: boolean; reward: number; lost: number; killed: number }
  | { type: 'arrow'; fx: number; fz: number; tx: number; tz: number; cannon: boolean }
  | { type: 'unitdown'; side: 'pirate' | 'soldier'; x: number; z: number; loot: number }
  | { type: 'loot'; x: number; z: number; amount: number }
  | { type: 'wallhit'; x: number; z: number }
  | { type: 'herohit'; x: number; z: number; count: number }
  | { type: 'funstart'; kind: FunKind; item?: ItemId }
  | { type: 'funend'; kind: FunKind; got: number }
  | { type: 'funcatch'; kind: FunKind; x: number; z: number; coins: number }
  | { type: 'starfall'; x: number; z: number }
  | { type: 'combo'; n: number; coins: number };

export type Result = { ok: true; events: GameEvent[] } | { ok: false; reason: string };

const ok = (events: GameEvent[] = []): Result => ({ ok: true, events });
const fail = (reason: string): Result => ({ ok: false, reason });
const emptyItems = (v: number) =>
  Object.fromEntries(ITEM_ORDER.map((k) => [k, v])) as Record<ItemId, number>;
const emptyStats = (): Stats => ({
  harvested: 0,
  sold: 0,
  ordersDone: 0,
  earned: 0,
  golden: 0,
  perfect: 0,
  crows: 0,
  bugs: 0,
  crafted: 0,
  ships: 0,
  festivals: 0,
  built: 0,
  raids: 0,
  pirates: 0,
});

// ---------- 난수 ----------
export function rand(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(s: GameState, arr: T[]): T => arr[Math.floor(rand(s) * arr.length)];

// ---------- 시간 · 계절 ----------
export const now = (s: GameState) => (s.day - 1) * DAY_LENGTH + s.time;
export const seasonOf = (day: number): Season => SEASONS[Math.floor((day - 1) / SEASON_DAYS) % 4];
export const season = (s: GameState) => seasonOf(s.day);
export const year = (s: GameState) => Math.floor((s.day - 1) / (SEASON_DAYS * 4)) + 1;
/** 계절 안의 날짜 (1~SEASON_DAYS). */
export const seasonDay = (s: GameState) => ((s.day - 1) % SEASON_DAYS) + 1;

function rollWeather(s: GameState, se: Season): Weather {
  let x = rand(s);
  for (const [w, p] of WEATHER_TABLE[se]) {
    if ((x -= p) <= 0) return w;
  }
  return WEATHER_TABLE[se][0][0];
}

export function isNight(s: GameState): boolean {
  const t = s.time / DAY_LENGTH;
  return t < 0.18 || t > 0.8;
}

// ---------- 생성 ----------
export function newGame(seed = Date.now() >>> 0): GameState {
  const tiles: Tile[] = [];
  for (let z = 0; z < GRID; z++) {
    for (let x = 0; x < GRID; x++) {
      const owned = x >= START_MIN && x <= START_MAX && z >= START_MIN && z <= START_MAX;
      tiles.push({ owned, soil: false, fert: false, crop: null, building: null });
    }
  }
  for (const [x, z] of [
    [9, 9],
    [10, 9],
    [9, 10],
    [10, 10],
  ]) {
    tiles[z * GRID + x].soil = true;
  }
  const s: GameState = {
    version: 2,
    army: newArmy(),
    fun: newFun(),
    coins: START_COINS,
    xp: 0,
    level: 1,
    day: 1,
    time: DAY_LENGTH * 0.3,
    weather: 'sunny',
    forecast: 'sunny',
    tiles,
    buildings: [],
    inv: emptyItems(0),
    storageCap: START_STORAGE,
    priceMult: emptyItems(1),
    prevMult: emptyItems(1),
    soldToday: emptyItems(0),
    hot: null,
    glut: null,
    orders: [],
    nextOrderIn: 4,
    ship: null,
    nextShipAt: 0,
    festival: null,
    crows: [],
    crowTimer: 60,
    achievements: {},
    codex: {},
    nextUid: 1,
    rng: seed,
    stats: emptyStats(),
  };
  s.forecast = rollWeather(s, 'spring');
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

// ---------- 영향 범위 ----------
export function effectRadius(b: Building): number {
  switch (b.type) {
    case 'sprinkler':
      return b.level;
    case 'scarecrow':
      return 1 + b.level;
    case 'greenhouse':
      return b.level >= 2 ? 2 : 1;
    case 'beehive':
      return 2;
    case 'lamp':
      return 2;
    default:
      return 0;
  }
}
export function coveredBy(s: GameState, x: number, z: number, type: BuildingId): boolean {
  return s.buildings.some(
    (b) => b.type === type && Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) <= effectRadius(b),
  );
}

/** 마을 밤 밝기 0~1: 가로등 하나에 10%씩. */
export function villageLight(s: GameState): number {
  return Math.min(1, s.buildings.filter((b) => b.type === 'lamp').length * 0.1);
}

/** 한 종류 건물의 영향 범위를 칸마다 표시한 지도 (틱마다 한 번 계산). */
export function coverageMap(s: GameState, type: BuildingId): Uint8Array | null {
  const list = s.buildings.filter((b) => b.type === type);
  if (!list.length) return null;
  const m = new Uint8Array(GRID * GRID);
  for (const b of list) {
    const r = effectRadius(b);
    for (let z = Math.max(0, b.z - r); z <= Math.min(GRID - 1, b.z + r); z++)
      for (let x = Math.max(0, b.x - r); x <= Math.min(GRID - 1, b.x + r); x++) m[z * GRID + x] = 1;
  }
  return m;
}

/** 이 칸에 이 작물이 지금 자랄 수 있는가 (계절 또는 온실). */
export function canGrowHere(s: GameState, x: number, z: number, id: CropId): boolean {
  return CROPS[id].seasons.includes(season(s)) || coveredBy(s, x, z, 'greenhouse');
}

// ---------- 경험치 · 레벨 · 코인 ----------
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
export function addXp(s: GameState, amount: number, events: GameEvent[]): void {
  s.xp += Math.round(amount);
  const lv = levelForXp(s.xp);
  while (s.level < lv) {
    s.level++;
    events.push({ type: 'levelup', level: s.level });
  }
}
export function addCoins(s: GameState, amount: number, events: GameEvent[]): void {
  s.coins += amount;
  s.stats.earned += amount;
  events.push({ type: 'coins', amount });
}

// ---------- 창고 ----------
export const storageUsed = (s: GameState) => ITEM_ORDER.reduce((n, k) => n + s.inv[k], 0);
export const storageFree = (s: GameState) => Math.max(0, s.storageCap - storageUsed(s));
export function storageUpgradeCost(s: GameState): number {
  const n = Math.round((s.storageCap - START_STORAGE) / STORAGE_STEP);
  return Math.round(150 * 1.55 ** n);
}
export function upgradeStorage(s: GameState): Result {
  const cost = storageUpgradeCost(s);
  if (s.coins < cost) return fail(`코인이 부족해요 (${cost}코인 필요)`);
  s.coins -= cost;
  s.storageCap += STORAGE_STEP;
  return ok();
}

function gain(s: GameState, item: ItemId, qty: number, events: GameEvent[]): void {
  s.inv[item] += qty;
  if (!s.codex[item]) {
    s.codex[item] = true;
    events.push({ type: 'discover', item });
  }
}

// ---------- 땅 ----------
export function plotOrigin(x: number, z: number): [number, number] {
  return [Math.floor(x / PLOT) * PLOT, Math.floor(z / PLOT) * PLOT];
}
export const ownedCount = (s: GameState) => s.tiles.filter((t) => t.owned).length;
export function plotPrice(s: GameState): number {
  const start = (START_MAX - START_MIN + 1) ** 2;
  const n = Math.round((ownedCount(s) - start) / (PLOT * PLOT));
  return 50 + n * 35 + n * n * 3;
}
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
  addXp(s, 5 + s.level, events);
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

export function plant(s: GameState, x: number, z: number, id: CropId): Result {
  const t = tileAt(s, x, z);
  const def = CROPS[id];
  if (!t?.owned) return fail('내 땅이 아니에요');
  if (t.crop) return fail('이미 작물이 있어요');
  if (s.level < def.unlockLevel)
    return fail(`${def.name}는 레벨 ${def.unlockLevel}부터 심을 수 있어요`);
  if (!canGrowHere(s, x, z, id))
    return fail(`${def.name}는 지금 계절에 심을 수 없어요 (온실 안은 가능)`);
  if (!t.soil) return fail('먼저 밭을 갈아 주세요');
  if (s.coins < def.seedCost) return fail('씨앗을 살 코인이 부족해요');
  s.coins -= def.seedCost;
  t.crop = { id, growth: 0, watered: false, bug: false, withered: false };
  return ok();
}

export function water(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.crop || t.crop.withered) return fail('물을 줄 작물이 없어요');
  if (t.crop.growth >= 1) return fail('이미 다 자랐어요');
  if (t.crop.watered) return fail('이미 촉촉해요');
  t.crop.watered = true;
  return ok();
}

export function fertilize(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.owned || !t.soil) return fail('갈아 둔 밭에만 비료를 줄 수 있어요');
  if (t.fert) return fail('이미 비료를 줬어요');
  if (s.inv.fertilizer < 1) return fail('비료가 없어요 (퇴비통에서 만들어요)');
  s.inv.fertilizer--;
  t.fert = true;
  return ok();
}

/** 수확 품질 확률. */
export function qualityOdds(
  s: GameState,
  t: Tile,
): { star3: number; star2: number; golden: number } {
  const f = t.fert ? 1 : 0;
  return {
    star3: 0.06 + f * 0.18 + Math.min(0.08, s.level * 0.002),
    star2: 0.24 + f * 0.16,
    golden: s.level >= 5 ? 0.012 + f * 0.02 : 0,
  };
}

export function harvest(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.crop) return fail('수확할 작물이 없어요');
  if (t.crop.withered) return fail('시든 작물이에요. 치워 주세요');
  if (t.crop.growth < 1) return fail('아직 자라는 중이에요');
  const def = CROPS[t.crop.id];
  const q = qualityOdds(s, t);
  const roll = rand(s);
  const stars = roll < q.star3 ? 3 : roll < q.star3 + q.star2 ? 2 : 1;
  const qty = def.yield + (stars - 1);
  const golden = rand(s) < q.golden;
  if (storageFree(s) < qty + (golden ? 1 : 0))
    return fail('창고가 가득 찼어요! 팔거나 창고를 넓혀요');
  const events: GameEvent[] = [];
  if (def.regrow)
    t.crop = { id: def.id, growth: def.regrow, watered: false, bug: false, withered: false };
  else t.crop = null;
  t.fert = false;
  gain(s, def.id, qty, events);
  s.stats.harvested += qty;
  if (stars === 3) s.stats.perfect++;
  if (golden) {
    gain(s, 'golden', 1, events);
    s.stats.golden++;
  }
  events.unshift({ type: 'harvest', x, z, item: def.id, qty, stars, golden });
  addXp(s, def.xp * (1 + (stars - 1) * 0.5) + (golden ? 20 : 0), events);
  return ok(events);
}

/** 수확 가능한 작물 수 + 거둘 것이 있는 건물 수. */
/** 연속 수확 콤보 보너스: 5콤보마다 코인·경험치. */
export function comboBonus(s: GameState, n: number): GameEvent[] {
  if (n < 5 || n % 5 !== 0) return [];
  const coins = Math.round(n * 2 + s.level);
  const events: GameEvent[] = [{ type: 'combo', n, coins }];
  addCoins(s, coins, events);
  addXp(s, n, events);
  return events;
}

export function readyCount(s: GameState): number {
  let n = 0;
  for (const t of s.tiles) if (t.crop && !t.crop.withered && !t.crop.bug && t.crop.growth >= 1) n++;
  for (const b of s.buildings) if (storedCount(b) > 0) n++;
  return n;
}

export interface HarvestAllResult {
  events: GameEvent[];
  crops: number;
  buildings: number;
  replanted: number;
  full: boolean;
}

/** 다 자란 작물을 모두 수확하고 건물 생산품을 모두 거둔다. replant면 같은 작물을 다시 심는다. */
export function harvestAll(s: GameState, replant = false): HarvestAllResult {
  const out: HarvestAllResult = { events: [], crops: 0, buildings: 0, replanted: 0, full: false };
  for (let i = 0; i < s.tiles.length; i++) {
    const t = s.tiles[i];
    if (!t.crop || t.crop.withered || t.crop.bug || t.crop.growth < 1) continue;
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    const id = t.crop.id;
    const r = harvest(s, x, z);
    if (!r.ok) {
      out.full = true;
      break;
    }
    out.crops++;
    out.events.push(...r.events);
    if (replant && !t.crop && plant(s, x, z, id).ok) out.replanted++;
  }
  for (const b of s.buildings) {
    if (storedCount(b) <= 0) continue;
    const r = collect(s, b.x, b.z);
    if (!r.ok) {
      out.full = true;
      break;
    }
    out.buildings++;
    out.events.push(...r.events);
  }
  return out;
}

export function removeBug(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.crop?.bug) return fail('벌레가 없어요');
  t.crop.bug = false;
  s.stats.bugs++;
  const events: GameEvent[] = [];
  addXp(s, 3, events);
  return ok(events);
}

export function crowAt(s: GameState, x: number, z: number): Crow | null {
  return s.crows.find((c) => c.x === x && c.z === z) ?? null;
}
export function shooCrow(s: GameState, x: number, z: number): Result {
  if (!crowAt(s, x, z)) return fail('까마귀가 없어요');
  s.crows = s.crows.filter((c) => !(c.x === x && c.z === z));
  s.stats.crows++;
  const events: GameEvent[] = [{ type: 'shoo', x, z }];
  addXp(s, 3, events);
  return ok(events);
}

// ---------- 건물 ----------
export function buildingCapacity(b: Building): number {
  return BUILDINGS[b.type].capacity + (b.level - 1) * 2;
}
export function recipeTime(b: Building, i = b.recipe): number {
  const r = BUILDINGS[b.type].recipes[i];
  return r ? r.time * 0.8 ** (b.level - 1) : 0;
}
export const storedCount = (b: Building) => Object.values(b.out).reduce((n, v) => n + (v ?? 0), 0);

export function build(s: GameState, x: number, z: number, type: BuildingId): Result {
  const t = tileAt(s, x, z);
  const def = BUILDINGS[type];
  if (!t?.owned) return fail('내 땅에만 지을 수 있어요');
  if (t.building || t.crop) return fail('빈 칸에만 지을 수 있어요');
  if (s.level < def.unlockLevel)
    return fail(`${def.name}은 레벨 ${def.unlockLevel}부터 지을 수 있어요`);
  if (type === 'castle' && s.buildings.some((q) => q.type === 'castle'))
    return fail('성은 하나만 지을 수 있어요');
  if (
    (type === 'tower' || type === 'barracks' || type === 'cannon') &&
    !s.buildings.some((q) => q.type === 'castle')
  )
    return fail('먼저 성을 지어야 해요');
  if (s.coins < def.cost) return fail(`코인이 부족해요 (${def.cost}코인 필요)`);
  s.coins -= def.cost;
  const b: Building = {
    uid: s.nextUid++,
    type,
    x,
    z,
    level: 1,
    recipe: 0,
    progress: 0,
    working: false,
    out: {},
  };
  s.buildings.push(b);
  t.building = b.uid;
  t.soil = false;
  t.fert = false;
  s.stats.built++;
  const events: GameEvent[] = [];
  addXp(s, def.cost / 10, events);
  return ok(events);
}

export function upgradeBuilding(s: GameState, uid: number): Result {
  const b = s.buildings.find((q) => q.uid === uid);
  if (!b) return fail('없는 건물이에요');
  const def = BUILDINGS[b.type];
  const cost = def.upgrade[b.level - 1];
  if (!cost) return fail('더 이상 업그레이드할 수 없어요');
  if (s.coins < cost) return fail(`코인이 부족해요 (${cost}코인 필요)`);
  s.coins -= cost;
  b.level++;
  const events: GameEvent[] = [];
  addXp(s, cost / 8, events);
  return ok(events);
}

export function setRecipe(s: GameState, uid: number, i: number): Result {
  const b = s.buildings.find((q) => q.uid === uid);
  if (!b || !BUILDINGS[b.type].recipes[i]) return fail('없는 레시피예요');
  if (b.recipe === i) return ok();
  if (b.working) {
    // 진행 중이던 재료는 돌려준다
    const r = BUILDINGS[b.type].recipes[b.recipe];
    for (const [k, n] of Object.entries(r.inputs) as [ItemId, number][]) s.inv[k] += n;
  }
  b.recipe = i;
  b.working = false;
  b.progress = 0;
  return ok();
}

export function collect(s: GameState, x: number, z: number): Result {
  const b = buildingAt(s, x, z);
  if (!b || storedCount(b) <= 0) return fail('거둘 것이 없어요');
  let free = storageFree(s);
  if (free <= 0) return fail('창고가 가득 찼어요! 팔거나 창고를 넓혀요');
  const events: GameEvent[] = [];
  const got: [ItemId, number][] = [];
  let xp = 0;
  for (const [k, n] of Object.entries(b.out) as [ItemId, number][]) {
    const take = Math.min(n, free);
    if (take <= 0) continue;
    free -= take;
    b.out[k] = n - take;
    if (!b.out[k]) delete b.out[k];
    gain(s, k, take, events);
    got.push([k, take]);
    xp += take * Math.max(1, ITEMS[k].price / 9);
  }
  if (BUILDINGS[b.type].category === 'craft') s.stats.crafted += got.reduce((n, [, v]) => n + v, 0);
  events.unshift({ type: 'collect', x, z, items: got });
  addXp(s, xp, events);
  return ok(events);
}

export function removeAt(s: GameState, x: number, z: number): Result {
  const t = tileAt(s, x, z);
  if (!t?.owned) return fail('내 땅이 아니에요');
  if (t.building) {
    const b = buildingAt(s, x, z);
    if (b) {
      const def = BUILDINGS[b.type];
      const spent = def.cost + def.upgrade.slice(0, b.level - 1).reduce((a, c) => a + c, 0);
      s.coins += Math.floor(spent / 2);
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
    t.fert = false;
    return ok();
  }
  return fail('치울 것이 없어요');
}

// ---------- 아름다움 ----------
export function beauty(s: GameState): number {
  return s.buildings.reduce((n, b) => n + BUILDINGS[b.type].beauty, 0);
}
export function beautyBonus(s: GameState): number {
  return Math.min(BEAUTY_MAX_BONUS, Math.floor(beauty(s) / BEAUTY_PER_PERCENT) / 100);
}

// ---------- 시장 ----------
/** 한 개 가격 (오늘 판 개수 extra만큼 더 판 뒤의 값). */
/** 걷기 모드로 시장에 직접 가면 판매가 보너스 (저장하지 않는 일시 상태). */
let marketBonus = 0;
export function setMarketBonus(v: number): void {
  marketBonus = v;
}
export const getMarketBonus = () => marketBonus;

export function price(s: GameState, item: ItemId, extra = 0): number {
  let p = ITEMS[item].price * s.priceMult[item] * (1 + marketBonus);
  if (s.fun.active?.type === 'merchant' && s.fun.active.item === item) p *= 2;
  if (item === s.hot) p *= 1.7;
  if (item === s.glut) p *= 0.6;
  const def = CROPS[item as CropId];
  if (def && !def.seasons.includes(season(s))) p *= 1.3; // 제철이 아니면 귀하다
  p *= Math.max(0.5, 1 - 0.015 * (s.soldToday[item] + extra));
  p *= 1 + beautyBonus(s);
  return Math.max(1, Math.round(p));
}

export function sellValue(s: GameState, item: ItemId, qty: number): number {
  let total = 0;
  for (let i = 0; i < qty; i++) total += price(s, item, i);
  return total;
}

export function sell(s: GameState, item: ItemId, qty: number): Result {
  const n = Math.min(qty, s.inv[item]);
  if (n <= 0) return fail('팔 물건이 없어요');
  const total = sellValue(s, item, n);
  s.inv[item] -= n;
  s.soldToday[item] += n;
  s.stats.sold += n;
  const events: GameEvent[] = [];
  addCoins(s, total, events);
  return ok(events);
}

function newMarketDay(s: GameState): void {
  for (const k of ITEM_ORDER) {
    s.prevMult[k] = s.priceMult[k];
    const drift = (rand(s) - 0.5) * 0.4;
    const pull = (1 - s.priceMult[k]) * 0.35;
    s.priceMult[k] = Math.min(1.35, Math.max(0.7, s.priceMult[k] + drift + pull));
    s.soldToday[k] = 0;
  }
  const pool = availableItems(s).filter((k) => k !== 'fertilizer' && k !== 'golden');
  s.hot = pool.length ? pick(s, pool) : null;
  const rest = pool.filter((k) => k !== s.hot);
  s.glut = rest.length ? pick(s, rest) : null;
}

// ---------- 주문 ----------
export function availableItems(s: GameState): ItemId[] {
  const out = new Set<ItemId>();
  const gh = s.buildings.some((b) => b.type === 'greenhouse');
  for (const c of CROP_ORDER) {
    const def = CROPS[c];
    if (def.unlockLevel <= s.level && (def.seasons.includes(season(s)) || gh)) out.add(c);
  }
  const have = new Set(s.buildings.map((b) => b.type));
  // 재료를 모두 만들 수 있는 레시피의 결과물만 (두 번 반복해 연쇄 가공품까지)
  for (let pass = 0; pass < 3; pass++) {
    for (const type of have) {
      for (const r of BUILDINGS[type].recipes) {
        if (
          Object.keys(r.inputs).every(
            (k) => out.has(k as ItemId) || CROPS[k as CropId]?.unlockLevel <= s.level,
          )
        )
          out.add(r.output);
      }
    }
  }
  out.delete('fertilizer');
  return ITEM_ORDER.filter((k) => out.has(k));
}

export const maxOrders = (s: GameState) => 3 + (s.level >= 10 ? 1 : 0) + (s.level >= 25 ? 1 : 0);

function orderQty(s: GameState, item: ItemId): number {
  const p = ITEMS[item].price;
  const base = (2 + rand(s) * 4) * Math.min(2.2, 16 / p) * (1 + s.level / 25);
  return Math.max(1, Math.round(base));
}

function makeOrder(s: GameState, fixed?: OrderLine[]): Order {
  let lines = fixed;
  if (!lines) {
    const pool = availableItems(s);
    // 가공품을 조금 더 자주
    const weighted = pool.flatMap((k) => (ITEMS[k].kind === 'crop' ? [k] : [k, k]));
    const count = pool.length > 3 && rand(s) < 0.5 ? (s.level >= 12 && rand(s) < 0.4 ? 3 : 2) : 1;
    lines = [];
    for (let i = 0; i < count; i++) {
      const item = pick(s, weighted);
      if (lines.some((l) => l.item === item)) continue;
      lines.push({ item, qty: orderQty(s, item) });
    }
  }
  const value = lines.reduce((sum, l) => sum + ITEMS[l.item].price * l.qty, 0);
  const express = !fixed && s.level >= 6 && rand(s) < 0.2;
  return {
    id: s.nextUid++,
    villager: Math.floor(rand(s) * VILLAGERS.length),
    lines,
    reward: Math.round((value * 1.6 + 10) * (express ? 1.7 : 1)),
    xp: Math.round((value / 3 + 5) * (express ? 1.5 : 1)),
    expires: express ? now(s) + DAY_LENGTH * 1.2 : undefined,
  };
}

export function canFulfill(s: GameState, o: { lines: OrderLine[] }): boolean {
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

// ---------- 화물선 ----------
export const SHIP_LEVEL = 8;

function makeShip(s: GameState): Ship {
  const pool = availableItems(s).filter((k) => k !== 'golden');
  const n = 4 + Math.floor(rand(s) * 3);
  const crates: Crate[] = [];
  for (let i = 0; i < n; i++) {
    const item = pick(s, pool);
    crates.push({ item, qty: Math.max(1, Math.round(orderQty(s, item) * 0.8)), filled: false });
  }
  const value = crates.reduce((n2, c) => n2 + ITEMS[c.item].price * c.qty, 0);
  return {
    id: s.nextUid++,
    crates,
    reward: Math.round(value * 2.1 + 50),
    xp: Math.round(value / 2.2 + 20),
    leaveAt: now(s) + DAY_LENGTH * 1.6,
  };
}

export function fillCrate(s: GameState, i: number): Result {
  const ship = s.ship;
  const c = ship?.crates[i];
  if (!ship || !c) return fail('화물선이 없어요');
  if (c.filled) return fail('이미 채운 상자예요');
  if (s.inv[c.item] < c.qty) return fail('재료가 부족해요');
  s.inv[c.item] -= c.qty;
  c.filled = true;
  const events: GameEvent[] = [];
  addXp(s, ship.xp / ship.crates.length / 3, events);
  if (ship.crates.every((q) => q.filled)) {
    addCoins(s, ship.reward, events);
    addXp(s, ship.xp, events);
    s.stats.ships++;
    events.push({ type: 'shipdone', reward: ship.reward });
    s.ship = null;
    s.nextShipAt = now(s) + DAY_LENGTH * 1.5;
  }
  return ok(events);
}

// ---------- 축제 ----------
export const FESTIVAL_LEVEL = 5;
export const FESTIVAL_NAME: Record<Season, string> = {
  spring: '봄꽃 축제',
  summer: '한여름 장터',
  fall: '추수 감사제',
  winter: '눈꽃 축제',
};

function makeFestival(s: GameState): Festival {
  const pool = availableItems(s).filter((k) => k !== 'golden');
  const lines: FestivalLine[] = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const item = pick(s, pool);
    if (lines.some((l) => l.item === item)) continue;
    lines.push({ item, qty: Math.max(3, Math.round(orderQty(s, item) * 3)), done: 0 });
  }
  if (s.level >= 8) lines.push({ item: 'golden', qty: 1, done: 0 });
  const value = lines.reduce((n, l) => n + ITEMS[l.item].price * l.qty, 0);
  return {
    season: season(s),
    year: year(s),
    lines,
    reward: Math.round(value * 2.4 + 200),
    xp: Math.round(value / 2 + 50),
    complete: false,
  };
}

export function deliverFestival(s: GameState, i: number): Result {
  const f = s.festival;
  const l = f?.lines[i];
  if (!f || !l || f.complete) return fail('진행 중인 축제가 없어요');
  const n = Math.min(s.inv[l.item], l.qty - l.done);
  if (n <= 0) return fail(l.done >= l.qty ? '이미 다 냈어요' : '낼 물건이 없어요');
  s.inv[l.item] -= n;
  l.done += n;
  const events: GameEvent[] = [];
  if (f.lines.every((q) => q.done >= q.qty)) {
    f.complete = true;
    s.stats.festivals++;
    addCoins(s, f.reward, events);
    addXp(s, f.xp, events);
    events.push({ type: 'festivaldone', reward: f.reward });
  }
  return ok(events);
}

// ---------- 업적 · 도감 ----------
export function achievementProgress(s: GameState, a: Achievement): number {
  switch (a.stat) {
    case 'level':
      return s.level;
    case 'beauty':
      return beauty(s);
    case 'land':
      return ownedCount(s);
    case 'codex':
      return Object.values(s.codex).filter(Boolean).length;
    default:
      return s.stats[a.stat];
  }
}
export function claimAchievement(s: GameState, id: string): Result {
  const a = ACHIEVEMENTS.find((q) => q.id === id);
  if (!a) return fail('없는 업적이에요');
  if (s.achievements[id]) return fail('이미 받은 보상이에요');
  if (achievementProgress(s, a) < a.goal) return fail('아직 달성하지 못했어요');
  s.achievements[id] = true;
  const events: GameEvent[] = [];
  addCoins(s, a.reward, events);
  addXp(s, a.reward / 5, events);
  return ok(events);
}
export const claimableAchievements = (s: GameState) =>
  ACHIEVEMENTS.filter((a) => !s.achievements[a.id] && achievementProgress(s, a) >= a.goal);

// ---------- 시간 진행 ----------
function startDay(s: GameState, events: GameEvent[]): void {
  const prevSeason = seasonOf(s.day - 1);
  s.weather = s.forecast;
  s.forecast = rollWeather(s, seasonOf(s.day + 1));
  const se = season(s);
  if (s.day > 1 && se !== prevSeason) {
    if (se === 'winter') s.weather = s.weather === 'heat' ? 'snow' : s.weather;
    let withered = 0;
    for (let i = 0; i < s.tiles.length; i++) {
      const t = s.tiles[i];
      if (
        t.crop &&
        !t.crop.withered &&
        !canGrowHere(s, i % GRID, Math.floor(i / GRID), t.crop.id)
      ) {
        t.crop.withered = true;
        withered++;
      }
    }
    s.festival = null;
    events.push({ type: 'newseason', season: se, withered });
  }
  if (!s.festival && s.level >= FESTIVAL_LEVEL) s.festival = makeFestival(s);
  newMarketDay(s);
}

export function tick(s: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  const before = s.time;
  s.time += dt;
  while (s.time >= DAY_LENGTH) {
    s.time -= DAY_LENGTH;
    s.day++;
    startDay(s, events);
    events.push({ type: 'newday', day: s.day });
  }
  const w = s.weather;
  const rainy = w === 'rain' || w === 'storm';
  // 폭염: 한낮이 되면 땅이 마른다
  if (w === 'heat' && before < DAY_LENGTH * 0.5 && s.time >= DAY_LENGTH * 0.5) {
    for (const t of s.tiles) if (t.crop) t.crop.watered = false;
  }

  for (const b of s.buildings) {
    if (b.type !== 'sprinkler') continue;
    const r = effectRadius(b);
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        const c = tileAt(s, b.x + dx, b.z + dz)?.crop;
        if (c && c.growth < 1) c.watered = true;
      }
  }

  const bugChance = s.level >= 4 ? dt * 0.0012 : 0;
  const gh = coverageMap(s, 'greenhouse');
  const bee = coverageMap(s, 'beehive');
  const scare = coverageMap(s, 'scarecrow');
  // 밤에 가로등 불빛이 닿는 곳: 벌레·까마귀가 오지 않고 조금 더 빨리 자란다
  const lit = isNight(s) ? coverageMap(s, 'lamp') : null;
  for (let i = 0; i < s.tiles.length; i++) {
    const t = s.tiles[i];
    const c = t.crop;
    if (!c || c.withered || c.growth >= 1) continue;
    if (rainy) c.watered = true;
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    const inGh = !!gh?.[i];
    if (!inGh && !lit?.[i] && !c.bug && rand(s) < bugChance) {
      c.bug = true;
      events.push({ type: 'bug', x, z });
    }
    if (c.bug) continue;
    const def = CROPS[c.id];
    let k = c.watered ? WATER_SPEEDUP : 1;
    if (!inGh) {
      if (w === 'heat' && !c.watered) k *= 0.6;
      if (w === 'storm') k *= 0.85;
      if (w === 'snow' && !def.seasons.includes('winter')) k = 0;
    } else k *= 1.1;
    if (t.fert) k *= 1.25;
    if (bee?.[i]) k *= 1.15;
    if (s.fun.active?.type === 'rainbow') k *= 2;
    if (lit?.[i]) k *= 1.2;
    c.growth = Math.min(1, c.growth + (dt / def.growTime) * k);
  }

  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    const r = def.recipes[b.recipe];
    if (!r) continue;
    if (!b.working) {
      if (storedCount(b) + r.qty > buildingCapacity(b)) continue;
      const inputs = Object.entries(r.inputs) as [ItemId, number][];
      if (!inputs.every(([k, n]) => s.inv[k] >= n)) continue;
      for (const [k, n] of inputs) s.inv[k] -= n;
      b.working = true;
      b.progress = 0;
    }
    b.progress += dt;
    if (b.progress >= recipeTime(b)) {
      b.working = false;
      b.progress = 0;
      b.out[r.output] = (b.out[r.output] ?? 0) + r.qty;
      events.push({ type: 'produced', uid: b.uid });
    }
  }

  // 까마귀
  const t01 = s.time / DAY_LENGTH;
  if (s.level >= 3 && w !== 'storm' && t01 > 0.25 && t01 < 0.75) {
    s.crowTimer -= dt;
    if (s.crowTimer <= 0) {
      s.crowTimer = 30 + rand(s) * 40;
      const targets: number[] = [];
      s.tiles.forEach((t, i) => {
        const x = i % GRID;
        const z = Math.floor(i / GRID);
        if (
          t.crop &&
          !t.crop.withered &&
          t.crop.growth >= 0.3 &&
          !scare?.[i] &&
          !gh?.[i] &&
          !lit?.[i] &&
          !crowAt(s, x, z)
        )
          targets.push(i);
      });
      if (targets.length) {
        const i = pick(s, targets);
        const c = { x: i % GRID, z: Math.floor(i / GRID), t: 12 };
        s.crows.push(c);
        events.push({ type: 'crow', x: c.x, z: c.z });
      }
    }
  }
  for (const c of s.crows) c.t -= dt;
  for (const c of s.crows.filter((q) => q.t <= 0)) {
    const t = tileAt(s, c.x, c.z);
    if (t?.crop) {
      t.crop = null;
      events.push({ type: 'crowate', x: c.x, z: c.z });
    }
  }
  s.crows = s.crows.filter((q) => q.t > 0);

  // 주문
  const tNow = now(s);
  const expired = s.orders.filter((o) => o.expires && o.expires < tNow);
  if (expired.length) {
    s.orders = s.orders.filter((o) => !expired.includes(o));
    events.push({ type: 'orderexpired' });
  }
  if (s.orders.length < maxOrders(s)) {
    s.nextOrderIn -= dt;
    if (s.nextOrderIn <= 0) {
      const o = makeOrder(s);
      s.orders.push(o);
      s.nextOrderIn = 18 + rand(s) * 14;
      events.push({ type: 'neworder', id: o.id });
    }
  }

  // 화물선
  if (s.level >= SHIP_LEVEL) {
    if (!s.ship && tNow >= s.nextShipAt) {
      s.ship = makeShip(s);
      events.push({ type: 'ship', arrived: true });
    } else if (s.ship && tNow >= s.ship.leaveAt) {
      const filled = s.ship.crates.filter((c) => c.filled).length;
      if (filled)
        addCoins(s, Math.round((s.ship.reward * filled * 0.5) / s.ship.crates.length), events);
      s.ship = null;
      s.nextShipAt = tNow + DAY_LENGTH * 1.5;
      events.push({ type: 'ship', arrived: false });
    }
  }
  if (!s.festival && s.level >= FESTIVAL_LEVEL) s.festival = makeFestival(s);
  return events;
}

// ---------- 저장 ----------
export function serialize(s: GameState): string {
  return JSON.stringify(s);
}

interface V1Building {
  uid: number;
  type: BuildingId;
  x: number;
  z: number;
  progress: number;
  stored: number;
  working: boolean;
}

/** 이전 버전(14×14, 작물 4종) 저장을 새 형식으로 옮긴다. */
function migrateV1(old: Record<string, unknown>): GameState {
  const OLD = 14;
  const off = 4; // 2×2 구역 경계가 어긋나지 않도록 짝수만큼 옮긴다
  const fresh = newGame((old.rng as number) ?? 1);
  const oldTiles = old.tiles as {
    owned: boolean;
    soil: boolean;
    crop: { id: CropId; growth: number; watered: boolean } | null;
    building: number | null;
  }[];
  oldTiles.forEach((t, i) => {
    const x = (i % OLD) + off;
    const z = Math.floor(i / OLD) + off;
    fresh.tiles[z * GRID + x] = {
      owned: t.owned,
      soil: t.soil,
      fert: false,
      crop: t.crop ? { ...t.crop, bug: false, withered: false } : null,
      building: t.building,
    };
  });
  const outputs: Partial<Record<BuildingId, ItemId>> = {
    coop: 'egg',
    windmill: 'flour',
    bakery: 'bread',
  };
  fresh.buildings = ((old.buildings as V1Building[]) ?? []).map((b) => ({
    uid: b.uid,
    type: b.type,
    x: b.x + off,
    z: b.z + off,
    level: 1,
    recipe: 0,
    progress: b.progress,
    working: b.working,
    out: b.stored > 0 && outputs[b.type] ? { [outputs[b.type] as ItemId]: b.stored } : {},
  }));
  const s = fresh;
  s.coins = old.coins as number;
  s.xp = old.xp as number;
  s.level = levelForXp(s.xp);
  s.day = old.day as number;
  s.time = old.time as number;
  for (const k of ITEM_ORDER) s.inv[k] = (old.inv as Record<string, number>)?.[k] ?? 0;
  s.storageCap = Math.max(START_STORAGE, storageUsed(s) + 30);
  s.orders = ((old.orders as Order[]) ?? []).map((o) => ({ ...o }));
  s.nextUid = (old.nextUid as number) ?? 100;
  const st = old.stats as Partial<Stats> | undefined;
  s.stats = {
    ...emptyStats(),
    harvested: st?.harvested ?? 0,
    sold: st?.sold ?? 0,
    ordersDone: st?.ordersDone ?? 0,
    earned: st?.earned ?? 0,
  };
  for (const k of ITEM_ORDER) if (s.inv[k] > 0) s.codex[k] = true;
  s.weather = 'sunny';
  s.forecast = rollWeather(s, seasonOf(s.day + 1));
  if (s.level >= FESTIVAL_LEVEL) s.festival = makeFestival(s);
  if (s.level >= SHIP_LEVEL) s.nextShipAt = now(s) + 30;
  return s;
}

export function deserialize(json: string): GameState | null {
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (raw?.version === 1 && Array.isArray(raw.tiles) && raw.tiles.length === 14 * 14)
      return migrateV1(raw);
    const s = raw as unknown as GameState;
    if (s?.version !== 2 || !Array.isArray(s.tiles) || s.tiles.length !== GRID * GRID) return null;
    for (const k of ITEM_ORDER) {
      s.inv[k] ??= 0;
      s.priceMult[k] ??= 1;
      s.prevMult[k] ??= 1;
      s.soldToday[k] ??= 0;
    }
    s.stats = { ...emptyStats(), ...s.stats };
    s.army = { ...newArmy(), ...s.army };
    s.fun = { ...newFun(), ...s.fun };
    return s;
  } catch {
    return null;
  }
}
