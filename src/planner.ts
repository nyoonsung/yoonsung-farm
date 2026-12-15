// 로봇의 건설 계획 (순수 함수): "무엇을, 어디에, 언제 지을까" + "보기 좋게".
//
// ■ 설계도 (대칭)
//   농장 한가운데에 폭 2칸짜리 십자 돌길(x = 9·10, z = 9·10)을 낸다. 농가 앞길과 한 줄이다.
//   길 양쪽은 3×3칸 밭 구획이 좌우·상하로 거울처럼 놓이고, 구획 한가운데(1·4·7·12·15·18)에
//   스프링클러가 하나씩 들어가 구획 8칸을 빈틈없이 적신다.
//   건물은 땅 가장자리에 두되, 같은 종류는 가운데 길을 기준으로 거울 자리에 짝을 맞춰 짓는다.
//   가로등과 장식은 돌길을 따라 좌우 대칭으로 늘어선다. 땅도 거울 쪽 구역을 먼저 산다.
//
// ■ 생각하는 순서 (한 번에 하나씩)
//   1. 수비 — 다음 해적 무리를 막을 만큼 성벽 내구도·화력이 되는지 계산해서 모자라면 먼저 채운다.
//   2. 생산 사슬 — 주문에 필요한 가공품을 거꾸로 따라가 건물을 짓고 레시피를 맞춘다.
//   3. 스프링클러 — 설계도 자리에.
//   4. 정리 — 길 위의 밭·건물, 설계도에서 벗어난 스프링클러를 없애고(반값 돌려받음) 돌길을 깐다.
//   5. 퇴비통·가로등 → 6. 생산 업그레이드 → 7. 장식(판매가 보너스).

import {
  BEAUTY_PER_PERCENT,
  BUILDING_ORDER,
  BUILDINGS,
  CROPS,
  GRID,
  type BuildingId,
  type CropId,
  type ItemId,
} from './data.ts';
import * as G from './game.ts';
import * as M from './military.ts';

/** 이 물건을 만드는 건물과 레시피. */
const PRODUCER = new Map<ItemId, { type: BuildingId; recipe: number }>();
for (const id of BUILDING_ORDER)
  BUILDINGS[id].recipes.forEach((r, i) => {
    if (!PRODUCER.has(r.output)) PRODUCER.set(r.output, { type: id, recipe: i });
  });

// ---------- 설계도 ----------

const MID_A = GRID / 2 - 1; // 9
const MID_B = GRID / 2; // 10
/** 십자 돌길 자리. */
export const isPath = (x: number, z: number) =>
  x === MID_A || x === MID_B || z === MID_A || z === MID_B;
const SLOT_LINES = new Set([1, 4, 7, 12, 15, 18]);
/** 스프링클러 자리: 3×3 밭 구획의 한가운데 (길을 사이에 두고 좌우·상하 대칭). */
export const isSlot = (x: number, z: number) => SLOT_LINES.has(x) && SLOT_LINES.has(z);
/** 가운데 길을 기준으로 한 거울 자리 (좌우). */
export const mirrorX = (x: number) => GRID - 1 - x;
const MILITARY = new Set<BuildingId>(['castle', 'wall', 'tower', 'barracks', 'cannon']);

export interface Demand {
  crops: Map<CropId, number>;
  items: Set<ItemId>;
  producers: Map<BuildingId, Set<number>>;
}

