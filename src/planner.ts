// 로봇의 건설 계획 (순수 함수): "무엇을, 어디에, 언제 지을까".
//
// 생각하는 순서 (돈이 가장 많이 남는 것부터):
// 1. 생산 사슬: 주문·화물선·축제에 필요한 가공품을 거꾸로 따라가 필요한 건물을 짓고
//    (빵 → 빵집 + 풍차 + 닭장, 밀·달걀까지), 건물 레시피도 필요한 쪽으로 바꾼다.
// 2. 스프링클러: 3칸 간격 격자 자리에 지어 밭 전체가 빈틈없이 물을 받게 한다 (자리 하나가 8칸을 맡음).
// 3. 수비 (레벨 6부터): 성 → 성벽 → 망루 → 병영 → 대포. 침략 단계가 오를수록 더 많이.
// 4. 퇴비통·가로등: 비료와 밤 성장 보너스.
// 5. 업그레이드: 잘 쓰이는 생산 건물·성·망루.
// 6. 장식: 아름다움이 판매가를 올리므로(최대 +40%), 칸 하나에 아름다움이 큰 것부터.
// 건물은 밭을 덜 먹도록 땅 가장자리에 짓고, 스프링클러 자리는 비워 둔다.
// 자리가 모두 작물로 차 있으면 한 칸을 "예약"해 두고, 로봇이 거둔 뒤 다시 심지 않게 한다.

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

/** 스프링클러 자리: 3칸 간격 격자 (한 자리가 둘레 8칸을 맡아 빈틈없이 덮는다). */
export const isSlot = (x: number, z: number) => x % 3 === 1 && z % 3 === 1;

