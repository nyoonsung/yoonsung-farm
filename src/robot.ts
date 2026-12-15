// 자동 농사 로봇: 거의 모든 일을 스스로, 사람과 같은 속도로.
// - 주문·화물선·축제에 필요한 작물을 골라 심고, 물·비료 주고, 거두고, 납품하고, 남는 건 판다
// - 빈 땅을 갈아 밭으로 만들고(개간), 돈이 넉넉하면 옆 땅을 사서 넓히고, 창고도 늘린다
// - 까마귀·벌레·시든 작물을 처리하고, 건물 생산품을 거두고, 업적 보상을 받는다
// - 해적이 오면 레이저로 수비한다
// 화면에선 걷기 모드 주인공과 같은 속도로 걸어 다니며 한 칸씩 일하고,
// 자리를 비운 동안(창을 닫거나 다른 탭에 있을 때)의 일은 돌아왔을 때 runOffline으로 한꺼번에 처리한다
// (화면에서 일하는 양의 50%, 최대 12시간).

import {
  BUILDINGS,
  CROP_ORDER,
  CROPS,
  GRID,
  ITEM_ORDER,
  ITEMS,
  TILE,
  type CropId,
  type ItemId,
} from './data.ts';
import * as G from './game.ts';
import * as M from './military.ts';
import * as P from './planner.ts';

export type RobotAct =
  'shoo' | 'bug' | 'clear' | 'harvest' | 'collect' | 'plant' | 'water' | 'fert' | 'till';
export type RobotTask =
  | { kind: 'attack'; id: number }
  | { kind: 'tile'; act: RobotAct; x: number; z: number }
  | { kind: 'deliver' }
  | { kind: 'sell' }
  | { kind: 'chores' }
  | { kind: 'idle'; x: number; z: number };

export interface RobotStep {
  events: G.GameEvent[];
  /** 레이저를 쏜 대상 (장면 연출용) */
  shot?: { tx: number; tz: number };
  /** 새로 지은 건물 (장면 연출용) */
  built?: { x: number; z: number; type: string };
  /** 일한 칸들 (장면 연출용) */
  tiles?: { x: number; z: number }[];
  said?: string;
  /** 없앤 칸 (장면 연출용) */
  removed?: { x: number; z: number };
}

/** 자리 비운 동안 한 일 요약. */
export interface OfflineReport {
  seconds: number;
  harvested: number;
  planted: number;
  tilled: number;
  orders: number;
  pirates: number;
  plots: number;
  coins: number;
  levels: number;
  raidsWon: number;
  raidsLost: number;
  built: number;
}

/** 걷는 속도 (걷기 모드 주인공과 같음) */
const SPEED = 5.5;
const LASER_RANGE = 5;
/** 한 칸 일하는 데 걸리는 시간 (사람이 한 번 클릭하는 정도) */
export const WORK_TIME = 0.4;
/** 레이저 한 발 쏘는 간격 */
const SHOT_TIME = 0.5;
/** 자리 비운 동안의 효율 */
export const OFFLINE_EFFICIENCY = 0.5;
export const MAX_AWAY_SECONDS = 12 * 3600;
/** 화면에선 걷는 동안 다음 일 준비를 겹쳐 하므로, 자리 비운 계산을 화면과 맞추는 보정값 (시험으로 맞춤) */
const OFFLINE_CALIBRATION = 1.38;
const AREA = 0; // 한 번에 한 칸
const KEEP_COINS = 300; // 땅·창고 살 때 남겨 둘 돈
const tileWorld = (x: number, z: number) => ({
  x: (x - GRID / 2 + 0.5) * TILE,
  z: (z - GRID / 2 + 0.5) * TILE,
});
const SAID: Record<RobotAct, string> = {
  shoo: '까마귀 쫓기',
  bug: '벌레 잡기',
  harvest: '수확',
  clear: '시든 작물 치우기',
  collect: '생산품 거두기',
  plant: '씨앗 심기',
  water: '물 주기',
  fert: '비료 주기',
  till: '땅 개간',
};

