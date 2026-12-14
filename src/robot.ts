// 자동 농사 로봇: 주문(퀘스트)에 필요한 작물을 알아서 심고 · 물 주고 · 거두고 · 납품하고,
// 해적이 오면 레이저로 수비한다. 농장 위를 실제로 돌아다니며 한 가지씩 일한다.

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

export type RobotAct = 'shoo' | 'bug' | 'clear' | 'harvest' | 'collect' | 'plant' | 'water';
export type RobotTask =
  | { kind: 'attack'; id: number }
  | { kind: 'tile'; act: RobotAct; x: number; z: number; crop?: CropId }
  | { kind: 'deliver' }
  | { kind: 'sell' }
  | { kind: 'idle'; x: number; z: number };

export interface RobotStep {
  events: G.GameEvent[];
  /** 레이저를 쏜 대상 (장면 연출용) */
  shot?: { tx: number; tz: number };
  /** 방금 한 일 (말풍선용) */
  said?: string;
}

const SPEED = 7.5;
const LASER_RANGE = 4.5;
const tileWorld = (x: number, z: number) => ({
  x: (x - GRID / 2 + 0.5) * TILE,
  z: (z - GRID / 2 + 0.5) * TILE,
});

export class Robot {
  x = 0;
  z = 3;
  task: RobotTask | null = null;
  private cd = 0;
  private sellCd = 0;
  enabled = true;
  /** 지금 하고 있는 일 (UI 표시용) */
  doing = '쉬는 중';

  /** 주문·화물선에 필요한데 모자란 작물 수. */
  private shortage(s: G.GameState): Map<CropId, number> {
    const need = new Map<ItemId, number>();
    for (const o of s.orders)
      for (const l of o.lines) need.set(l.item, (need.get(l.item) ?? 0) + l.qty);
    for (const c of s.ship?.crates ?? [])
      if (!c.filled) need.set(c.item, (need.get(c.item) ?? 0) + c.qty);
    const out = new Map<CropId, number>();
    for (const [item, n] of need) {
      if (!(item in CROPS)) continue;
      const id = item as CropId;
      const growing = s.tiles.filter((t) => t.crop?.id === id && !t.crop.withered).length;
      const left = n - s.inv[id] - growing * CROPS[id].yield;
      if (left > 0) out.set(id, left);
    }
    return out;
  }

  /** 이 칸에 무엇을 심을까: 주문에 모자란 작물 → 없으면 시간당 이익이 가장 큰 작물. */
  private chooseCrop(s: G.GameState, x: number, z: number): CropId | null {
    const ok = (id: CropId) =>
      s.level >= CROPS[id].unlockLevel &&
      s.coins >= CROPS[id].seedCost &&
      G.canGrowHere(s, x, z, id);
    let best: CropId | null = null;
    let bestN = 0;
    for (const [id, n] of this.shortage(s)) if (ok(id) && n > bestN) [best, bestN] = [id, n];
    if (best) return best;
    let bestV = -Infinity;
    for (const id of CROP_ORDER) {
      if (!ok(id)) continue;
      const d = CROPS[id];
      const v = (G.price(s, id) * d.yield - d.seedCost) / d.growTime;
      if (v > bestV) [best, bestV] = [id, v];
    }
    return best;
  }

