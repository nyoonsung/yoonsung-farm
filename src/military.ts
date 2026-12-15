// 성 · 군사 · 해적 침략 규칙 (순수 함수, DOM·Three.js 없음).
// 좌표는 월드 단위 (타일 중심 = (x - GRID/2 + 0.5) * TILE).

import { DAY_LENGTH, GRID, TILE } from './data.ts';
import {
  addCoins,
  addXp,
  now,
  rand,
  type Building,
  type GameEvent,
  type GameState,
  type Unit,
} from './game.ts';

export const RAID_LEVEL = 6;
/** 해적선이 보이고 나서 상륙까지 걸리는 시간(초). */
export const RAID_WARN = 25;
/** 해적이 상륙하는 해변 (방향 · 섬 중심에서의 거리). 해적선은 그보다 SHIP_OFFSET 바깥에 닻을 내린다. */
export const LANDINGS = [
  { a: 0, r: 33 },
  { a: Math.PI * 0.17, r: 28 },
  { a: Math.PI * 0.33, r: 26 },
  { a: Math.PI * 0.5, r: 25.5 },
  { a: Math.PI * 0.83, r: 29 },
  { a: Math.PI * 1.92, r: 31 },
];
export const SHIP_OFFSET = 13;
const PIRATE_SPEED = 2.4;
const SOLDIER_SPEED = 3.3;
const MELEE = 1.15;

export const tileWorld = (x: number, z: number) => ({
  x: (x - GRID / 2 + 0.5) * TILE,
  z: (z - GRID / 2 + 0.5) * TILE,
});

export const hasCastle = (s: GameState) => s.buildings.some((b) => b.type === 'castle');

export function wallMax(s: GameState): number {
  let n = 0;
  for (const b of s.buildings) {
    if (b.type === 'wall') n += 150 * b.level;
    if (b.type === 'castle') n += 300 * b.level;
  }
  return n;
}

export function soldierCount(s: GameState): number {
  let n = 0;
  for (const b of s.buildings) if (b.type === 'barracks') n += b.level * 3;
  return Math.min(18, n);
}

export interface TowerStats {
  range: number;
  dmg: number;
  cd: number;
  splash: number;
}
export function towerStats(b: Building): TowerStats | null {
  switch (b.type) {
    case 'tower':
      return { range: 10 + 2 * b.level, dmg: 9 + 8 * b.level, cd: 1, splash: 0 };
    case 'castle':
      return { range: 12 + b.level, dmg: 8 + 6 * b.level, cd: 1.2, splash: 0 };
    case 'cannon':
      return { range: 22, dmg: 25 + 16 * b.level, cd: 3.5, splash: 3 };
    default:
      return null;
  }
}

/** UI에 보여 줄 대략적인 방어력. */
export function defensePower(s: GameState): number {
  let p = soldierCount(s) * 8 + wallMax(s) / 20;
  for (const b of s.buildings) {
    const t = towerStats(b);
    if (t) p += ((t.dmg / t.cd) * (1 + t.splash)) / 1.5;
  }
  return Math.round(p);
}

export const isBossWave = (wave: number) => wave % 3 === 0;

/** 실제 세기 단계: 침략 단계와 레벨 상한 중 작은 쪽 (레벨 50 → 최대 23단계). */
export const raidTier = (wave: number, level: number) =>
  Math.min(wave, 3 + Math.floor(level / 2.5));

export function raidStrength(
  wave: number,
  level: number,
): { count: number; hp: number; atk: number } {
  // 침략 단계가 끝없이 세지지 않게, 레벨에 맞춘 상한(tier)까지만 강해진다
  const tier = raidTier(wave, level);
  return {
    count: Math.min(12, 3 + Math.floor(tier * 0.6)),
    hp: Math.round(24 + tier * 7 + level * 0.5),
    atk: 3 + tier * 0.9,
  };
}

/** 내 땅 전체를 감싸는 사각형 (월드 좌표). 해적은 이 경계까지 와서 성벽을 부순다. */
export function ownedBox(s: GameState): { x0: number; x1: number; z0: number; z1: number } {
  let x0 = GRID;
  let x1 = -1;
  let z0 = GRID;
  let z1 = -1;
  s.tiles.forEach((t, i) => {
    if (!t.owned) return;
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  });
  const w = (v: number) => (v - GRID / 2) * TILE;
  return { x0: w(x0) - 0.6, x1: w(x1 + 1) + 0.6, z0: w(z0) - 0.6, z1: w(z1 + 1) + 0.6 };
}