export class Robot {
  x = 0;
  z = 3;
  task: RobotTask | null = null;
  enabled = true;
  doing = '쉬는 중';
  /** 지금까지 한 일 수 */
  count = { planted: 0, tilled: 0, actions: 0, built: 0 };
  private cd = 0;
  private sellCd = 0;
  private choresCd = 0;
  private budget = 0;
  /** 건물 지을 자리로 예약한 칸 (거둔 뒤 다시 심지 않는다) */
  readonly reserved = new Set<number>();
  private plan: CropId[] = [];
  private planAt = -1;

  // ---------- 무엇을 심을까 ----------

  /** 주문·화물선·축제에 필요한데 모자란 작물 수 (가공품 재료까지 거꾸로 따라감). */
  private shortage(s: G.GameState): Map<CropId, number> {
    const need = P.demand(s).crops;
    const growing = new Map<CropId, number>();
    for (const t of s.tiles)
      if (t.crop && !t.crop.withered) growing.set(t.crop.id, (growing.get(t.crop.id) ?? 0) + 1);
    const out = new Map<CropId, number>();
    for (const [id, n] of need) {
      const left = n - (growing.get(id) ?? 0) * CROPS[id].yield;
      if (left > 0) out.set(id, left);
    }
    return out;
  }

  /** 밭으로 쓰지 않고 비워 둘 칸인가 (설계도의 돌길, 스프링클러 자리, 건물 자리로 예약). */
  private keepFree(s: G.GameState, t: G.Tile, x: number, z: number): boolean {
    if (t.building) return false;
    if (P.isPath(x, z)) return true;
    if (this.reserved.has(z * GRID + x)) return true;
    return P.isSlot(x, z) && s.level >= BUILDINGS.sprinkler.unlockLevel;
  }

  /** 심을 작물 우선순위 (모자란 작물 → 시간당 이익 순). 게임 시간 1초에 한 번만 다시 계산. */
  private cropPlan(s: G.GameState): CropId[] {
    const t = Math.floor(G.now(s));
    if (t === this.planAt) return this.plan;
    this.planAt = t;
    const ok = (id: CropId) => s.level >= CROPS[id].unlockLevel;
    const short = [...this.shortage(s)]
      .filter(([id]) => ok(id))
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    // 효율 판단: 밭이 남아도는데 손이 모자라면(밭의 절반도 못 채움) 손 한 번에 가장 많이 버는 작물,
    // 밭이 모자라면 시간당 가장 많이 버는 작물. 다시 자라는 작물은 다시 심는 손이 안 든다.
    let plantable = 0;
    let growing = 0;
    s.tiles.forEach((tile, i) => {
      if (!tile.owned || tile.building || this.keepFree(s, tile, i % GRID, Math.floor(i / GRID)))
        return;
      plantable++;
      if (tile.crop && !tile.crop.withered) growing++;
    });
    const handShort = plantable > 0 && growing / plantable < 0.5;
    const v = (id: CropId) => {
      const c = CROPS[id];
      const profit = G.price(s, id) * c.yield - c.seedCost;
      if (handShort) return profit / (c.regrow ? 1 : 2);
      return profit / (c.regrow ? c.growTime * c.regrow : c.growTime);
    };
    const value = CROP_ORDER.filter(ok).sort((a, b) => v(b) - v(a));
    this.plan = [...short, ...value.filter((id) => !short.includes(id))];
    return this.plan;
  }

  private cropFor(s: G.GameState, x: number, z: number): CropId | null {
    for (const id of this.cropPlan(s))
      if (s.coins >= CROPS[id].seedCost && G.canGrowHere(s, x, z, id)) return id;
    return null;
  }

  // ---------- 할 일 판단 ----------