export function demand(s: G.GameState): Demand {
  const out: Demand = { crops: new Map(), items: new Set(), producers: new Map() };
  const base = new Map<ItemId, number>();
  const add = (item: ItemId, n: number) => base.set(item, (base.get(item) ?? 0) + n);
  for (const o of s.orders) for (const l of o.lines) add(l.item, l.qty);
  for (const c of s.ship?.crates ?? []) if (!c.filled) add(c.item, c.qty);
  const f = s.festival;
  if (f && !f.complete) for (const l of f.lines) add(l.item, l.qty - l.done);
  const used = new Map<ItemId, number>();
  const expand = (item: ItemId, n: number, depth: number) => {
    out.items.add(item);
    const have = Math.max(0, s.inv[item] - (used.get(item) ?? 0));
    const take = Math.min(have, n);
    used.set(item, (used.get(item) ?? 0) + take);
    const left = n - take;
    if (left <= 0 || depth > 4) return;
    if (item in CROPS) {
      const id = item as CropId;
      out.crops.set(id, (out.crops.get(id) ?? 0) + left);
      return;
    }
    const p = PRODUCER.get(item);
    if (!p || s.level < BUILDINGS[p.type].unlockLevel) return;
    if (!out.producers.has(p.type)) out.producers.set(p.type, new Set());
    out.producers.get(p.type)?.add(p.recipe);
    const r = BUILDINGS[p.type].recipes[p.recipe];
    const times = Math.ceil(left / r.qty);
    for (const [k, q] of Object.entries(r.inputs) as [ItemId, number][])
      expand(k, q * times, depth + 1);
  };
  for (const [item, n] of base) expand(item, n, 0);
  return out;
}

// ---------- 자리 고르기 ----------

const owned = (s: G.GameState, x: number, z: number) => !!G.tileAt(s, x, z)?.owned;
const isEdge = (s: G.GameState, x: number, z: number) =>
  !owned(s, x + 1, z) || !owned(s, x - 1, z) || !owned(s, x, z + 1) || !owned(s, x, z - 1);
const besidePath = (x: number, z: number) =>
  !isPath(x, z) && (isPath(x + 1, z) || isPath(x - 1, z) || isPath(x, z + 1) || isPath(x, z - 1));

/**
 * home = 농가 쪽(북쪽) 가장자리, guard = 바다 쪽 가장자리(망루는 고르게 흩어서),
 * avenue = 돌길 옆 (가로등·장식).
 */
type SiteKind = 'home' | 'guard' | 'avenue';

function pickSite(
  s: G.GameState,
  kind: SiteKind,
  reserved: Set<number>,
  type: BuildingId,
): { x: number; z: number } | null {
  const sameType = s.buildings.filter((b) => b.type === type);
  const spreadFrom = s.buildings.filter(
    (b) => b.type === type || (type === 'tower' && b.type === 'castle'),
  );
  const cands: { x: number; z: number; i: number; score: number }[] = [];
  const consider = (strict: boolean) => {
    for (let i = 0; i < s.tiles.length; i++) {
      const t = s.tiles[i];
      if (!t.owned || t.building) continue;
      const x = i % GRID;
      const z = Math.floor(i / GRID);
      if (isSlot(x, z) || isPath(x, z)) continue;
      if (strict) {
        if (kind === 'avenue' ? !besidePath(x, z) : !isEdge(s, x, z)) continue;
      }
      const mid = (GRID - 1) / 2;
      let score =
        kind === 'home'
          ? z + Math.abs(x - mid) * 0.3
          : kind === 'guard'
            ? -z - Math.abs(x - mid) * 0.1
            : Math.abs(z - mid) * 0.5 + Math.abs(x - mid) * 0.5;
      // 대칭: 같은 종류가 거울 자리에 있으면 그 짝 자리를 크게 우대
      if (sameType.some((b) => mirrorX(b.x) === x && b.z === z)) score -= 100;
      // 망루·대포·가로등은 서로 멀리 흩어 놓아 땅 전체를 덮는다
      if ((type === 'tower' || type === 'cannon' || type === 'lamp') && spreadFrom.length) {
        const dmin = Math.min(...spreadFrom.map((b) => Math.hypot(b.x - x, b.z - z)));
        score -= dmin * 3;
      }
      cands.push({ x, z, i, score });
    }
  };
  consider(true);
  if (!cands.length) consider(false);
  cands.sort((a, b) => a.score - b.score);
  const free = cands.find((c) => !s.tiles[c.i].crop);
  // 가장 좋은 자리에 작물이 있으면 예약해 두고 거둔 뒤에 짓는다 (훨씬 나쁜 빈자리에 서두르지 않음)
  if (cands[0] && s.tiles[cands[0].i].crop && (!free || free.score > cands[0].score + 3)) {
    reserved.add(cands[0].i);
    return null;
  }
  if (free) {
    reserved.delete(free.i);
    return free;
  }
  return null;
}

