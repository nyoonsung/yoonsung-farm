// 돌발 이벤트 (순수 함수): 황금 나비 · 떠돌이 상인 · 풍년 무지개 · 유성우.
// 농장이 늘 조금씩 움직이고, 클릭해서 잡을 거리를 만들어 준다.

import { DAY_LENGTH, GRID, ITEM_ORDER, ITEMS, type ItemId } from './data.ts';
import {
  addCoins,
  addXp,
  isNight,
  now,
  rand,
  type FunKind,
  type GameEvent,
  type GameState,
} from './game.ts';

export const FUN_LEVEL = 2;
export const FUN_NAME: Record<FunKind, string> = {
  butterfly: '황금 나비',
  merchant: '떠돌이 상인',
  rainbow: '풍년 무지개',
  stars: '유성우',
};
const DURATION: Record<FunKind, number> = { butterfly: 22, merchant: 75, rainbow: 45, stars: 28 };

export function scheduleFun(s: GameState, min = 70, span = 80): void {
  s.fun.nextAt = now(s) + min + rand(s) * span;
}

export function funLeft(s: GameState): number {
  return s.fun.active ? Math.max(0, s.fun.active.end - now(s)) : 0;
}

/** 황금 나비가 지금 날고 있는 곳 (월드 좌표). 장면과 클릭 판정이 같은 식을 쓴다. */
export function butterflyPos(s: GameState): { x: number; y: number; z: number } | null {
  const a = s.fun.active;
  if (!a || a.type !== 'butterfly' || a.caught) return null;
  const t = now(s) - a.start;
  return {
    x: Math.sin(t * 0.37 + a.seed) * 13 + Math.sin(t * 1.1) * 2.5,
    y: 2.2 + Math.sin(t * 3.1) * 0.45,
    z: Math.cos(t * 0.29 + a.seed * 2) * 13 + Math.cos(t * 0.8) * 2,
  };
}

function start(s: GameState, kind: FunKind, events: GameEvent[]): void {
  const t = now(s);
  let item: ItemId | undefined;
  if (kind === 'merchant') {
    // 지금 가진 물건 중 하나, 없으면 아무거나
    const have = ITEM_ORDER.filter((k) => s.inv[k] > 0 && k !== 'golden' && k !== 'fertilizer');
    const pool = have.length ? have : ITEM_ORDER.filter((k) => ITEMS[k].price <= 40);
    item = pool[Math.floor(rand(s) * pool.length) % pool.length];
  }
  s.fun.active = {
    type: kind,
    start: t,
    end: t + DURATION[kind],
    item,
    seed: rand(s) * 6,
    caught: false,
    got: 0,
  };
  events.push({ type: 'funstart', kind, item });
}

/** 지금 바로 이벤트를 연다 (시험·QA용). */
export function forceFun(s: GameState, kind: FunKind): GameEvent[] {
  const events: GameEvent[] = [];
  s.fun.active = null;
  s.fun.stars = [];
  start(s, kind, events);
  return events;
}

export function tickFun(s: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  const f = s.fun;
  const t = now(s);
  f.stars = f.stars.filter((st) => st.until > t);
  const a = f.active;
  if (a) {
    if (a.type === 'stars' && t < a.end) {
      f.starTimer -= dt;
      if (f.starTimer <= 0) {
        f.starTimer = 0.9 + rand(s) * 0.9;
        const free: number[] = [];
        s.tiles.forEach((tile, i) => {
          if (tile.owned && !tile.building && !f.stars.some((st) => st.z * GRID + st.x === i))
            free.push(i);
        });
        if (free.length) {
          const i = free[Math.floor(rand(s) * free.length) % free.length];
          const st = { x: i % GRID, z: Math.floor(i / GRID), until: t + 9 };
          f.stars.push(st);
          events.push({ type: 'starfall', x: st.x, z: st.z });
        }
      }
    }
    if (t >= a.end) {
      events.push({ type: 'funend', kind: a.type, got: a.got });
      f.active = null;
      scheduleFun(s);
    }
    return events;
  }
  if (s.level < FUN_LEVEL) return events;
  if (!f.nextAt) scheduleFun(s, 25, 30);
  else if (t >= f.nextAt) {
    const kinds: FunKind[] = ['butterfly', 'merchant', 'rainbow'];
    if (isNight(s)) kinds.push('stars', 'stars');
    start(s, kinds[Math.floor(rand(s) * kinds.length) % kinds.length], events);
  }
  return events;
}

export function catchButterfly(s: GameState): GameEvent[] {
  const a = s.fun.active;
  const p = butterflyPos(s);
  if (!a || !p) return [];
  a.caught = true;
  a.end = Math.min(a.end, now(s) + 1);
  const coins = Math.round(40 + s.level * 14);
  const events: GameEvent[] = [{ type: 'funcatch', kind: 'butterfly', x: p.x, z: p.z, coins }];
  addCoins(s, coins, events);
  addXp(s, 10 + s.level * 2, events);
  a.got += coins;
  return events;
}

/** 이 칸에 떨어진 별이 있으면 줍는다. */
export function catchStar(s: GameState, x: number, z: number): GameEvent[] {
  const i = s.fun.stars.findIndex((st) => st.x === x && st.z === z);
  if (i < 0) return [];
  s.fun.stars.splice(i, 1);
  const coins = Math.round(12 + s.level * 3);
  const events: GameEvent[] = [{ type: 'funcatch', kind: 'stars', x, z, coins }];
  addCoins(s, coins, events);
  addXp(s, 4 + s.level, events);
  if (s.fun.active) s.fun.active.got += coins;
  return events;
}

export const starAt = (s: GameState, x: number, z: number) =>
  s.fun.stars.some((st) => st.x === x && st.z === z);

/** 떠돌이 상인이 웃돈을 주고 사는 물건 (판매가 ×2). */
export const merchantItem = (s: GameState): ItemId | null =>
  s.fun.active?.type === 'merchant' ? (s.fun.active.item ?? null) : null;

export const rainbowOn = (s: GameState) => s.fun.active?.type === 'rainbow';

export const funHours = (sec: number) => Math.max(1, Math.round((sec / DAY_LENGTH) * 24));