function clampToBox(b: ReturnType<typeof ownedBox>, x: number, z: number) {
  return { x: Math.min(b.x1, Math.max(b.x0, x)), z: Math.min(b.z1, Math.max(b.z0, z)) };
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

function stepToward(u: Unit, tx: number, tz: number, speed: number, dt: number): number {
  const dx = tx - u.x;
  const dz = tz - u.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return 0;
  const k = Math.min(1, (speed * dt) / d);
  u.x += dx * k;
  u.z += dz * k;
  return d;
}

function nearest(
  units: Unit[],
  from: { x: number; z: number },
  side: Unit['side'],
  max = Infinity,
) {
  let best: Unit | null = null;
  let bd = max;
  for (const u of units) {
    if (u.side !== side || u.hp <= 0) continue;
    const d = dist(u, from);
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

export function scheduleNextRaid(s: GameState, days = 4 + rand(s) * 2): void {
  s.army.nextRaidAt = now(s) + DAY_LENGTH * days;
}

export function raidCountdown(s: GameState): number | null {
  if (s.level < RAID_LEVEL || s.army.raid || !s.army.nextRaidAt) return null;
  return Math.max(0, s.army.nextRaidAt - now(s));
}

function startRaid(s: GameState, events: GameEvent[]): void {
  const a = s.army;
  const spot = LANDINGS[Math.floor(rand(s) * LANDINGS.length) % LANDINGS.length];
  const angle = spot.a;
  a.raid = {
    phase: 'coming',
    t: RAID_WARN,
    angle,
    lx: Math.cos(angle) * spot.r,
    lz: Math.sin(angle) * spot.r,
    wave: a.wave,
    total: 0,
    killed: 0,
    lost: 0,
  };
  events.push({ type: 'raidwarn', angle, wave: a.wave });
}

/** 지금 바로 해적을 부른다 (시험·QA용). */
export function forceRaid(s: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  if (!s.army.raid) startRaid(s, events);
  return events;
}

function land(s: GameState, events: GameEvent[]): void {
  const a = s.army;
  const r = a.raid;
  if (!r) return;
  const st = raidStrength(r.wave, s.level);
  for (let i = 0; i < st.count; i++) {
    const side = (i - (st.count - 1) / 2) * 1.1;
    a.units.push({
      id: a.nextId++,
      side: 'pirate',
      x: r.lx - Math.sin(r.angle) * side + (rand(s) - 0.5),
      z: r.lz + Math.cos(r.angle) * side + (rand(s) - 0.5),
      hp: st.hp,
      max: st.hp,
      atk: st.atk,
      cd: rand(s),
      state: 'walk',
      loot: 0,
      px: 0,
      pz: 0,
    });
  }
  // 3차 침략마다 해적 선장이 함께 온다
  if (isBossWave(r.wave)) {
    a.units.push({
      id: a.nextId++,
      side: 'pirate',
      x: r.lx,
      z: r.lz,
      hp: st.hp * 5,
      max: st.hp * 5,
      atk: st.atk * 2,
      cd: 1,
      state: 'walk',
      loot: 0,
      px: 0,
      pz: 0,
      boss: true,
    });
  }
  // 병사는 해적이 오는 쪽 땅 가장자리에 줄지어 선다
  const box = ownedBox(s);
  const n = soldierCount(s);
  const edge = clampToBox(box, r.lx, r.lz);
  for (let i = 0; i < n; i++) {
    const side = (i - (n - 1) / 2) * 1.3;
    const px = edge.x - Math.sin(r.angle) * side;
    const pz = edge.z + Math.cos(r.angle) * side;
    a.units.push({
      id: a.nextId++,
      side: 'soldier',
      x: px,
      z: pz,
      hp: 60 + s.level * 1.5,
      max: 50 + s.level,
      atk: 8 + s.level * 0.4,
      cd: 0,
      state: 'guard',
      loot: 0,
      px,
      pz,
    });
  }
  r.phase = 'fight';
  r.total = st.count + (isBossWave(r.wave) ? 1 : 0);
  events.push({ type: 'raidstart', count: r.total });
}

function damage(s: GameState, u: Unit, n: number, events: GameEvent[]): void {
  if (u.hp <= 0) return;
  u.hp -= n;
  if (u.hp > 0) return;
  const r = s.army.raid;
  if (u.side === 'pirate') {
    s.stats.pirates++;
    if (r) r.killed++;
    // 훔쳐 가던 코인은 돌려받는다
    if (u.loot > 0) s.coins += u.loot;
  }
  events.push({ type: 'unitdown', side: u.side, x: u.x, z: u.z, loot: u.loot });
}

/** 플레이어(걷기 모드의 주인공 / 까마귀)가 (x, z) 근처의 해적을 공격한다. */
export function heroAttack(
  s: GameState,
  x: number,
  z: number,
  power: number,
  radius = 2,
): GameEvent[] {
  const events: GameEvent[] = [];
  let count = 0;
  for (const u of s.army.units) {
    if (u.side !== 'pirate' || u.hp <= 0) continue;
    if (Math.hypot(u.x - x, u.z - z) > radius) continue;
    damage(s, u, power, events);
    // 살짝 밀려난다
    const d = Math.hypot(u.x - x, u.z - z) || 1;
    u.x += ((u.x - x) / d) * 0.5;
    u.z += ((u.z - z) / d) * 0.5;
    count++;
  }
  if (count) events.unshift({ type: 'herohit', x, z, count });
  s.army.units = s.army.units.filter((u) => u.hp > 0);
  return events;
}

export const heroPower = (s: GameState) => 14 + s.level * 0.8;

export function tickArmy(s: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  const a = s.army;
  const max = wallMax(s);
  const r = a.raid;
  if (!r) {
    a.wallHp = Math.min(max, a.wallHp + (dt * max) / 30);
    if (s.level < RAID_LEVEL) return events;
    if (!a.nextRaidAt) scheduleNextRaid(s, 0.8);
    else if (now(s) >= a.nextRaidAt) startRaid(s, events);
    return events;
  }
  a.wallHp = Math.min(a.wallHp, max);
  if (r.phase === 'coming') {
    r.t -= dt;
    if (r.t <= 0) land(s, events);
    return events;
  }

  const units = a.units;
  // 성·망루·대포
  for (const b of s.buildings) {
    const ts = towerStats(b);
    if (!ts) continue;
    a.cds[b.uid] = (a.cds[b.uid] ?? 0) - dt;
    if (a.cds[b.uid] > 0) continue;
    const p = tileWorld(b.x, b.z);
    const target = nearest(units, p, 'pirate', ts.range);
    if (!target) continue;
    a.cds[b.uid] = ts.cd;
    events.push({
      type: 'arrow',
      fx: p.x,
      fz: p.z,
      tx: target.x,
      tz: target.z,
      cannon: ts.splash > 0,
    });
    if (ts.splash) {
      for (const u of units)
        if (u.side === 'pirate' && dist(u, target) <= ts.splash) damage(s, u, ts.dmg, events);
    } else damage(s, target, ts.dmg, events);
  }

  const box = ownedBox(s);
  for (const u of units) {
    if (u.hp <= 0) continue;
    u.cd -= dt;
    if (u.side === 'soldier') {
      const foe = nearest(units, { x: u.px, z: u.pz }, 'pirate', 14);
      if (!foe) {
        stepToward(u, u.px, u.pz, SOLDIER_SPEED, dt);
        u.state = 'guard';
        continue;
      }
      u.state = 'walk';
      if (dist(u, foe) > MELEE) stepToward(u, foe.x, foe.z, SOLDIER_SPEED, dt);
      else if (u.cd <= 0) {
        u.cd = 0.8;
        damage(s, foe, u.atk, events);
      }
      continue;
    }
    // 해적
    if (u.state === 'flee') {
      if (stepToward(u, r.lx, r.lz, PIRATE_SPEED * 1.1, dt) < 0.8) {
        r.lost += u.loot;
        u.hp = 0;
        u.loot = 0;
      }
      continue;
    }
    const guard = nearest(units, u, 'soldier', MELEE);
    if (guard) {
      if (u.cd <= 0) {
        u.cd = 1;
        damage(s, guard, u.atk, events);
      }
      continue;
    }
    const edge = clampToBox(box, u.x, u.z);
    const inside = edge.x === u.x && edge.z === u.z;
    if (!inside && stepToward(u, edge.x, edge.z, PIRATE_SPEED * (u.boss ? 0.75 : 1), dt) > 0.5) {
      u.state = 'walk';
      continue;
    }
    u.state = 'siege';
    if (a.wallHp > 0) {
      a.wallHp = Math.max(0, a.wallHp - u.atk * dt);
      if (u.cd <= 0) {
        u.cd = 1.2;
        events.push({ type: 'wallhit', x: u.x, z: u.z });
      }
    } else if (u.cd <= 0) {
      // 성벽이 없거나 무너졌다: 코인을 훔쳐 달아난다
      const tier = raidTier(r.wave, s.level);
      const steal = Math.min(s.coins, Math.round(Math.min(600, 18 + tier * 8 + s.coins * 0.01)));
      s.coins -= steal;
      u.loot = steal;
      u.state = 'flee';
      events.push({ type: 'loot', x: u.x, z: u.z, amount: steal });
    }
  }
  a.units = units.filter((u) => u.hp > 0);

  if (!a.units.some((u) => u.side === 'pirate')) {
    const won = r.lost === 0;
    const tier = raidTier(r.wave, s.level);
    const reward =
      Math.round((50 + tier * 40) * (r.total ? r.killed / r.total : 0)) *
      (won ? 2 : 1) *
      (won && isBossWave(r.wave) ? 2 : 1);
    if (reward) addCoins(s, reward, events);
    addXp(s, 20 + tier * 15, events);
    if (won) s.stats.raids++;
    events.push({ type: 'raidend', won, reward, lost: r.lost, killed: r.killed });
    a.units = [];
    a.raid = null;
    // 막아 내야 다음 단계로 (지면 같은 단계가 다시 온다)
    if (won) a.wave++;
    a.cds = {};
    scheduleNextRaid(s);
  }
  return events;
}