  private needs(s: G.GameState, act: RobotAct, t: G.Tile, x: number, z: number): boolean {
    switch (act) {
      case 'shoo':
        return !!G.crowAt(s, x, z);
      case 'bug':
        return !!t.crop?.bug;
      case 'harvest':
        return (
          !!t.crop && !t.crop.withered && !t.crop.bug && t.crop.growth >= 1 && G.storageFree(s) > 0
        );
      case 'clear':
        return !!t.crop?.withered;
      case 'collect': {
        const b = t.building ? G.buildingAt(s, x, z) : null;
        return !!b && G.storedCount(b) > 0 && G.storageFree(s) > 0;
      }
      case 'plant':
        return (
          t.soil && !t.crop && !t.building && !this.keepFree(s, t, x, z) && !!this.cropFor(s, x, z)
        );
      case 'water':
        return (
          !!t.crop &&
          !t.crop.watered &&
          !t.crop.withered &&
          t.crop.growth < 1 &&
          s.weather !== 'rain' &&
          s.weather !== 'storm'
        );
      case 'fert':
        return t.soil && !t.fert && s.inv.fertilizer > 0 && !!t.crop && t.crop.growth < 0.5;
      case 'till':
        return t.owned && !t.soil && !t.building && !t.crop && !this.keepFree(s, t, x, z);
    }
  }

  private doAct(s: G.GameState, act: RobotAct, x: number, z: number): G.Result {
    let r: G.Result;
    switch (act) {
      case 'shoo':
        return G.shooCrow(s, x, z);
      case 'bug':
        return G.removeBug(s, x, z);
      case 'harvest':
        return G.harvest(s, x, z);
      case 'clear':
        return G.removeAt(s, x, z);
      case 'collect':
        return G.collect(s, x, z);
      case 'plant': {
        const id = this.cropFor(s, x, z);
        if (!id) return { ok: false, reason: '' };
        r = G.plant(s, x, z, id);
        if (r.ok) this.count.planted++;
        return r;
      }
      case 'water':
        return G.water(s, x, z);
      case 'fert':
        return G.fertilize(s, x, z);
      case 'till':
        r = G.till(s, x, z);
        if (r.ok) this.count.tilled++;
        return r;
    }
  }

