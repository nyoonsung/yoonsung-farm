// 자동 농사 로봇: 거의 모든 일을 스스로, 아주 빠르게.
// - 주문·화물선·축제에 필요한 작물을 골라 심고, 물·비료 주고, 거두고, 납품하고, 남는 건 판다
// - 빈 땅을 갈아 밭으로 만들고(개간), 돈이 넉넉하면 옆 땅을 사서 넓히고, 창고도 늘린다
// - 까마귀·벌레·시든 작물을 처리하고, 건물 생산품을 거두고, 업적 보상을 받는다
// - 해적이 오면 레이저로 수비한다
// 화면에선 농장 위를 날듯이 달리며 3×3칸씩 한 번에 일하고,
// 자리를 비운 동안(창을 닫거나 다른 탭에 있을 때)의 일은 돌아왔을 때 runOffline으로 한꺼번에 처리한다.

import {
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
  /** 일한 칸들 (장면 연출용) */
  tiles?: { x: number; z: number }[];
  said?: string;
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
}

const SPEED = 28;
const LASER_RANGE = 6;
const AREA = 1; // 한 번에 주변 1칸까지 = 3×3칸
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
  count = { planted: 0, tilled: 0 };
  private cd = 0;
  private sellCd = 0;
  private choresCd = 0;
  private plan: CropId[] = [];
  private planAt = -1;

  // ---------- 무엇을 심을까 ----------

  /** 주문·화물선·축제에 필요한데 모자란 작물 수. */
  private shortage(s: G.GameState): Map<CropId, number> {
    const need = new Map<ItemId, number>();
    const add = (item: ItemId, n: number) => need.set(item, (need.get(item) ?? 0) + n);
    for (const o of s.orders) for (const l of o.lines) add(l.item, l.qty);
    for (const c of s.ship?.crates ?? []) if (!c.filled) add(c.item, c.qty);
    if (s.festival && !s.festival.complete)
      for (const l of s.festival.lines) add(l.item, l.qty - l.done);
    const growing = new Map<CropId, number>();
    for (const t of s.tiles)
      if (t.crop && !t.crop.withered) growing.set(t.crop.id, (growing.get(t.crop.id) ?? 0) + 1);
    const out = new Map<CropId, number>();
    for (const [item, n] of need) {
      if (!(item in CROPS)) continue;
      const id = item as CropId;
      const left = n - s.inv[id] - (growing.get(id) ?? 0) * CROPS[id].yield;
      if (left > 0) out.set(id, left);
    }
    return out;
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
    const v = (id: CropId) =>
      (G.price(s, id) * CROPS[id].yield - CROPS[id].seedCost) / CROPS[id].growTime;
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
        return !!t.crop && !t.crop.withered && !t.crop.bug && t.crop.growth >= 1;
      case 'clear':
        return !!t.crop?.withered;
      case 'collect': {
        const b = t.building ? G.buildingAt(s, x, z) : null;
        return !!b && G.storedCount(b) > 0;
      }
      case 'plant':
        return t.soil && !t.crop && !t.building && !!this.cropFor(s, x, z);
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
        return t.owned && !t.soil && !t.building && !t.crop;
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

  /** 우선순위: 수비 → 까마귀·벌레 → 수확 → 납품 → 치우기·거두기 → 심기 → 물·비료 → 개간 → 잡무 → 팔기. */
  pick(s: G.GameState): RobotTask {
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
    for (const act of ['shoo', 'bug', 'harvest'] as RobotAct[]) {
      const p = this.nearest(s, act);
      if (p) return { kind: 'tile', act, ...p };
    }
    if (this.canDeliver(s)) return { kind: 'deliver' };
    for (const act of ['clear', 'collect', 'plant', 'water', 'fert', 'till'] as RobotAct[]) {
      const p = this.nearest(s, act);
      if (p) return { kind: 'tile', act, ...p };
    }
    if (this.choresCd <= 0) return { kind: 'chores' };
    if (this.sellCd <= 0 && G.storageFree(s) < s.storageCap * 0.25) return { kind: 'sell' };
    const t = G.now(s);
    return { kind: 'idle', x: Math.sin(t * 0.15) * 7, z: Math.cos(t * 0.11) * 7 };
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
          events.push(...r.events);
          tiles.push({ x, z });
        }
      }
    return { events, tiles, said: tiles.length ? `${SAID[act]} ×${tiles.length}` : undefined };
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
    // 밭이 거의 다 찼고 돈이 넉넉하면 가운데에서 가까운 옆 땅을 산다
    const free = s.tiles.filter((t) => t.owned && !t.building && !t.crop).length;
    if (free < 6 && s.coins > G.plotPrice(s) * 3 + KEEP_COINS) {
      let best: [number, number] | null = null;
      let bd = Infinity;
      for (let z = 0; z < GRID; z += 2)
        for (let x = 0; x < GRID; x += 2) {
          if (!G.canBuyPlot(s, x, z)) continue;
          const d = Math.hypot(x + 1 - GRID / 2, z + 1 - GRID / 2);
          if (d < bd) [bd, best] = [d, [x, z]];
        }
      if (best) {
        const r = G.buyPlot(s, best[0], best[1]);
        if (r.ok) {
          events.push(...r.events);
          said.push('새 땅 넓히기');
        }
      }
    }
    return { events, said: said.join(' · ') || undefined };
  }

  private sell(s: G.GameState): RobotStep {
    this.sellCd = 10;
    const keep = new Set<ItemId>(['golden', 'fertilizer']);
    for (const o of s.orders) for (const l of o.lines) keep.add(l.item);
    for (const c of s.ship?.crates ?? []) keep.add(c.item);
    for (const l of s.festival?.lines ?? []) keep.add(l.item);
    const events: G.GameEvent[] = [];
    // 가장 많이 쌓인 것부터, 창고에 40% 여유가 생길 때까지
    const items = ITEM_ORDER.filter((k) => !keep.has(k) && s.inv[k] > 0).sort(
      (a, b) => s.inv[b] * ITEMS[b].price - s.inv[a] * ITEMS[a].price,
    );
    for (const item of items) {
      if (G.storageFree(s) > s.storageCap * 0.4) break;
      const r = G.sell(s, item, Math.ceil(s.inv[item] * 0.7));
      if (r.ok) events.push(...r.events);
    }
    return { events, said: events.length ? '남는 물건 팔기' : undefined };
  }

  private attackPower(s: G.GameState): number {
    return 14 + s.level * 0.9;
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
      const k = Math.min(1, (SPEED * (urgent ? 1.3 : 1) * dt) / d);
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
    this.cd = task.kind === 'attack' ? 0.16 : 0.05;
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

  /** 할 수 있는 모든 일을 한 번에 (움직임 없이). 자리 비운 동안 계산용. */
  workAll(s: G.GameState, dt: number): G.GameEvent[] {
    const events: G.GameEvent[] = [];
    this.sellCd -= dt;
    this.choresCd -= dt;
    if (s.army.raid?.phase === 'fight') {
      // 화면에서처럼 레이저를 쉬지 않고 쏜다 (초당 약 6발)
      const shots = Math.max(1, Math.round(dt * 6));
      for (let i = 0; i < shots; i++) {
        const u = s.army.units.find((q) => q.side === 'pirate' && q.hp > 0);
        if (!u) break;
        events.push(...M.heroAttack(s, u.x, u.z, this.attackPower(s), 1.5));
      }
    }
    for (const act of ['shoo', 'bug', 'harvest', 'clear', 'collect'] as RobotAct[])
      events.push(...this.everywhere(s, act));
    events.push(...this.deliver(s));
    for (const act of ['plant', 'water', 'fert', 'till', 'plant'] as RobotAct[])
      events.push(...this.everywhere(s, act));
    if (this.choresCd <= 0) events.push(...this.chores(s).events);
    if (this.sellCd <= 0 && G.storageFree(s) < s.storageCap * 0.25)
      events.push(...this.sell(s).events);
    return events;
  }

  private everywhere(s: G.GameState, act: RobotAct): G.GameEvent[] {
    const events: G.GameEvent[] = [];
    for (let i = 0; i < s.tiles.length; i++) {
      const t = s.tiles[i];
      if (!t.owned) continue;
      const x = i % GRID;
      const z = Math.floor(i / GRID);
      if (!this.needs(s, act, t, x, z)) continue;
      const r = this.doAct(s, act, x, z);
      if (r.ok) events.push(...r.events);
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
  return rep;
}