// ---------- 수비 계산 ----------

/** 지금 수비가 다음 해적 무리에 비해 얼마나 되나. */
export function defenseCheck(s: G.GameState): {
  wallNeed: number;
  wallHave: number;
  dpsNeed: number;
  dpsHave: number;
} {
  const st = M.raidStrength(s.army.wave, s.level);
  const total = st.count + (M.isBossWave(s.army.wave) ? 5 : 0); // 선장은 체력 5배
  let dps = 0;
  for (const b of s.buildings) {
    const t = M.towerStats(b);
    if (t) dps += (t.dmg / t.cd) * (t.splash ? 2 : 1);
  }
  dps += M.soldierCount(s) * ((8 + s.level * 0.4) / 0.8) * 0.6;
  return {
    // 무리 전체가 약 20초 동안 성벽을 두드려도 버티게
    wallNeed: Math.round(st.count * st.atk * 20),
    wallHave: M.wallMax(s),
    // 약 30초 안에 무리 전체를 쓰러뜨릴 화력
    dpsNeed: Math.round((total * st.hp) / 30),
    dpsHave: Math.round(dps),
  };
}

// ---------- 계획 ----------

export interface PlanStep {
  events: G.GameEvent[];
  said?: string;
  built?: { x: number; z: number; type: BuildingId };
  removed?: { x: number; z: number };
}

/** 씨앗값으로 남겨 두는 돈. */
export const reserveCoins = (s: G.GameState) => 250 + s.level * 30;

export function tuneRecipes(s: G.GameState, d: Demand): void {
  for (const b of s.buildings) {
    const recipes = BUILDINGS[b.type].recipes;
    if (recipes.length < 2 || b.working) continue;
    const want = d.producers.get(b.type);
    let pick = -1;
    if (want?.size) {
      const same = s.buildings.filter((q) => q.type === b.type);
      const list = [...want];
      pick = list[same.indexOf(b) % list.length];
    } else {
      let best = -1;
      recipes.forEach((r, i) => {
        const can = (Object.entries(r.inputs) as [ItemId, number][]).every(
          ([k, n]) => s.inv[k] >= n,
        );
        if (!can) return;
        const v = G.price(s, r.output) * r.qty;
        if (v > best) [best, pick] = [v, i];
      });
    }
    if (pick >= 0 && pick !== b.recipe) G.setRecipe(s, b.uid, pick);
  }
}