  private nearest(s: G.GameState, act: RobotAct): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bd = Infinity;
    for (let i = 0; i < s.tiles.length; i++) {
      const t = s.tiles[i];
      if (!t.owned) continue;
      const x = i % GRID;
      const z = Math.floor(i / GRID);
      const w = tileWorld(x, z);
      const d = Math.hypot(w.x - this.x, w.z - this.z);
      if (d < bd && this.needs(s, act, t, x, z)) [bd, best] = [d, { x, z }];
    }
    return best;
  }

  private canDeliver(s: G.GameState): boolean {
    const f = s.festival;
    return (
      s.orders.some((o) => G.canFulfill(s, o)) ||
      !!s.ship?.crates.some((c) => !c.filled && s.inv[c.item] >= c.qty) ||
      (!!f && !f.complete && f.lines.some((l) => l.done < l.qty && s.inv[l.item] > 0))
    );
  }

  /** 우선순위: 수비 → 까마귀·벌레 → 수확 → 납품 → 치우기·거두기 → 심기 → 개간 → 물·비료 → 잡무 → 팔기. */
  pick(s: G.GameState): RobotTask {
    const post = this.guardPost(s);
    if (post) {
      this.doing = '해적 상륙 지점에서 대기';
      return { kind: 'idle', ...post };
    }
    if (s.army.raid?.phase === 'fight') {
      let best: G.Unit | null = null;
      let bd = Infinity;
      for (const u of s.army.units) {
        if (u.side !== 'pirate') continue;
        // 성벽을 부수거나 코인을 훔쳐 달아나는 해적이 먼저
        const d =
          Math.hypot(u.x - this.x, u.z - this.z) -
          (u.state === 'siege' || u.state === 'flee' ? 8 : 0);
        if (d < bd) [bd, best] = [d, u];
      }
      if (best) return { kind: 'attack', id: best.id };
    }
    // 창고가 꽉 차면 무엇보다 먼저 판다 (안 그러면 수확도 못 한다)
    if (this.sellCd <= 0 && G.storageFree(s) < Math.max(3, s.storageCap * 0.05))
      return { kind: 'sell' };
    for (const act of ['shoo', 'bug', 'harvest'] as RobotAct[]) {
      const p = this.nearest(s, act);
      if (p) return { kind: 'tile', act, ...p };
    }
    if (this.canDeliver(s)) return { kind: 'deliver' };
    // 잡무(건설·땅·창고·업적)는 4초마다 한 번, 밭일보다 먼저 챙긴다
    if (this.choresCd <= 0) return { kind: 'chores' };
    // 개간은 한 번 하면 끝나므로 심기보다 먼저 (밭을 먼저 넓혀 놓아야 더 많이 거둔다)
    for (const act of ['clear', 'collect', 'till', 'plant', 'water', 'fert'] as RobotAct[]) {
      const p = this.nearest(s, act);
      if (p) return { kind: 'tile', act, ...p };
    }
    if (this.choresCd <= 0) return { kind: 'chores' };
    if (this.sellCd <= 0 && G.storageFree(s) < s.storageCap * 0.25) return { kind: 'sell' };
    const t = G.now(s);
    return { kind: 'idle', x: Math.sin(t * 0.15) * 7, z: Math.cos(t * 0.11) * 7 };
  }

  /** 해적선이 다가오는 동안 상륙 지점 쪽 땅 가장자리로 미리 가서 기다린다. */
  private guardPost(s: G.GameState): { x: number; z: number } | null {
    const r = s.army.raid;
    if (r?.phase !== 'coming') return null;
    const b = M.ownedBox(s);
    return { x: Math.min(b.x1, Math.max(b.x0, r.lx)), z: Math.min(b.z1, Math.max(b.z0, r.lz)) };
  }

  // ---------- 실행 ----------

  /** 목표 칸과 주변 3×3칸에서 같은 일을 한꺼번에. */
  private areaWork(s: G.GameState, act: RobotAct, cx: number, cz: number): RobotStep {
    const events: G.GameEvent[] = [];
    const tiles: { x: number; z: number }[] = [];
    for (let dz = -AREA; dz <= AREA; dz++)
      for (let dx = -AREA; dx <= AREA; dx++) {
        const x = cx + dx;
        const z = cz + dz;
        const t = G.tileAt(s, x, z);
        if (!t?.owned || !this.needs(s, act, t, x, z)) continue;
        const r = this.doAct(s, act, x, z);
        if (r.ok) {
          this.count.actions++;
          events.push(...r.events);
          tiles.push({ x, z });
        }
      }
    return { events, tiles, said: tiles.length ? SAID[act] : undefined };
  }

  private deliver(s: G.GameState): G.GameEvent[] {
    const events: G.GameEvent[] = [];
    for (const o of [...s.orders])
      if (G.canFulfill(s, o)) {
        const r = G.fulfillOrder(s, o.id);
        if (r.ok) events.push(...r.events);
      }
    s.ship?.crates.forEach((c, i) => {
      if (!c.filled && s.inv[c.item] >= c.qty) {
        const r = G.fillCrate(s, i);
        if (r.ok) events.push(...r.events);
      }
    });
    const f = s.festival;
    f?.lines.forEach((l, i) => {
      if (!f.complete && l.done < l.qty && s.inv[l.item] > 0) {
        const r = G.deliverFestival(s, i);
        if (r.ok) events.push(...r.events);
      }
    });
    return events;
  }

  /** 잡무: 업적 보상 받기, 창고 넓히기, 옆 땅 사서 넓히기. */
  private chores(s: G.GameState): RobotStep {
    this.choresCd = 4;
    const events: G.GameEvent[] = [];
    const said: string[] = [];
    for (const a of G.claimableAchievements(s)) {
      const r = G.claimAchievement(s, a.id);
      if (r.ok) events.push(...r.events);
    }
    if (
      G.storageFree(s) < s.storageCap * 0.3 &&
      s.coins > G.storageUpgradeCost(s) * 2 + KEEP_COINS
    ) {
      const r = G.upgradeStorage(s);
      if (r.ok) {
        events.push(...r.events);
        said.push('창고 넓히기');
      }
    }
    // 밭 대부분에 작물이 자라고 있고 돈이 넉넉하면 가운데에서 가까운 옆 땅을 산다
    let plantable = 0;
    let growing = 0;
    s.tiles.forEach((t, i) => {
      if (!t.owned || t.building || this.keepFree(s, t, i % GRID, Math.floor(i / GRID))) return;
      plantable++;
      if (t.crop && !t.crop.withered) growing++;
    });
    const busy = plantable > 0 && growing / plantable >= 0.75;
    if (busy && s.coins > G.plotPrice(s) * 4 + KEEP_COINS + P.reserveCoins(s)) {
      // 거울 쪽이 이미 내 땅인 구역부터 사서 농장 모양을 좌우 대칭으로 맞춘다
      const best = P.pickPlot(s);
      if (best) {
        const r = G.buyPlot(s, best[0], best[1]);
        if (r.ok) {
          events.push(...r.events);
          said.push('새 땅 넓히기');
        }
      }
    }
    // 건설: 무엇을 어디에 지을지 계획해서 한 번에 하나씩 (planner.ts)
    const d = P.demand(s);
    P.tuneRecipes(s, d);
    const plan = P.planBuild(s, this.reserved, d);
    let built: RobotStep['built'];
    let removed: RobotStep['removed'];
    if (plan) {
      events.push(...plan.events);
      if (plan.said) said.push(plan.said);
      built = plan.built;
      removed = plan.removed;
      if (built) this.count.built++;
    }
    return { events, said: said.join(' · ') || undefined, built, removed };
  }

  private sell(s: G.GameState): RobotStep {
    this.sellCd = 10;
    // 남겨 둘 양: 주문·화물선·축제와 그 재료 사슬은 전부, 건물 레시피 재료는 넉넉히 15개까지
    const keep = new Map<ItemId, number>([
      ['golden', Infinity],
      ['fertilizer', 30],
    ]);
    for (const b of s.buildings)
      for (const r of BUILDINGS[b.type].recipes)
        for (const k of Object.keys(r.inputs) as ItemId[])
          keep.set(k, Math.max(keep.get(k) ?? 0, 15));
    // 가공 재료 사슬에 든 물건은 20개, 주문·화물선·축제에 바로 낼 물건은 필요한 수만큼 (그 이상은 판다)
    for (const k of P.demand(s).items) keep.set(k, Math.max(keep.get(k) ?? 0, 20));
    const need = new Map<ItemId, number>();
    const add = (k: ItemId, n: number) => need.set(k, (need.get(k) ?? 0) + n);
    for (const o of s.orders) for (const l of o.lines) add(l.item, l.qty);
    for (const c of s.ship?.crates ?? []) if (!c.filled) add(c.item, c.qty);
    if (s.festival && !s.festival.complete)
      for (const l of s.festival.lines) add(l.item, l.qty - l.done);
    for (const [k, n] of need) keep.set(k, Math.max(keep.get(k) ?? 0, n));
    const events: G.GameEvent[] = [];
    const extra = (k: ItemId) => s.inv[k] - (keep.get(k) ?? 0);
    // 남는 게 가장 많은 것부터, 창고에 40% 여유가 생길 때까지
    const items = ITEM_ORDER.filter((k) => extra(k) > 0).sort(
      (a, b) => extra(b) * ITEMS[b].price - extra(a) * ITEMS[a].price,
    );
    for (const item of items) {
      if (G.storageFree(s) > s.storageCap * 0.4) break;
      const r = G.sell(s, item, Math.ceil(extra(item) * 0.8));
      if (r.ok) events.push(...r.events);
    }
    return { events, said: events.length ? '남는 물건 팔기' : undefined };
  }

  /** 레이저 한 발의 힘: 주인공 칼보다 약하다 (성벽·망루·병사가 여전히 필요). */
  private attackPower(s: G.GameState): number {
    return 10 + s.level * 0.6;
  }

  private targetOf(
    s: G.GameState,
    task: RobotTask,
  ): { x: number; z: number; reach: number } | null {
    switch (task.kind) {
      case 'attack': {
        const u = s.army.units.find((q) => q.id === task.id && q.hp > 0);
        return u ? { x: u.x, z: u.z, reach: LASER_RANGE } : null;
      }
      case 'tile':
        return { ...tileWorld(task.x, task.z), reach: 1.2 };
      case 'idle':
        return { x: task.x, z: task.z, reach: 0.6 };
      default:
        return { x: this.x, z: this.z, reach: 1 };
    }
  }

  private valid(s: G.GameState, task: RobotTask): boolean {
    if (task.kind === 'attack') return s.army.units.some((u) => u.id === task.id && u.hp > 0);
    if (task.kind !== 'tile') return true;
    const t = G.tileAt(s, task.x, task.z);
    return !!t && this.needs(s, task.act, t, task.x, task.z);
  }

  /** 화면에서 매 프레임: 움직이고, 도착하면 일한다. dt는 게임 속도를 곱한 값. */
  update(s: G.GameState, dt: number): RobotStep | null {
    if (!this.enabled) {
      this.doing = '꺼짐';
      return null;
    }
    this.cd -= dt;
    this.sellCd -= dt;
    this.choresCd -= dt;
    const urgent = s.army.raid?.phase === 'fight';
    if (
      !this.task ||
      !this.valid(s, this.task) ||
      (urgent && this.task.kind !== 'attack') ||
      this.task.kind === 'idle'
    )
      this.task = this.pick(s);
    const task = this.task;
    const tg = this.targetOf(s, task);
    if (!tg) {
      this.task = null;
      return null;
    }
    const dx = tg.x - this.x;
    const dz = tg.z - this.z;
    const d = Math.hypot(dx, dz);
    if (d > tg.reach) {
      const k = Math.min(1, (SPEED * (urgent ? 1.5 : 1) * dt) / d);
      this.x += dx * k;
      this.z += dz * k;
      if (task.kind === 'attack') this.doing = '해적에게 출동!';
      else if (task.kind === 'idle') this.doing = '순찰 중';
      return null;
    }
    if (task.kind === 'idle') {
      this.doing = '순찰 중';
      this.task = null;
      return null;
    }
    if (this.cd > 0) return null;
    this.cd = task.kind === 'attack' ? SHOT_TIME : WORK_TIME;
    let step: RobotStep;
    switch (task.kind) {
      case 'attack': {
        const u = s.army.units.find((q) => q.id === task.id && q.hp > 0);
        step = u
          ? {
              events: M.heroAttack(s, u.x, u.z, this.attackPower(s), 1.5),
              shot: { tx: u.x, tz: u.z },
              said: '해적 퇴치!',
            }
          : { events: [] };
        break;
      }
      case 'tile':
        step = this.areaWork(s, task.act, task.x, task.z);
        break;
      case 'deliver':
        step = { events: this.deliver(s), said: '주문 납품' };
        break;
      case 'chores':
        step = this.chores(s);
        break;
      case 'sell':
        step = this.sell(s);
        break;
    }
    if (step.said) this.doing = step.said;
    if (task.kind !== 'attack') this.task = null;
    return step;
  }

  // ---------- 자리 비운 동안 ----------

  /**
   * 자리 비운 동안 계산용: 움직임 없이, 화면에서 dt초 동안 할 수 있는 일의 절반(50%)만큼 한다.
   * 일하는 순서는 화면에서와 같다 (수비 → 까마귀·벌레 → 수확 → 납품 → … → 팔기).
   */
  workAll(s: G.GameState, dt: number): G.GameEvent[] {
    const events: G.GameEvent[] = [];
    this.sellCd -= dt;
    this.choresCd -= dt;
    const fighting = s.army.raid?.phase === 'fight';
    this.budget +=
      (dt / (fighting ? SHOT_TIME : WORK_TIME)) * OFFLINE_EFFICIENCY * OFFLINE_CALIBRATION;
    // 한 번에 너무 많이 쌓이지 않게 (일이 없던 시간을 몰아서 쓰지 않는다)
    this.budget = Math.min(this.budget, 20);
    while (this.budget >= 1) {
      const task = this.pick(s);
      if (task.kind === 'idle') {
        this.budget = 0;
        break;
      }
      // 잡무(건설·업적 등)는 걷지 않고 머릿속으로 하는 일이라 예산을 쓰지 않는다
      if (task.kind !== 'chores') this.budget -= 1;
      switch (task.kind) {
        case 'attack': {
          const u = s.army.units.find((q) => q.id === task.id && q.hp > 0);
          if (u) events.push(...M.heroAttack(s, u.x, u.z, this.attackPower(s), 1.5));
          break;
        }
        case 'tile': {
          // 걸어가는 시간도 일하는 시간으로 친다
          const w = tileWorld(task.x, task.z);
          this.budget -= Math.hypot(w.x - this.x, w.z - this.z) / SPEED / WORK_TIME;
          this.x = w.x;
          this.z = w.z;
          events.push(...this.areaWork(s, task.act, task.x, task.z).events);
          break;
        }
        case 'deliver':
          events.push(...this.deliver(s));
          break;
        case 'chores':
          events.push(...this.chores(s).events);
          break;
        case 'sell':
          events.push(...this.sell(s).events);
          break;
      }
      // 싸우는 중엔 한 걸음에 한 가지만 (예산 단위가 다르므로)
      if ((s.army.raid?.phase === 'fight') !== fighting) break;
    }
    return events;
  }
}