export interface Demand {
  /** 심어야 할 작물 수 (가공품 재료까지 거꾸로 따라간 값) */
  crops: Map<CropId, number>;
  /** 필요한 모든 물건 (팔지 말아야 할 것) */
  items: Set<ItemId>;
  /** 필요한 건물·레시피 */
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
  const used = new Map<ItemId, number>(); // 같은 재고를 두 번 세지 않게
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

type SiteKind = 'home' | 'guard' | 'slot';

/**
 * 지을 자리. home = 농가 쪽(북쪽) 가장자리, guard = 바다 쪽(남쪽) 가장자리, slot = 스프링클러 격자.
 * 빈 자리가 없으면 작물이 있는 가장 좋은 자리를 예약하고 null.
 */
function pickSite(
  s: G.GameState,
  kind: SiteKind,
  reserved: Set<number>,
): { x: number; z: number } | null {
  const cands: { x: number; z: number; i: number; score: number }[] = [];
  for (let i = 0; i < s.tiles.length; i++) {
    const t = s.tiles[i];
    if (!t.owned || t.building) continue;
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    if (kind === 'slot' ? !isSlot(x, z) : isSlot(x, z) || !isEdge(s, x, z)) continue;
    const mid = GRID / 2;
    const score =
      kind === 'home'
        ? z + Math.abs(x - mid) * 0.2
        : kind === 'guard'
          ? -z - Math.abs(x - mid) * 0.1
          : 0;
    cands.push({ x, z, i, score });
  }
  if (!cands.length && kind !== 'slot') {
    // 가장자리가 다 찼으면 격자 자리가 아닌 아무 빈 땅
    for (let i = 0; i < s.tiles.length; i++) {
      const t = s.tiles[i];
      const x = i % GRID;
      const z = Math.floor(i / GRID);
      if (t.owned && !t.building && !isSlot(x, z)) cands.push({ x, z, i, score: 99 });
    }
  }
  cands.sort((a, b) => a.score - b.score);
  const free = cands.find((c) => !s.tiles[c.i].crop);
  if (free) {
    reserved.delete(free.i);
    return free;
  }
  if (cands[0]) reserved.add(cands[0].i);
  return null;
}

// ---------- 계획 ----------

export interface PlanStep {
  events: G.GameEvent[];
  said?: string;
  built?: { x: number; z: number; type: BuildingId };
}

/** 쓸 수 있는 돈: 씨앗값으로 레벨에 맞게 남겨 둔다. */
export const reserveCoins = (s: G.GameState) => 250 + s.level * 30;

/** 건물마다 필요한 레시피로 바꾼다 (일하는 중이 아닐 때만). 돈 들지 않음. */
export function tuneRecipes(s: G.GameState, d: Demand): void {
  for (const b of s.buildings) {
    const recipes = BUILDINGS[b.type].recipes;
    if (recipes.length < 2 || b.working) continue;
    const want = d.producers.get(b.type);
    let pick = -1;
    if (want?.size) {
      // 같은 종류가 여러 채면 필요한 레시피를 골고루 나눠 맡긴다
      const same = s.buildings.filter((q) => q.type === b.type);
      const list = [...want];
      pick = list[same.indexOf(b) % list.length];
    } else {
      // 필요한 게 없으면 지금 재료로 만들 수 있는 가장 비싼 것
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

/** 한 번에 하나만 짓거나 업그레이드한다. 할 게 없으면 null. */
export function planBuild(s: G.GameState, reserved: Set<number>, d = demand(s)): PlanStep | null {
  const reserve = reserveCoins(s);
  const count = (type: BuildingId) => s.buildings.filter((b) => b.type === type).length;
  const unlocked = (type: BuildingId) => s.level >= BUILDINGS[type].unlockLevel;
  const afford = (cost: number, margin = 1) => s.coins >= cost * margin + reserve;
  // 밭을 지키기 위한 칸 예산: 스프링클러를 뺀 건물은 내 땅의 22%까지 (생산 사슬은 조금 넘어도 됨)
  const land = G.ownedCount(s);
  const used = s.buildings.filter((b) => b.type !== 'sprinkler').length;
  const budget = Math.floor(land * 0.22);
  const build = (
    type: BuildingId,
    kind: SiteKind,
    why: string,
    margin = 1,
    extra = 0,
  ): PlanStep | null => {
    if (!unlocked(type) || !afford(BUILDINGS[type].cost, margin)) return null;
    if (used >= budget + extra) return null;
    const site = pickSite(s, kind, reserved);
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

  // 1) 생산 사슬
  for (const type of d.producers.keys()) {
    if (count(type) > 0) continue;
    const step = build(type, 'home', '주문에 필요', 1, 4);
    if (step) return step;
  }
  if (unlocked('coop') && count('coop') === 0) {
    const step = build('coop', 'home', '달걀', 1, 2);
    if (step) return step;
  }

  // 2) 스프링클러: 덮지 못한 밭이 가장 많은 격자 자리
  if (unlocked('sprinkler') && afford(BUILDINGS.sprinkler.cost)) {
    let best: { x: number; z: number; n: number } | null = null;
    for (let z = 1; z < GRID; z += 3)
      for (let x = 1; x < GRID; x += 3) {
        const t = G.tileAt(s, x, z);
        if (!t?.owned || t.building) continue;
        let n = 0;
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const q = G.tileAt(s, x + dx, z + dz);
            if (
              (dx || dz) &&
              q?.owned &&
              !q.building &&
              !G.coveredBy(s, x + dx, z + dz, 'sprinkler')
            )
              n++;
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
            said: `스프링클러 짓기 (밭 ${best.n}칸 물 주기)`,
            built: { x: best.x, z: best.z, type: 'sprinkler' },
          };
      }
    }
  }

  // 3) 수비
  if (s.level >= M.RAID_LEVEL) {
    const wave = s.army.wave;
    if (!M.hasCastle(s)) {
      const step = build('castle', 'guard', '해적 수비', 1, 2);
      if (step) return step;
    } else {
      const st = M.raidStrength(wave, s.level);
      // 해적 무리가 약 25초 동안 두드려도 버틸 만큼 성벽
      // 땅이 좁을 땐 밭을 너무 먹지 않게 상한을 둔다
      const wallsWanted = Math.min(
        Math.floor(land / 16),
        Math.ceil(Math.max(0, st.count * st.atk * 25 - 150) / 80),
      );
      const towersWanted = unlocked('tower')
        ? Math.min(1 + Math.floor(land / 40), 2 + Math.floor(wave / 2))
        : 0;
      const plan: [BuildingId, number][] = [
        ['wall', Math.min(wallsWanted, 4)],
        ['tower', Math.min(towersWanted, 2)],
        ['barracks', unlocked('barracks') ? 1 : 0],
        ['wall', wallsWanted],
        ['tower', towersWanted],
        ['cannon', unlocked('cannon') ? Math.min(2, 1 + Math.floor(wave / 8)) : 0],
        ['barracks', unlocked('barracks') ? Math.min(3, 1 + Math.floor(wave / 6)) : 0],
      ];
      for (const [type, want] of plan)
        if (count(type) < want) {
          const step = build(type, 'guard', '해적 수비', type === 'wall' ? 1 : 1.3);
          if (step) return step;
          break; // 순서대로: 앞의 것을 못 지었으면 뒤로 넘어가지 않는다
        }
    }
  }

  // 4) 퇴비통 (비료 → 빨리 자라고 품질↑), 가로등 (밤에 성장 +20%, 벌레·까마귀 막기)
  if (unlocked('compost') && count('compost') === 0) {
    const step = build('compost', 'home', '비료 만들기', 1.5);
    if (step) return step;
  }
  if (unlocked('lamp') && count('lamp') < Math.ceil(G.ownedCount(s) / 24)) {
    const step = build('lamp', 'home', '밤 성장 보너스', 2);
    if (step) return step;
  }

  // 5) 업그레이드: 필요한 생산 건물 → 성 → 망루 (돈이 넉넉할 때)
  for (const b of s.buildings)
    if (d.producers.has(b.type)) {
      const step = upgrade(b, '생산 빨라짐', 3);
      if (step) return step;
    }
  if (s.level >= M.RAID_LEVEL && s.army.wave >= 3)
    for (const b of s.buildings)
      if (b.type === 'castle' || b.type === 'tower' || b.type === 'barracks') {
        const step = upgrade(b, '수비 강화', 4);
        if (step) return step;
      }

  // 6) 장식: 판매가 보너스가 가득 찰 때까지 (아름다움 200), 칸 하나에 가장 큰 것
  if (G.beauty(s) < 40 * BEAUTY_PER_PERCENT && used < budget * 0.75) {
    const decor = BUILDING_ORDER.filter(
      (id) => BUILDINGS[id].category === 'decor' && id !== 'lamp' && unlocked(id),
    ).sort((a, b) => BUILDINGS[b].beauty - BUILDINGS[a].beauty);
    for (const id of decor) {
      if (!afford(BUILDINGS[id].cost, 3)) continue;
      const step = build(id, 'home', '판매가 올리기', 3);
      if (step) return step;
      break;
    }
  }
  return null;
}