  private nearestTile(
    s: G.GameState,
    test: (t: G.Tile, x: number, z: number) => boolean,
  ): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bd = Infinity;
    s.tiles.forEach((t, i) => {
      const x = i % GRID;
      const z = Math.floor(i / GRID);
      if (!t.owned || !test(t, x, z)) return;
      const w = tileWorld(x, z);
      const d = Math.hypot(w.x - this.x, w.z - this.z);
      if (d < bd) [bd, best] = [d, { x, z }];
    });
    return best;
  }

  /** 지금 할 일 하나를 고른다 (우선순위: 수비 → 까마귀·벌레 → 수확 → 납품 → 심기 → 물 → 팔기). */
  pick(s: G.GameState): RobotTask {
    if (s.army.raid?.phase === 'fight') {
      let best: G.Unit | null = null;
      let bd = Infinity;
      for (const u of s.army.units) {
        if (u.side !== 'pirate') continue;
        const d = Math.hypot(u.x - this.x, u.z - this.z);
        if (d < bd) [bd, best] = [d, u];
      }
      if (best) return { kind: 'attack', id: best.id };
    }
    const tileTask = (
      act: RobotAct,
      test: (t: G.Tile, x: number, z: number) => boolean,
    ): RobotTask | null => {
      const p = this.nearestTile(s, test);
      return p ? { kind: 'tile', act, ...p } : null;
    };
    const t =
      tileTask('shoo', (_t, x, z) => !!G.crowAt(s, x, z)) ??
      tileTask('bug', (t) => !!t.crop?.bug) ??
      tileTask(
        'harvest',
        (t) => !!t.crop && !t.crop.withered && !t.crop.bug && t.crop.growth >= 1,
      ) ??
      tileTask('clear', (t) => !!t.crop?.withered) ??
      tileTask('collect', (t, x, z) => {
        const b = t.building ? G.buildingAt(s, x, z) : null;
        return !!b && G.storedCount(b) > 0;
      });
    if (t) return t;
    if (
      s.orders.some((o) => G.canFulfill(s, o)) ||
      s.ship?.crates.some((c) => !c.filled && s.inv[c.item] >= c.qty)
    )
      return { kind: 'deliver' };
    const p = this.nearestTile(
      s,
      (t, x, z) => t.soil && !t.crop && !t.building && !!this.chooseCrop(s, x, z),
    );
    if (p)
      return { kind: 'tile', act: 'plant', ...p, crop: this.chooseCrop(s, p.x, p.z) as CropId };
    const raining = s.weather === 'rain' || s.weather === 'storm';
    if (!raining) {
      const w = tileTask(
        'water',
        (t) => !!t.crop && !t.crop.watered && !t.crop.withered && t.crop.growth < 1,
      );
      if (w) return w;
    }
    if (this.sellCd <= 0 && G.storageFree(s) < s.storageCap * 0.2) return { kind: 'sell' };
    // 할 일이 없으면 농장 가운데를 어슬렁거린다
    const a = Math.sin(G.now(s) * 0.1) * 4;
    return { kind: 'idle', x: a, z: Math.cos(G.now(s) * 0.13) * 4 };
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
      case 'tile': {
        const w = tileWorld(task.x, task.z);
        return { ...w, reach: 0.9 };
      }
      case 'idle':
        return { x: task.x, z: task.z, reach: 0.5 };
      default:
        return { x: this.x, z: this.z, reach: 1 };
    }
  }

  private still(s: G.GameState, task: RobotTask): boolean {
    if (task.kind !== 'tile') return true;
    const t = G.tileAt(s, task.x, task.z);
    if (!t) return false;
    switch (task.act) {
      case 'shoo':
        return !!G.crowAt(s, task.x, task.z);
      case 'bug':
        return !!t.crop?.bug;
      case 'harvest':
        return !!t.crop && t.crop.growth >= 1 && !t.crop.withered;
      case 'clear':
        return !!t.crop?.withered;
      case 'collect': {
        const b = G.buildingAt(s, task.x, task.z);
        return !!b && G.storedCount(b) > 0;
      }
      case 'plant':
        return t.soil && !t.crop && !t.building;
      case 'water':
        return !!t.crop && !t.crop.watered;
    }
  }

  private act(s: G.GameState, task: RobotTask): RobotStep {
    const ok = (r: G.Result, said: string): RobotStep =>
      r.ok ? { events: r.events, said } : { events: [] };
    switch (task.kind) {
      case 'attack': {
        const u = s.army.units.find((q) => q.id === task.id && q.hp > 0);
        if (!u) return { events: [] };
        const ev = M.heroAttack(s, u.x, u.z, 10 + s.level * 0.6, 1.3);
        return { events: ev, shot: { tx: u.x, tz: u.z }, said: '해적 퇴치!' };
      }
      case 'tile': {
        const { x, z } = task;
        switch (task.act) {
          case 'shoo':
            return ok(G.shooCrow(s, x, z), '까마귀 쫓기');
          case 'bug':
            return ok(G.removeBug(s, x, z), '벌레 잡기');
          case 'harvest':
            return ok(G.harvest(s, x, z), '수확');
          case 'clear':
            return ok(G.removeAt(s, x, z), '시든 작물 치우기');
          case 'collect':
            return ok(G.collect(s, x, z), '생산품 거두기');
          case 'plant':
            return task.crop
              ? ok(G.plant(s, x, z, task.crop), `${CROPS[task.crop].name} 심기`)
              : { events: [] };
          case 'water':
            return ok(G.water(s, x, z), '물 주기');
        }
        break;
      }
      case 'deliver': {
        const events: G.GameEvent[] = [];
        for (const o of [...s.orders]) {
          if (!G.canFulfill(s, o)) continue;
          const r = G.fulfillOrder(s, o.id);
          if (r.ok) events.push(...r.events);
        }
        s.ship?.crates.forEach((c, i) => {
          if (!c.filled && s.inv[c.item] >= c.qty) {
            const r = G.fillCrate(s, i);
            if (r.ok) events.push(...r.events);
          }
        });
        return { events, said: '주문 납품' };
      }
      case 'sell': {
        // 주문에 필요 없는 물건 중 가장 많이 쌓인 것을 절반 판다
        this.sellCd = 20;
        const keep = new Set<ItemId>();
        for (const o of s.orders) for (const l of o.lines) keep.add(l.item);
        for (const c of s.ship?.crates ?? []) keep.add(c.item);
        const item = ITEM_ORDER.filter(
          (k) => !keep.has(k) && k !== 'golden' && k !== 'fertilizer' && s.inv[k] > 0,
        ).sort((a, b) => s.inv[b] * ITEMS[b].price - s.inv[a] * ITEMS[a].price)[0];
        if (!item) return { events: [] };
        return ok(G.sell(s, item, Math.ceil(s.inv[item] / 2)), `${ITEMS[item].name} 팔기`);
      }
      case 'idle':
        return { events: [] };
    }
    return { events: [] };
  }

  /** 매 프레임: 움직이고, 도착하면 일한다. dt는 게임 속도를 곱한 값. */
  update(s: G.GameState, dt: number): RobotStep | null {
    if (!this.enabled) {
      this.doing = '꺼짐';
      return null;
    }
    this.cd -= dt;
    this.sellCd -= dt;
    const urgent = s.army.raid?.phase === 'fight';
    if (
      !this.task ||
      !this.still(s, this.task) ||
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
      this.doing =
        task.kind === 'attack' ? '해적에게 출동!' : task.kind === 'idle' ? '순찰 중' : '이동 중';
      return null;
    }
    if (task.kind === 'idle') {
      this.doing = '순찰 중';
      this.task = null;
      return null;
    }
    if (this.cd > 0) return null;
    this.cd = task.kind === 'attack' ? 0.55 : 0.35;
    const step = this.act(s, task);
    if (step.said) this.doing = step.said;
    if (task.kind !== 'attack') this.task = null;
    return step;
  }
}