/**
 * 자리를 비운 seconds초 동안 로봇이 한 일을 계산한다 (게임 시간도 그만큼 흐른다).
 * 화면이 멈추지 않게 조금씩 나눠서 돌리고, 진행률을 알려 준다.
 */
export async function runOffline(
  s: G.GameState,
  robot: Robot,
  seconds: number,
  onProgress?: (ratio: number) => void,
): Promise<OfflineReport> {
  const before = {
    built: robot.count.built,
    coins: s.coins,
    level: s.level,
    soil: s.tiles.filter((t) => t.soil).length,
    owned: G.ownedCount(s),
    planted: robot.count.planted,
    orders: s.stats.ordersDone,
    pirates: s.stats.pirates,
  };
  const rep: OfflineReport = {
    seconds,
    harvested: 0,
    planted: 0,
    tilled: 0,
    orders: 0,
    pirates: 0,
    plots: 0,
    coins: 0,
    levels: 0,
    raidsWon: 0,
    raidsLost: 0,
    built: 0,
  };
  const tally = (ev: G.GameEvent[]) => {
    for (const e of ev) {
      if (e.type === 'harvest') rep.harvested++;
      else if (e.type === 'raidend') {
        if (e.won) rep.raidsWon++;
        else rep.raidsLost++;
      }
    }
  };
  const STEP = 2;
  const steps = Math.ceil(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    tally(G.tick(s, STEP));
    tally(M.tickArmy(s, STEP));
    tally(robot.workAll(s, STEP));
    if (i % 250 === 249) {
      onProgress?.(i / steps);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  onProgress?.(1);
  rep.planted = robot.count.planted - before.planted;
  rep.tilled = Math.max(0, s.tiles.filter((t) => t.soil).length - before.soil);
  rep.orders = s.stats.ordersDone - before.orders;
  rep.pirates = s.stats.pirates - before.pirates;
  rep.plots = Math.round((G.ownedCount(s) - before.owned) / 4);
  rep.coins = s.coins - before.coins;
  rep.levels = s.level - before.level;
  rep.built = robot.count.built - before.built;
  return rep;
}