/** 한 번에 하나만 짓거나 · 업그레이드하거나 · 없앤다. 할 게 없으면 null. */
export function planBuild(s: G.GameState, reserved: Set<number>, d = demand(s)): PlanStep | null {
  const reserve = reserveCoins(s);
  const count = (type: BuildingId) => s.buildings.filter((b) => b.type === type).length;
  const unlocked = (type: BuildingId) => s.level >= BUILDINGS[type].unlockLevel;
  const afford = (cost: number, margin = 1) => s.coins >= cost * margin + reserve;
  const land = G.ownedCount(s);
  // 밭을 지키는 칸 예산: 일반 건물은 땅의 18%, 군사 시설은 따로 12% (스프링클러·돌길 제외)
  const civil = s.buildings.filter(
    (b) => !MILITARY.has(b.type) && b.type !== 'sprinkler' && b.type !== 'path',
  ).length;
  const military = s.buildings.filter((b) => MILITARY.has(b.type)).length;
  const civilBudget = Math.floor(land * 0.18);
  const militaryBudget = Math.max(6, Math.floor(land * 0.12));
  const build = (
    type: BuildingId,
    kind: SiteKind,
    why: string,
    margin = 1,
    extra = 0,
  ): PlanStep | null => {
    if (!unlocked(type) || !afford(BUILDINGS[type].cost, margin)) return null;
    if (MILITARY.has(type) ? military >= militaryBudget + extra : civil >= civilBudget + extra)
      return null;
    const site = pickSite(s, kind, reserved, type);
    if (!site) return null;
    const r = G.build(s, site.x, site.z, type);
    if (!r.ok) return null;
    return {
      events: r.events,
      said: `${BUILDINGS[type].name} 짓기 (${why})`,
      built: { ...site, type },
    };
  };
  const upgrade = (b: G.Building, why: string, margin: number): PlanStep | null => {
    const cost = BUILDINGS[b.type].upgrade[b.level - 1];
    if (!cost || !afford(cost, margin)) return null;
    const r = G.upgradeBuilding(s, b.uid);
    return r.ok
      ? { events: r.events, said: `${BUILDINGS[b.type].name} 업그레이드 (${why})` }
      : null;
  };
  const remove = (x: number, z: number, why: string): PlanStep | null => {
    const r = G.removeAt(s, x, z);
    return r.ok ? { events: r.events, said: why, removed: { x, z } } : null;
  };

  // 1) 수비: 모자라면 무엇보다 먼저
  if (s.level >= M.RAID_LEVEL) {
    if (!M.hasCastle(s)) {
      const step = build('castle', 'guard', '해적 수비', 1, 2);
      if (step) return step;
    } else {
      const c = defenseCheck(s);
      if (c.wallHave < c.wallNeed) {
        // 성벽 새로 짓기 (칸 예산 안) → 성벽 업그레이드 → 성 업그레이드
        const step =
          build('wall', 'guard', '성벽 보강') ??
          s.buildings
            .filter((b) => b.type === 'wall' || b.type === 'castle')
            .sort((a, b) => a.level - b.level)
            .map((b) => upgrade(b, '성벽 보강', 1))
            .find(Boolean) ??
          null;
        if (step) return step;
      }
      if (c.dpsHave < c.dpsNeed) {
        const towersWanted = 2 + Math.floor(land / 40);
        const step =
          (count('tower') < towersWanted ? build('tower', 'guard', '화력 보강') : null) ??
          (unlocked('barracks') && count('barracks') === 0
            ? build('barracks', 'guard', '병사 모집')
            : null) ??
          (unlocked('cannon') && count('cannon') < 1 + Math.floor(land / 120)
            ? build('cannon', 'guard', '화력 보강')
            : null) ??
          s.buildings
            .filter((b) => ['tower', 'cannon', 'barracks', 'castle'].includes(b.type))
            .sort((a, b) => a.level - b.level)
            .map((b) => upgrade(b, '화력 보강', 1))
            .find(Boolean) ??
          null;
        if (step) return step;
      }
    }
  }

  // 2) 생산 사슬
  for (const type of d.producers.keys()) {
    if (count(type) > 0) continue;
    const step = build(type, 'home', '주문에 필요', 1, 4);
    if (step) return step;
  }
  if (unlocked('coop') && count('coop') === 0) {
    const step = build('coop', 'home', '달걀', 1, 2);
    if (step) return step;
  }

  // 3) 스프링클러: 설계도 자리 중 덮을 밭이 가장 많은 곳
  if (unlocked('sprinkler') && afford(BUILDINGS.sprinkler.cost)) {
    let best: { x: number; z: number; n: number } | null = null;
    for (let z = 0; z < GRID; z++)
      for (let x = 0; x < GRID; x++) {
        if (!isSlot(x, z)) continue;
        const t = G.tileAt(s, x, z);
        if (!t?.owned || t.building) continue;
        let n = 0;
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const q = G.tileAt(s, x + dx, z + dz);
            if ((dx || dz) && q?.owned && !q.building) n++;
          }
        if (n >= 4 && (!best || n > best.n)) best = { x, z, n };
      }
    if (best) {
      const i = best.z * GRID + best.x;
      if (s.tiles[i].crop) reserved.add(i);
      else {
        const r = G.build(s, best.x, best.z, 'sprinkler');
        if (r.ok)
          return {
            events: r.events,
            said: `스프링클러 짓기 (밭 ${best.n}칸)`,
            built: { x: best.x, z: best.z, type: 'sprinkler' },
          };
      }
    }
  }

  // 4) 정리: 설계도에 맞게 없애고 돌길 깔기
  for (let i = 0; i < s.tiles.length; i++) {
    const t = s.tiles[i];
    if (!t.owned) continue;
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    const b = t.building ? G.buildingAt(s, x, z) : null;
    if (isPath(x, z)) {
      // 길 위의 밭(작물 없을 때)·건물(성 빼고)은 치운다
      if (b && b.type !== 'path' && b.type !== 'castle') {
        const step = remove(x, z, `${BUILDINGS[b.type].name} 옮기려고 치우기 (길 자리)`);
        if (step) return step;
      } else if (!b && t.soil && !t.crop) {
        const step = remove(x, z, '길 자리의 밭 없애기');
        if (step) return step;
      }
    } else if (b?.type === 'sprinkler' && !isSlot(x, z)) {
      // 설계도에서 벗어난 스프링클러는 없애고 제자리에 새로 짓는다
      const step = remove(x, z, '스프링클러 자리 옮기기');
      if (step) return step;
    }
  }
  if (unlocked('path') && afford(BUILDINGS.path.cost * 4)) {
    // 농가 쪽(북쪽)에서 남쪽으로, 가운데부터 길을 깐다
    const spots: { x: number; z: number; d: number }[] = [];
    for (let i = 0; i < s.tiles.length; i++) {
      const t = s.tiles[i];
      const x = i % GRID;
      const z = Math.floor(i / GRID);
      if (t.owned && !t.building && !t.crop && !t.soil && isPath(x, z))
        spots.push({ x, z, d: Math.abs(x - 9.5) + Math.abs(z - 9.5) });
    }
    spots.sort((a, b) => a.d - b.d);
    if (spots[0]) {
      const r = G.build(s, spots[0].x, spots[0].z, 'path');
      if (r.ok)
        return {
          events: r.events,
          said: '돌길 깔기',
          built: { x: spots[0].x, z: spots[0].z, type: 'path' },
        };
    }
  }

  // 5) 퇴비통, 가로등 (돌길을 따라 좌우 대칭으로)
  if (unlocked('compost') && count('compost') === 0) {
    const step = build('compost', 'home', '비료 만들기', 1.5);
    if (step) return step;
  }
  if (unlocked('lamp') && count('lamp') < Math.ceil(land / 24)) {
    const step = build('lamp', 'avenue', '밤 성장 보너스', 2);
    if (step) return step;
  }

  // 6) 업그레이드: 필요한 생산 건물 (돈이 넉넉할 때)
  for (const b of s.buildings)
    if (d.producers.has(b.type)) {
      const step = upgrade(b, '생산 빨라짐', 3);
      if (step) return step;
    }

  // 7) 장식: 판매가 보너스가 가득 찰 때까지, 돌길 옆에 짝을 맞춰
  if (G.beauty(s) < 40 * BEAUTY_PER_PERCENT && civil < civilBudget * 0.75) {
    const decor = BUILDING_ORDER.filter(
      (id) => BUILDINGS[id].category === 'decor' && id !== 'lamp' && id !== 'path' && unlocked(id),
    ).sort((a, b) => BUILDINGS[b].beauty - BUILDINGS[a].beauty);
    // 짝이 없는 장식이 있으면 그 짝부터
    const lonely = decor.find((id) => count(id) % 2 === 1);
    for (const id of lonely ? [lonely, ...decor] : decor) {
      if (!afford(BUILDINGS[id].cost, 3)) continue;
      const step = build(id, 'avenue', '판매가 올리기', 3);
      if (step) return step;
      break;
    }
  }
  return null;
}

/** 땅 넓히기: 거울 쪽 구역이 이미 내 땅인 곳(대칭 맞추기) → 가운데에서 가까운 곳. */
export function pickPlot(s: G.GameState): [number, number] | null {
  let best: [number, number] | null = null;
  let bd = Infinity;
  for (let z = 0; z < GRID; z += 2)
    for (let x = 0; x < GRID; x += 2) {
      if (!G.canBuyPlot(s, x, z)) continue;
      const mirrorOwned = owned(s, mirrorX(x), z) && owned(s, mirrorX(x + 1), z);
      const d = Math.hypot(x + 1 - GRID / 2, z + 1 - GRID / 2) - (mirrorOwned ? 100 : 0);
      if (d < bd) [bd, best] = [d, [x, z]];
    }
  return best;
}
