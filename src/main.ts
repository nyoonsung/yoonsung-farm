// 윤성이네 농장: 입력 · UI · 게임 루프 연결.

import './styles.css';
import * as THREE from 'three';
import {
  ACHIEVEMENTS,
  BUILDINGS,
  BUILDING_ORDER,
  CATEGORY_NAME,
  CROPS,
  CROP_ORDER,
  DAY_LENGTH,
  ITEMS,
  ITEM_ORDER,
  LEVEL_XP,
  MAX_LEVEL,
  PLOT,
  SEASON_DAYS,
  SEASON_NAME,
  VILLAGERS,
  WEATHER_DESC,
  WEATHER_NAME,
  type BuildingCategory,
  type BuildingId,
  type CropId,
  type ItemId,
  type Season,
  type Weather,
} from './data.ts';
import * as G from './game.ts';
import * as M from './military.ts';
import * as F from './fun.ts';
import { Sound } from './sound.ts';
import {
  MAX_AWAY_SECONDS,
  OFFLINE_EFFICIENCY,
  Robot,
  runOffline,
  type OfflineReport,
} from './robot.ts';
import { renderIcons } from './icons.ts';
import type { ToolKind } from './models.ts';
import { Online } from './online.ts';
import { FarmScene, type Quality } from './scene.ts';

type ToolId = ToolKind;
const TOOLS: { id: ToolId; name: string }[] = [
  { id: 'hand', name: '수확' },
  { id: 'till', name: '밭 갈기' },
  { id: 'plant', name: '심기' },
  { id: 'water', name: '물 주기' },
  { id: 'fert', name: '비료' },
  { id: 'build', name: '건설' },
  { id: 'remove', name: '치우기' },
];
// 이전 이름(햇살 농장) 때의 저장 키를 그대로 써서 기존 진행 상황을 이어간다
const SAVE_KEY = 'sunny-farm-save-v1';
const GUIDE_FACE = 4;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString('ko-KR');

// ---------- 저장 ----------
function loadSave(): G.GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? G.deserialize(raw) : null;
  } catch {
    return null;
  }
}
function writeSave(s: G.GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, G.serialize(s));
  } catch {
    /* 저장소를 쓸 수 없는 환경: 이번 세션 동안만 유지 */
  }
}
function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* 무시 */
  }
}

// ---------- SVG 아이콘 (계절·날씨) ----------
const petals = (n: number, f: (a: number) => string) =>
  Array.from({ length: n }, (_, i) => f((360 / n) * i)).join('');
const cloudPath = (y: number) =>
  `<path d="M7 ${y + 5}a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.5A3.8 3.8 0 0 1 17.5 ${y + 5}z"`;
const SVG: Record<Season | Weather | 'flower', string> = {
  spring: `<svg viewBox="0 0 24 24"><g fill="#f78fb0">${petals(5, (a) => `<ellipse cx="12" cy="6.5" rx="3.6" ry="5" transform="rotate(${a} 12 12)"/>`)}</g><circle cx="12" cy="12" r="3" fill="#ffd34d"/></svg>`,
  summer: `<svg viewBox="0 0 24 24"><g stroke="#f5a623" stroke-width="2.2" stroke-linecap="round">${petals(8, (a) => `<line x1="12" y1="2.5" x2="12" y2="5" transform="rotate(${a} 12 12)"/>`)}</g><circle cx="12" cy="12" r="5.2" fill="#ffc83d"/></svg>`,
  fall: '<svg viewBox="0 0 24 24"><path d="M12 2c4 3 7 6 7 10a7 7 0 0 1-14 0c0-4 3-7 7-10z" fill="#e8742a"/><path d="M12 6v16" stroke="#8a4a1a" stroke-width="1.6"/></svg>',
  winter: `<svg viewBox="0 0 24 24"><g stroke="#5aaee8" stroke-width="2" stroke-linecap="round" fill="none">${petals(3, (a) => `<g transform="rotate(${a} 12 12)"><line x1="12" y1="2" x2="12" y2="22"/><path d="M9 4.5l3 2.5 3-2.5M9 19.5l3-2.5 3 2.5"/></g>`)}</g></svg>`,
  sunny: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="#ffc83d"/></svg>',
  heat: '<svg viewBox="0 0 24 24"><circle cx="12" cy="10" r="6" fill="#ff8a3d"/><path d="M5 19c2-1.5 3 1.5 5 0s3 1.5 5 0 3 1.5 4 0" stroke="#e2574c" stroke-width="1.8" fill="none"/></svg>',
  cloudy: `<svg viewBox="0 0 24 24">${cloudPath(13)} fill="#c4ccd6"/></svg>`,
  rain: `<svg viewBox="0 0 24 24">${cloudPath(9)} fill="#9fb0c2"/><g stroke="#4f9fd0" stroke-width="2" stroke-linecap="round"><line x1="8" y1="17" x2="7" y2="20"/><line x1="12" y1="17" x2="11" y2="20"/><line x1="16" y1="17" x2="15" y2="20"/></g></svg>`,
  storm: `<svg viewBox="0 0 24 24">${cloudPath(8)} fill="#7d8794"/><path d="M12 13l-3 5h3l-1 4 4-6h-3l1-3z" fill="#ffd34d"/></svg>`,
  snow: `<svg viewBox="0 0 24 24">${cloudPath(8)} fill="#c4ccd6"/><g fill="#8fc8ee"><circle cx="8" cy="17" r="1.4"/><circle cx="12" cy="19" r="1.4"/><circle cx="16" cy="17" r="1.4"/></g></svg>`,
  flower: `<svg viewBox="0 0 24 24"><g fill="#f25c7a">${petals(5, (a) => `<circle cx="12" cy="6.8" r="4" transform="rotate(${a} 12 12)"/>`)}</g><circle cx="12" cy="12" r="3.4" fill="#ffd34d"/></svg>`,
};

// ---------- 준비 ----------
const icons = renderIcons();
document.querySelectorAll<HTMLImageElement>('img[data-icon]').forEach((img) => {
  img.src = img.dataset.icon === 'coin' ? icons.coin : icons.star;
});
$<HTMLImageElement>('guide-face').src = icons.villager[GUIDE_FACE];
$('title-icons').innerHTML = (
  ['carrot', 'tomato', 'strawberry', 'pumpkin', 'cake', 'grape'] as ItemId[]
)
  .map((k, i) => `<img src="${icons.item[k]}" style="animation-delay:${i * 0.2}s" alt="" />`)
  .join('');
const beautyIcon = document.querySelector('.beauty .sic');
if (beautyIcon) beautyIcon.innerHTML = SVG.flower;
const ico = (src: string, cls = '') => `<img class="${cls}" src="${src}" alt="" />`;
const itemIco = (k: ItemId, cls = '') => ico(icons.item[k], cls);

let state: G.GameState = G.newGame();
let started = false;
let speed = 1;
let tool: ToolId = 'hand';
let cropSel: CropId = 'carrot';
let buildSel: BuildingId = 'coop';
let buildCat: BuildingCategory = 'farm';
let modalOpen = false;
let saveTimer = 0;
let panelUid: number | null = null;

const farm = new FarmScene($('world'), icons);
const sound = new Sound();
// 브라우저는 사용자가 한 번 누른 뒤에야 소리를 낼 수 있다
const unlockSound = () => sound.unlock();
window.addEventListener('pointerdown', unlockSound);
window.addEventListener('keydown', unlockSound);

// 연속 수확 콤보
let combo = 0;
let lastHarvestAt = 0;
let comboTimer = 0;
let comboPaused = false;

// ---------- 자동 농사 로봇 (첫 번째 계정 특전) ----------
const robot = new Robot();
let hasRobot = false;
try {
  robot.enabled = localStorage.getItem('yoonsung-farm-robot') !== 'off';
} catch {
  /* 기본: 켜짐 */
}
function renderRobotBtn(): void {
  const btn = $('robot-btn');
  btn.hidden = !hasRobot;
  btn.classList.toggle('on', robot.enabled);
  const label = robot.enabled ? robot.doing : '꺼짐';
  const html = `<span class="ri">🤖</span><b>${esc(label)}</b>`;
  if (btn.innerHTML !== html) btn.innerHTML = html;
}
function toggleRobot(): void {
  robot.enabled = !robot.enabled;
  if (robot.enabled) markSeen(true);
  try {
    localStorage.setItem('yoonsung-farm-robot', robot.enabled ? 'on' : 'off');
  } catch {
    /* 무시 */
  }
  toast(
    robot.enabled
      ? '🤖 자동 농사 로봇 켜짐: 주문 보고 알아서 농사짓고 해적도 막아요'
      : '🤖 로봇을 쉬게 했어요',
    'info',
    undefined,
    2600,
  );
  renderRobotBtn();
}
function stepRobot(dt: number): void {
  if (!hasRobot) {
    farm.setRobot(false);
    return;
  }
  const st = robot.update(state, dt);
  farm.setRobot(true, robot.x, robot.z);
  if (!st) return;
  if (st.shot) {
    sound.play('arrow', 1.6);
    farm.effectLaser(st.shot.tx, st.shot.tz);
  } else if (st.events.length || st.said) farm.robotWork();
  // 로봇은 아주 빨라서 수확 하나하나에 글자·아이콘을 띄우면 화면이 버벅인다: 가끔만 보여 준다
  const now = performance.now();
  const rest: G.GameEvent[] = [];
  let fx = 0;
  for (const e of st.events) {
    if (e.type === 'harvest' || e.type === 'collect') {
      if (now - robotFloatAt > 220) {
        robotFloatAt = now;
        rest.push(e);
      } else {
        farm.poke(e.x, e.z);
        if (e.type === 'harvest' && fx++ < 3) farm.effectHarvest(e.x, e.z, e.item, e.golden);
        sound.play('pop', 1.3);
      }
    } else rest.push(e);
  }
  if (st.tiles && !st.events.length)
    for (const t of st.tiles.slice(0, 3)) farm.effectTill(t.x, t.z);
  if (st.removed) {
    farm.effectBuild(st.removed.x, st.removed.z);
    sound.play('till');
    if (st.said) toast(`🤖 ${st.said}`, 'info', undefined, 2000);
  }
  if (st.built) {
    farm.effectBuild(st.built.x, st.built.z);
    farm.poke(st.built.x, st.built.z);
    sound.play('build');
    toast(
      `🤖 ${st.said ?? '건물을 지었어요'}`,
      'info',
      icons.building[st.built.type as BuildingId],
      2200,
    );
  }
  comboPaused = true; // 로봇이 거둔 건 콤보로 치지 않는다
  handleEvents(rest);
  comboPaused = false;
}
let robotFloatAt = 0;
let robotGreeted = false;

// ---------- 자리 비운 동안 로봇이 한 일 ----------
const SEEN_KEY = 'yoonsung-farm-robot-seen';
const MAX_AWAY = MAX_AWAY_SECONDS; // 최대 12시간까지 계산
let catchingUp = false;
let lastWall = Date.now();
let seenSaveAt = 0;
/** 로봇이 켜져 있으면 "마지막으로 본 시각"을 남긴다. */
function markSeen(force = false): void {
  lastWall = Date.now();
  // 시작 화면에 있는 동안엔 남기지 않는다 (지난번에 나간 시각을 지우면 안 되니까)
  if (!started || catchingUp || !hasRobot || !robot.enabled) return;
  if (!force && lastWall - seenSaveAt < 4000) return;
  seenSaveAt = lastWall;
  try {
    localStorage.setItem(SEEN_KEY, String(lastWall));
  } catch {
    /* 무시 */
  }
}
function awaySeconds(): number {
  try {
    const t = Number(localStorage.getItem(SEEN_KEY));
    return t > 0 ? (Date.now() - t) / 1000 : 0;
  } catch {
    return 0;
  }
}
function fmtAway(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}시간 ${m}분` : m ? `${m}분` : `${Math.round(sec)}초`;
}
async function catchUp(seconds: number): Promise<void> {
  if (catchingUp || !hasRobot || !robot.enabled || !started || seconds < 20) return;
  catchingUp = true;
  const sec = Math.min(MAX_AWAY, seconds);
  openModal(
    `<div class="hero sicon">🤖</div><h2>로봇이 일한 결과를 정리하는 중…</h2>
     <p>자리를 비운 ${fmtAway(sec)} 동안 로봇이 쉬지 않고 일했어요.</p>
     <div class="away-bar"><i id="away-fill"></i></div>`,
    () => undefined,
  );
  let report: OfflineReport;
  try {
    report = await runOffline(state, robot, sec, (r) => {
      const el = document.getElementById('away-fill');
      if (el) el.style.width = `${Math.round(r * 100)}%`;
    });
  } finally {
    catchingUp = false;
  }
  markSeen(true);
  resetSigs();
  renderTools();
  writeSave(state);
  void online?.upload();
  sound.play('level');
  const r = report;
  openModal(
    `<div class="hero sicon">🤖</div><h2>다녀오셨어요!</h2>
     <p>${fmtAway(sec)} 동안 로봇이 농장을 돌봤어요 (내가 있을 때의 ${Math.round(OFFLINE_EFFICIENCY * 100)}% 속도${seconds > MAX_AWAY ? `, 최대 ${MAX_AWAY / 3600}시간까지` : ''}).</p>
     <div class="stats away">
       <div><b>${fmt(r.harvested)}</b><span>수확</span></div>
       <div><b>${fmt(r.planted)}</b><span>씨앗 심기</span></div>
       <div><b>${fmt(r.orders)}</b><span>주문 납품</span></div>
       <div><b>${r.coins >= 0 ? '+' : ''}${fmt(r.coins)}</b><span>코인</span></div>
       <div><b>+${r.levels}</b><span>레벨</span></div>
       <div><b>+${r.plots}</b><span>새 땅(구역)</span></div>
       <div><b>${fmt(r.pirates)}</b><span>물리친 해적</span></div>
       <div><b>${r.raidsWon}/${r.raidsWon + r.raidsLost}</b><span>막아 낸 침략</span></div>
     </div>
     <div class="buttons"><button class="btn orange" data-close>좋아요!</button></div>`,
    bindClose,
  );
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) markSeen(true);
});
window.addEventListener('pagehide', () => markSeen(true));
function bumpCombo(): void {
  if (comboPaused) return;
  const t = performance.now();
  combo = t - lastHarvestAt < 1800 ? combo + 1 : 1;
  lastHarvestAt = t;
  comboTimer = 1.8;
  if (combo >= 3) {
    const el = $('combo');
    el.innerHTML = `<b>${combo}</b><span>콤보!</span>`;
    el.hidden = false;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    el.classList.toggle('hot', combo >= 10);
  }
  const bonus = G.comboBonus(state, combo);
  if (bonus.length) handleEvents(bonus);
}
function worldToScreen(x: number, z: number, h = 1.6): { x: number; y: number } {
  const v = new THREE.Vector3(x, h, z).project(farm.camera);
  const r = farm.renderer.domElement.getBoundingClientRect();
  return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
}
$('loading').hidden = true;

// ---------- 알림 · 떠오르는 글자 · 날아가는 아이콘 ----------
let toastTimer = 0;
function toast(
  text: string,
  tone: 'info' | 'good' | 'bad' = 'info',
  icon?: string,
  ms = 2000,
): void {
  const t = $('toast');
  const img = t.querySelector('img') as HTMLImageElement;
  if (icon) img.src = icon;
  else img.removeAttribute('src');
  (t.querySelector('span') as HTMLElement).textContent = text;
  t.className = `show ${tone === 'info' ? '' : tone}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = ''), ms);
}

function floatAt(px: number, py: number, html: string): void {
  const el = document.createElement('div');
  el.className = 'float';
  el.innerHTML = html;
  el.style.left = `${px}px`;
  el.style.top = `${py}px`;
  $('floats').appendChild(el);
  setTimeout(() => el.remove(), 1350);
}

function flyIcon(src: string, from: { x: number; y: number }, to: HTMLElement, delay = 0): void {
  const r = to.getBoundingClientRect();
  if (!r.width) return;
  const el = document.createElement('img');
  el.className = 'fly';
  el.src = src;
  el.style.left = `${from.x - 20}px`;
  el.style.top = `${from.y - 20}px`;
  document.body.appendChild(el);
  setTimeout(() => {
    el.style.transform = `translate(${r.left + r.width / 2 - from.x}px, ${r.top + r.height / 2 - from.y}px) scale(0.6)`;
    el.style.opacity = '0.2';
  }, 20 + delay);
  setTimeout(() => {
    el.remove();
    to.classList.remove('bump');
    void to.offsetWidth;
    to.classList.add('bump');
  }, 800 + delay);
}

const storageTab = () => document.querySelector<HTMLElement>('[data-tab="storage"]') as HTMLElement;

function handleEvents(
  events: G.GameEvent[],
  at?: { x: number; z: number },
  from?: { x: number; y: number },
): void {
  for (const e of events) {
    switch (e.type) {
      case 'harvest': {
        sound.play('pop', Math.min(2.2, 1 + combo * 0.06));
        bumpCombo();
        const p = farm.toScreen(e.x, e.z, 1.3);
        const stars = e.stars > 1 ? `<span class="stars">${'★'.repeat(e.stars)}</span>` : '';
        floatAt(p.x, p.y, `${itemIco(e.item)}+${e.qty}${stars}`);
        farm.poke(e.x, e.z);
        farm.effectHarvest(e.x, e.z, e.item, e.golden);
        for (let i = 0; i < Math.min(e.qty, 4); i++)
          flyIcon(icons.item[e.item], p, storageTab(), i * 70);
        if (e.golden) {
          toast('황금 작물이다! 반짝반짝', 'good', icons.item.golden, 2600);
          flyIcon(icons.item.golden, p, storageTab(), 300);
        } else if (e.stars === 3)
          toast(`★★★ 대풍! ${ITEMS[e.item].name} +${e.qty}`, 'good', icons.item[e.item]);
        break;
      }
      case 'collect': {
        const p = farm.toScreen(e.x, e.z, 2);
        floatAt(p.x, p.y, e.items.map(([k, n]) => `${itemIco(k)}+${n}`).join(' '));
        farm.poke(e.x, e.z);
        e.items.forEach(([k], i) => flyIcon(icons.item[k], p, storageTab(), i * 90));
        break;
      }
      case 'coins': {
        sound.play('coin');
        const coinEl = document.querySelector<HTMLElement>('.coins') as HTMLElement;
        const start =
          from ?? (at ? farm.toScreen(at.x, at.z, 1) : { x: innerWidth / 2, y: innerHeight / 2 });
        for (let i = 0; i < Math.min(6, 2 + Math.floor(e.amount / 50)); i++)
          flyIcon(
            icons.coin,
            { x: start.x + (Math.random() - 0.5) * 40, y: start.y },
            coinEl,
            i * 60,
          );
        floatAt(start.x, start.y - 10, `${ico(icons.coin)}+${fmt(e.amount)}`);
        break;
      }
      case 'levelup':
        sound.play('level');
        farm.shake(0.35);
        showLevelUp(e.level);
        break;
      case 'neworder':
        toast(
          '새 주문이 들어왔어요',
          'info',
          icons.villager[state.orders.find((o) => o.id === e.id)?.villager ?? 0],
        );
        break;
      case 'orderexpired':
        toast('특급 주문 하나가 시간이 지나 취소됐어요', 'bad');
        break;
      case 'newday':
        toast(
          `${e.day}일차 · ${WEATHER_NAME[state.weather]} — ${WEATHER_DESC[state.weather]}`,
          'info',
          undefined,
          3000,
        );
        break;
      case 'newseason':
        showSeason(e.season, e.withered);
        break;
      case 'crow':
        toast('까마귀가 내려앉았어요! 클릭해서 쫓아요', 'bad', undefined, 2400);
        break;
      case 'crowate':
        toast(
          '앗, 까마귀가 작물을 먹어 버렸어요… 허수아비를 세워요',
          'bad',
          icons.building.scarecrow,
          2600,
        );
        break;
      case 'shoo': {
        farm.effectShoo(e.x, e.z);
        const p = farm.toScreen(e.x, e.z, 1);
        floatAt(p.x, p.y, '훠이!');
        break;
      }
      case 'bug':
        if (Math.random() < 0.5)
          toast('작물에 벌레가 생겼어요! 수확 도구로 잡아요', 'bad', undefined, 2200);
        break;
      case 'ship':
        toast(
          e.arrived ? '화물선이 도착했어요! 주문 탭에서 상자를 채워요' : '화물선이 떠났어요',
          e.arrived ? 'good' : 'info',
          undefined,
          2800,
        );
        break;
      case 'shipdone':
        confetti();
        toast(`화물선 출항! +${fmt(e.reward)} 코인`, 'good', icons.coin, 3000);
        break;
      case 'festivaldone':
        confetti();
        toast(`축제 대성공! +${fmt(e.reward)} 코인`, 'good', icons.star, 3000);
        break;
      case 'raidwarn':
        sound.play('horn');
        farm.focusOn(Math.cos(e.angle) * 22, Math.sin(e.angle) * 22);
        toast(
          `🏴 해적선이 나타났어요! ${M.RAID_WARN}초 뒤 상륙해요 — 성벽·망루로 막아요`,
          'bad',
          undefined,
          4200,
        );
        break;
      case 'raidstart':
        farm.shake(0.3);
        if (state.army.units.some((u) => u.boss))
          toast(
            '☠ 해적 선장이 나타났어요! 체력이 아주 높아요 — 다 같이 공격!',
            'bad',
            undefined,
            3500,
          );
        toast(
          `해적 ${e.count}명 상륙! ${farm.mode === 'walk' ? 'Space로 칼을 휘둘러요' : '해적을 클릭해 까마귀로 쪼거나 V로 직접 싸워요'}`,
          'bad',
          undefined,
          3200,
        );
        break;
      case 'raidend':
        sound.play(e.won ? 'win' : 'lose');
        if (e.won) confetti();
        openModal(
          `<div class="hero sicon">${e.won ? '🏰' : '🏴'}</div><h2>${e.won ? '영지를 지켜 냈어요!' : '해적이 물러갔어요'}</h2>
           <p>${e.won ? '해적을 모두 물리쳤어요.' : `해적에게 ${fmt(e.lost)}코인을 빼앗겼어요. 성벽을 쌓으면 약탈을 막을 수 있어요.`}</p>
           <div class="stats"><div><b>${e.killed}</b><span>물리친 해적</span></div><div><b>${fmt(e.reward)}</b><span>보상 코인</span></div><div><b>${state.army.wave}</b><span>다음 침략 단계</span></div></div>
           <div class="buttons"><button class="btn orange" data-close>좋아요</button></div>`,
          bindClose,
        );
        break;
      case 'arrow':
        sound.play(e.cannon ? 'cannon' : 'arrow');
        if (e.cannon) farm.shake(0.25);
        farm.effectShot(e.fx, e.fz, e.tx, e.tz, e.cannon);
        break;
      case 'unitdown': {
        sound.play('hit', 0.8);
        farm.effectDown(e.x, e.z, e.side);
        if (e.side === 'soldier') toast('병사 한 명이 쓰러졌어요', 'bad', undefined, 1800);
        if (e.loot > 0) {
          const p = worldToScreen(e.x, e.z);
          floatAt(p.x, p.y, `${ico(icons.coin)}+${fmt(e.loot)} 되찾음`);
        }
        break;
      }
      case 'loot': {
        sound.play('bad');
        const p = worldToScreen(e.x, e.z);
        floatAt(p.x, p.y, `${ico(icons.coin)}-${fmt(e.amount)}`);
        toast(
          `해적이 ${fmt(e.amount)}코인을 훔쳐 달아나요! 쫓아가 물리치면 되찾아요`,
          'bad',
          undefined,
          2600,
        );
        break;
      }
      case 'wallhit':
        farm.effectHit(e.x, e.z);
        break;
      case 'herohit': {
        sound.play('hit');
        farm.shake(0.12);
        const p = worldToScreen(e.x, e.z);
        floatAt(p.x, p.y, e.count > 1 ? `명중 ×${e.count}!` : '명중!');
        break;
      }
      case 'funstart': {
        sound.play('event');
        const msg: Record<G.FunKind, string> = {
          butterfly: '✨ 황금 나비가 날아왔어요! 클릭해서 잡으면 코인을 줘요',
          merchant: `🛒 떠돌이 상인이 왔어요! ${e.item ? ITEMS[e.item].name : ''}을(를) 2배 값에 사요`,
          rainbow: '🌈 풍년 무지개! 잠깐 동안 작물이 2배 빨리 자라요',
          stars: '🌠 유성우! 농장에 떨어진 별을 클릭해 주워요',
        };
        toast(msg[e.kind], 'good', undefined, 3600);
        if (e.kind === 'merchant') resetSigs();
        break;
      }
      case 'funend':
        if (e.kind === 'merchant') resetSigs();
        if (e.got > 0)
          toast(
            `${F.FUN_NAME[e.kind]} 끝! 모두 ${fmt(e.got)}코인 얻었어요`,
            'good',
            icons.coin,
            2400,
          );
        else if (e.kind === 'butterfly')
          toast('황금 나비가 날아가 버렸어요…', 'info', undefined, 2000);
        break;
      case 'funcatch': {
        sound.play('event');
        farm.effectCatch(e.x, e.z, e.kind === 'butterfly' ? 2 : 0.8);
        const p = worldToScreen(e.x, e.z, e.kind === 'butterfly' ? 2.2 : 1);
        floatAt(p.x, p.y, e.kind === 'butterfly' ? '잡았다! ✨' : '⭐ 별 조각!');
        break;
      }
      case 'starfall':
        sound.play('click', 1.5);
        break;
      case 'combo': {
        const p = { x: innerWidth / 2, y: innerHeight * 0.62 };
        floatAt(p.x, p.y, `${e.n}콤보 보너스! ${ico(icons.coin)}+${fmt(e.coins)}`);
        break;
      }
      case 'discover':
        if (e.item !== 'golden')
          toast(`도감에 새로 등록: ${ITEMS[e.item].name}`, 'good', icons.item[e.item]);
        break;
      default:
        break;
    }
  }
}

// ---------- 모달 ----------
let online: Online | null = null;
function openModal(html: string, bind: (card: HTMLElement) => void, wide = false): void {
  online?.closed();
  modalOpen = true;
  const card = $('modal-card');
  card.classList.toggle('wide', wide);
  card.innerHTML = html;
  $('modal').hidden = false;
  bind(card);
}
function closeModal(): void {
  online?.closed();
  modalOpen = false;
  panelUid = null;
  $('modal').hidden = true;
}
$('modal').addEventListener('pointerdown', (e) => {
  if (e.target === $('modal')) closeModal();
});
const bindClose = (card: HTMLElement) =>
  card.querySelector('[data-close]')?.addEventListener('click', closeModal);

function confetti(): void {
  const cols = ['#ffd25a', '#8fd65c', '#f25c7a', '#5aaee8', '#ff9f43', '#ffffff'];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}vw`;
    c.style.background = cols[i % cols.length];
    c.style.setProperty('--dx', `${(Math.random() - 0.5) * 200}px`);
    c.style.setProperty('--rot', `${Math.random() * 900}deg`);
    c.style.animationDuration = `${1.6 + Math.random() * 1.6}s`;
    c.style.animationDelay = `${Math.random() * 0.4}s`;
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 3800);
  }
}

const unlockCard = (img: string, name: string, dim = false) =>
  `<div class="unlock ${dim ? 'dim' : ''}">${ico(img)}${name}</div>`;

function showLevelUp(level: number): void {
  const unlocks = [
    ...Object.values(CROPS)
      .filter((c) => c.unlockLevel === level)
      .map((c) => unlockCard(icons.item[c.id], `${c.name} 씨앗`)),
    ...Object.values(BUILDINGS)
      .filter((b) => b.unlockLevel === level)
      .map((b) => unlockCard(icons.building[b.id], b.name)),
  ];
  if (level === G.FESTIVAL_LEVEL) unlocks.push(unlockCard(icons.star, '계절 축제'));
  if (level === G.SHIP_LEVEL) unlocks.push(unlockCard(icons.coin, '화물선'));
  if (level === 10 || level === 25) unlocks.push(unlockCard(icons.villager[1], '주문 칸 +1'));
  confetti();
  openModal(
    `${ico(icons.star, 'hero')}<h2>레벨 ${level} 달성!</h2>
     ${unlocks.length ? `<p>새로 열렸어요</p><div class="unlocks">${unlocks.join('')}</div>` : '<p>농장이 무럭무럭 자라고 있어요.</p>'}
     <div class="buttons"><button class="btn orange" data-close>좋아요!</button></div>`,
    bindClose,
  );
  renderPicker();
}

function showSeason(se: Season, withered: number): void {
  const crops = CROP_ORDER.filter((c) => CROPS[c].seasons.includes(se));
  openModal(
    `<div class="hero sicon">${SVG[se]}</div><h2>${SEASON_NAME[se]}이 왔어요</h2>
     <p>${withered ? `제철이 지난 작물 ${withered}칸이 시들었어요. 수확 도구로 치워 주세요.<br/>` : ''}이번 계절에 심을 수 있는 작물</p>
     <div class="unlocks">${crops.map((c) => unlockCard(icons.item[c], CROPS[c].name, CROPS[c].unlockLevel > state.level)).join('')}</div>
     ${state.festival ? `<p><b>${G.FESTIVAL_NAME[se]}</b>가 열렸어요! 목표 탭에서 확인하세요.</p>` : ''}
     <div class="buttons"><button class="btn orange" data-close>좋아요</button></div>`,
    bindClose,
  );
}

function showBuyPlot(x: number, z: number): void {
  const price = G.plotPrice(state);
  const short = state.coins < price;
  openModal(
    `${ico(icons.coin, 'hero')}<h2>땅 넓히기</h2>
     <p>울타리 밖 ${PLOT}×${PLOT} 구역을 <b>${fmt(price)}코인</b>에 살까요?<br/>지금 가진 코인: ${fmt(state.coins)}</p>
     <div class="buttons"><button class="btn ghost" data-close>취소</button><button class="btn green" data-yes ${short ? 'disabled' : ''}>${short ? '코인 부족' : '구매하기'}</button></div>`,
    (card) => {
      bindClose(card);
      card.querySelector('[data-yes]')?.addEventListener('click', () => {
        const r = G.buyPlot(state, x, z);
        closeModal();
        if (r.ok) {
          toast('새 땅을 샀어요!', 'good', icons.tool.till);
          const [ox, oz] = G.plotOrigin(x, z);
          for (const [dx, dz] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ])
            farm.effectBuild(ox + dx, oz + dz);
          handleEvents(r.events);
        } else toast(r.reason, 'bad');
      });
    },
  );
}

function recipeRow(b: G.Building, i: number): string {
  const r = BUILDINGS[b.type].recipes[i];
  const ins = Object.entries(r.inputs) as [ItemId, number][];
  const can = ins.every(([k, n]) => state.inv[k] >= n);
  const cur = b.recipe === i;
  const status = cur ? (b.working ? ' · 만드는 중' : can ? '' : ' · 재료 부족') : '';
  return `<button class="recipe ${cur ? 'on' : ''}" data-recipe="${i}">
    <span class="ins">${ins.length ? ins.map(([k, n]) => `<span class="chip ${state.inv[k] >= n ? 'ok' : 'lack'}">${itemIco(k)}${n}</span>`).join('') : '<span class="free">재료 없이</span>'}</span>
    <span class="arrow">→</span>
    <span class="chip out">${itemIco(r.output)}${r.qty > 1 ? r.qty : ''}</span>
    <span class="time">${Math.round(G.recipeTime(b, i))}초${status}</span>
  </button>`;
}

function showBuilding(uid: number): void {
  const b = state.buildings.find((q) => q.uid === uid);
  if (!b) return closeModal();
  const def = BUILDINGS[b.type];
  const r = def.recipes[b.recipe];
  const count = G.storedCount(b);
  const upCost = def.upgrade[b.level - 1];
  const out = Object.entries(b.out) as [ItemId, number][];
  const radius = G.effectRadius(b);
  const ts = M.towerStats(b);
  const radiusText = radius
    ? `<p class="small">영향 범위: 주변 ${radius * 2 + 1}×${radius * 2 + 1}칸</p>`
    : ts
      ? `<p class="small">사거리 ${ts.range}m · 공격력 ${ts.dmg}${ts.splash ? ' · 범위 공격' : ''} · ${ts.cd}초마다</p>`
      : b.type === 'barracks'
        ? `<p class="small">병사 ${b.level * 2}명 · 침략 때 해적이 오는 쪽으로 나가 싸워요</p>`
        : b.type === 'wall'
          ? `<p class="small">성벽 내구도 +${80 * b.level} (전체 ${Math.round(state.army.wallHp)}/${M.wallMax(state)})</p>`
          : '';
  let upText = '';
  if (def.upgrade.length) {
    const what = def.recipes.length
      ? '생산 20% 빨라짐 · 보관 +2'
      : def.category === 'military'
        ? b.type === 'barracks'
          ? '병사 +2'
          : b.type === 'wall'
            ? '내구도 +80'
            : '공격력 증가'
        : '영향 범위 확대';
    upText = upCost
      ? `<div class="upgrade"><div><b>${b.level + 1}단계로 업그레이드</b><span>${what}</span></div><button class="btn green small-btn" data-upgrade ${state.coins < upCost ? 'disabled' : ''}>${ico(icons.coin)}${fmt(upCost)}</button></div>`
      : '<div class="upgrade"><div><b>최고 단계</b><span>더 이상 업그레이드할 수 없어요</span></div></div>';
  }
  const stars = def.upgrade.length ? `${'★'.repeat(b.level)}${'☆'.repeat(3 - b.level)}` : '';
  openModal(
    `${ico(icons.building[b.type], 'hero')}<h2>${def.name} <span class="lvl">${stars}</span></h2>
     <p>${esc(def.desc)}</p>${radiusText}
     ${def.recipes.length ? `<div class="recipes">${def.recipes.map((_, i) => recipeRow(b, i)).join('')}</div>` : ''}
     ${r ? `<div class="prog"><i style="width:${b.working ? (b.progress / G.recipeTime(b)) * 100 : 0}%"></i></div><p class="small">보관함 ${count}/${G.buildingCapacity(b)}</p>` : ''}
     ${out.length ? `<div class="unlocks">${out.map(([k, n]) => unlockCard(icons.item[k], `${ITEMS[k].name} ×${n}`)).join('')}</div>` : ''}
     ${upText}
     <div class="buttons">${out.length ? '<button class="btn orange" data-collect>모두 거두기</button>' : ''}<button class="btn ghost" data-close>닫기</button></div>`,
    (card) => {
      bindClose(card);
      card.querySelector('[data-collect]')?.addEventListener('click', () => {
        const res = G.collect(state, b.x, b.z);
        if (res.ok) handleEvents(res.events);
        else toast(res.reason, 'bad');
        if (!modalOpen || panelUid === uid) showBuilding(uid);
      });
      card.querySelector('[data-upgrade]')?.addEventListener('click', () => {
        const res = G.upgradeBuilding(state, uid);
        if (res.ok) {
          farm.effectBuild(b.x, b.z);
          farm.poke(b.x, b.z);
          toast(`${def.name} ${b.level}단계!`, 'good', icons.building[b.type]);
          handleEvents(res.events);
        } else toast(res.reason, 'bad');
        if (!modalOpen || panelUid === uid) showBuilding(uid);
      });
      card.querySelectorAll<HTMLElement>('[data-recipe]').forEach((el) =>
        el.addEventListener('click', () => {
          G.setRecipe(state, uid, Number(el.dataset.recipe));
          showBuilding(uid);
        }),
      );
    },
    true,
  );
  panelUid = uid;
}

// ---------- 창 접기 ----------
const FOLD_KEY = 'yoonsung-farm-fold';
const fold = { side: innerWidth < 700, tools: false, guide: false };
try {
  Object.assign(fold, JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}'));
} catch {
  /* 기본값 */
}
function applyFold(): void {
  $('side').classList.toggle('folded', fold.side);
  $('toolbar').classList.toggle('folded', fold.tools);
  $('guide').classList.toggle('folded', fold.guide);
  $('side-toggle').title = fold.side
    ? '오른쪽 창 펴기 (C: 모두 펴기)'
    : '오른쪽 창 접기 (C: 모두 접기)';
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(fold));
  } catch {
    /* 저장 불가 */
  }
}
function setFold(k: keyof typeof fold): void {
  fold[k] = !fold[k];
  applyFold();
}
/** C: 하나라도 펴져 있으면 모두 접고, 다 접혀 있으면 모두 편다. */
function toggleAllFold(): void {
  const v = !(fold.side && fold.tools && fold.guide);
  fold.side = fold.tools = fold.guide = v;
  applyFold();
  toast(v ? '창을 모두 접었어요 (C로 다시 펴기)' : '창을 모두 폈어요', 'info', undefined, 1400);
}
$('side-toggle').addEventListener('click', () => setFold('side'));
$('tools-toggle').addEventListener('click', () => setFold('tools'));
$('guide-face').addEventListener('click', () => setFold('guide'));
// 탭을 누르면 접힌 창이 자동으로 펴진다
$('side').addEventListener('click', (e) => {
  if (fold.side && (e.target as HTMLElement).closest('.tabs')) setFold('side');
});
applyFold();

// ---------- 까마귀 모드 · 걷기 모드 ----------
const MODE_SVG = {
  crow: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#3a3f4a"/><path d="M6 18c4-1 6-5 10-5s7 3 10 2c-2 3-5 4-8 4l-2 4-2-4c-3 0-6 0-8-1z" fill="#111"/><circle cx="20" cy="14.5" r="1.2" fill="#fff"/><path d="M23 15l4 1-4 1z" fill="#f2a33a"/></svg>',
  walk: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#fff8e7"/><circle cx="16" cy="11" r="4.5" fill="#f2c9a5"/><path d="M10 9.5h12l-1.5-3h-9z" fill="#d9b25e"/><path d="M11 25l2-7h6l2 7" fill="none" stroke="#6b4a2a" stroke-width="2.4" stroke-linecap="round"/><rect x="12" y="15" width="8" height="5" rx="2" fill="#5f8f3e"/></svg>',
};
function renderMode(): void {
  const walk = farm.mode === 'walk';
  $('mode-icon').innerHTML = walk ? MODE_SVG.walk : MODE_SVG.crow;
  $('mode-name').textContent = walk ? '걷기 모드' : '까마귀 모드';
  $('mode-btn').classList.toggle('walk', walk);
}
function toggleMode(): void {
  farm.setMode(farm.mode === 'walk' ? 'crow' : 'walk');
  renderMode();
  toast(
    farm.mode === 'walk'
      ? '걷기 모드: WASD로 걷고 Shift로 달려요. 남쪽 시장에선 더 비싸게 팔아요!'
      : '까마귀 모드: 하늘에서 농장 전체를 내려다봐요',
    'info',
    icons.villager[GUIDE_FACE],
    2600,
  );
}
$('mode-btn').addEventListener('click', toggleMode);
$('robot-btn').addEventListener('click', toggleRobot);

function heroStrike(): void {
  const at = farm.heroSwing();
  if (!at) return;
  sound.play('sword');
  handleEvents(M.heroAttack(state, at.x, at.z, M.heroPower(state), 1.6));
}

/** 걷기 모드에서 앞 칸과 상호작용: 건물 창 열기 / 작물 수확 / 시장. */
function interact(): void {
  if (farm.heroPlace() === 'market') {
    setTab('storage');
    toast(
      `시장 상인: "어서 오세요! 여기선 ${MARKET_BONUS * 100}% 더 쳐 드려요"`,
      'good',
      icons.villager[4],
    );
    return;
  }
  const t = farm.heroTile();
  if (!t) return;
  const b = G.buildingAt(state, t.x, t.z);
  if (b) return showBuilding(b.uid);
  const tile = G.tileAt(state, t.x, t.z);
  if (tile?.crop && tile.crop.growth >= 1) {
    const r = G.harvest(state, t.x, t.z);
    if (r.ok) handleEvents(r.events, t);
    else toast(r.reason, 'bad');
  }
}

const MARKET_BONUS = 0.15;
let atMarket = false;
function updateWalk(): void {
  const here = farm.mode === 'walk' && farm.heroPlace() === 'market';
  if (here !== atMarket) {
    atMarket = here;
    G.setMarketBonus(here ? MARKET_BONUS : 0);
    resetSigs();
    if (here)
      toast(
        `시장에 왔어요! 지금 팔면 판매가 +${MARKET_BONUS * 100}%`,
        'good',
        icons.villager[4],
        2600,
      );
  }
  const hint = $('walk-hint');
  let text = '';
  if (farm.mode === 'walk') {
    if (state.army.raid?.phase === 'fight')
      text = '<kbd>Space</kbd>칼 휘두르기 · <kbd>Shift</kbd>달리기';
    else if (here) text = '<kbd>F</kbd>시장에서 팔기 (판매가 +15%)';
    else {
      const t = farm.heroTile();
      const b = t && G.buildingAt(state, t.x, t.z);
      const tile = t && G.tileAt(state, t.x, t.z);
      if (b) text = `<kbd>F</kbd>${BUILDINGS[b.type].name} 살펴보기`;
      else if (tile?.crop && tile.crop.growth >= 1) text = '<kbd>F</kbd>수확하기';
    }
  }
  if (hint.innerHTML !== text) hint.innerHTML = text;
  hint.hidden = !text;
}

function renderFun(): void {
  const a = state.fun.active;
  const el = $('funbar');
  if (!a || state.army.raid) {
    el.hidden = true;
    return;
  }
  const left = Math.ceil(F.funLeft(state));
  const text: Record<G.FunKind, string> = {
    butterfly: a.caught ? '✨ 황금 나비를 잡았어요!' : '✨ 황금 나비를 클릭해 잡아요!',
    merchant: `🛒 떠돌이 상인: ${a.item ? ITEMS[a.item].name : ''} 판매가 ×2 (창고 탭에서 팔기)`,
    rainbow: '🌈 풍년 무지개: 작물이 2배 빨리 자라요',
    stars: `🌠 유성우: 반짝이는 별을 클릭! (${a.got ? `${fmt(a.got)}코인 모음` : '아직 0개'})`,
  };
  const html = `<b>${text[a.type]}</b><span>${left}초 남음</span>`;
  if (el.innerHTML !== html) el.innerHTML = html;
  el.hidden = false;
}

function renderRaid(): void {
  const r = state.army.raid;
  const el = $('raid');
  if (!r) {
    el.hidden = true;
    return;
  }
  const pirates = state.army.units.filter((u) => u.side === 'pirate').length;
  const max = M.wallMax(state);
  const html =
    r.phase === 'coming'
      ? `<b>🏴 해적선 접근! ${Math.ceil(r.t)}초 뒤 상륙</b><span>${r.wave}차 침략 · 해적 ${M.raidStrength(r.wave, state.level).count}명</span>`
      : `<b>⚔ 해적과 전투 중 · 남은 해적 ${pirates}명</b><span>물리친 해적 ${r.killed} · ${max ? `성벽 ${Math.round(state.army.wallHp)}/${max}` : '성벽 없음 — 약탈 위험!'}</span>${max ? `<div class="wallbar"><i style="width:${(state.army.wallHp / max) * 100}%"></i></div>` : ''}`;
  if (el.innerHTML !== html) el.innerHTML = html;
  el.hidden = false;
}

// ---------- 설정 ----------
type QualitySetting = 'auto' | Quality;
interface Settings {
  quality: QualitySetting;
  fps: boolean;
  replant: boolean;
  sfx: boolean;
  music: boolean;
}
const SETTINGS_KEY = 'yoonsung-farm-settings';
const settings: Settings = { quality: 'auto', fps: false, replant: true, sfx: true, music: true };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'));
} catch {
  /* 기본값 */
}
function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* 저장 불가 */
  }
}
const QUALITY_NAME: Record<QualitySetting, string> = {
  auto: '자동',
  high: '높음',
  medium: '보통',
  low: '낮음',
};
function applySettings(): void {
  farm.autoQuality = settings.quality === 'auto';
  if (settings.quality !== 'auto') farm.setQuality(settings.quality);
  $('fps').hidden = !settings.fps;
  sound.setSfx(settings.sfx);
  sound.setMusic(settings.music);
}
farm.onQualityChange = (q) => {
  if (settings.quality === 'auto' && started)
    toast(`그래픽 품질을 '${QUALITY_NAME[q]}'(으)로 자동 조정했어요`, 'info', undefined, 2200);
};

function settingsHtml(): string {
  const seg = (['auto', 'high', 'medium', 'low'] as QualitySetting[])
    .map(
      (q) =>
        `<button data-q="${q}" class="${settings.quality === q ? 'on' : ''}">${QUALITY_NAME[q]}</button>`,
    )
    .join('');
  return `<div class="settings">
    <div class="row"><div><b>그래픽 품질</b><span>지금: ${QUALITY_NAME[farm.quality]} · 자동은 버벅이면 알아서 낮춰요</span></div><div class="seg2">${seg}</div></div>
    <div class="row"><div><b>자동 다시 심기</b><span>모두 거두기(H) 후 같은 씨앗을 바로 심어요</span></div><button class="switch ${settings.replant ? 'on' : ''}" data-set="replant" aria-label="자동 다시 심기"></button></div>
    <div class="row"><div><b>효과음</b><span>수확·동전·칼·대포 소리</span></div><button class="switch ${settings.sfx ? 'on' : ''}" data-set="sfx" aria-label="효과음"></button></div>
    <div class="row"><div><b>배경 음악</b><span>낮·밤·전투마다 분위기가 바뀌어요</span></div><button class="switch ${settings.music ? 'on' : ''}" data-set="music" aria-label="배경 음악"></button></div>
    <div class="row"><div><b>FPS 표시</b><span>초당 프레임 수를 위쪽에 보여 줘요</span></div><button class="switch ${settings.fps ? 'on' : ''}" data-set="fps" aria-label="FPS 표시"></button></div>
  </div>`;
}
function bindSettings(card: HTMLElement): void {
  card.querySelectorAll<HTMLElement>('[data-q]').forEach((b) =>
    b.addEventListener('click', () => {
      settings.quality = b.dataset.q as QualitySetting;
      saveSettings();
      applySettings();
      card.querySelector('.settings')!.outerHTML = settingsHtml();
      bindSettings(card);
    }),
  );
  card.querySelectorAll<HTMLElement>('[data-set]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.set as 'fps' | 'replant' | 'sfx' | 'music';
      settings[k] = !settings[k];
      saveSettings();
      applySettings();
      b.classList.toggle('on', settings[k]);
    }),
  );
}

// ---------- 모두 거두기 ----------
function harvestEverything(): void {
  if (!G.readyCount(state)) {
    toast('지금 거둘 것이 없어요', 'info');
    return;
  }
  const r = G.harvestAll(state, settings.replant);
  comboPaused = true; // 모두 거두기는 콤보로 치지 않는다
  // 화면 연출은 앞쪽 몇 개만 (DOM을 너무 많이 만들지 않게)
  let shown = 0;
  const rest: G.GameEvent[] = [];
  for (const e of r.events) {
    if (e.type === 'harvest' || e.type === 'collect') {
      if (shown++ < 10) handleEvents([e]);
      else {
        farm.poke(e.x, e.z);
        if (e.type === 'harvest' && shown < 30) farm.effectHarvest(e.x, e.z, e.item, e.golden);
      }
    } else rest.push(e);
  }
  handleEvents(rest);
  comboPaused = false;
  sound.play('coin');
  const parts = [
    r.crops && `작물 ${r.crops}칸`,
    r.buildings && `건물 ${r.buildings}곳`,
    r.replanted && `다시 심기 ${r.replanted}칸`,
  ].filter(Boolean);
  if (parts.length) toast(`모두 거뒀어요 · ${parts.join(' · ')}`, 'good');
  if (r.full) toast('창고가 가득 찼어요! 팔거나 창고를 넓혀 주세요', 'bad');
  renderTools();
}
$('harvest-all').addEventListener('click', harvestEverything);
$('home-btn').addEventListener('click', () => farm.setMode(farm.mode));

function showMenu(): void {
  const st = state.stats;
  openModal(
    `${ico(icons.villager[GUIDE_FACE], 'hero')}<h2>윤성이네 농장</h2>
     <p>${G.year(state)}년차 ${SEASON_NAME[G.season(state)]} · ${state.day}일차 · 레벨 ${state.level}</p>
     <div class="stats"><div><b>${fmt(st.harvested)}</b><span>수확</span></div><div><b>${fmt(st.crafted)}</b><span>가공</span></div><div><b>${fmt(st.ordersDone)}</b><span>주문 완료</span></div>
     <div><b>${st.golden}</b><span>황금 작물</span></div><div><b>${st.ships}</b><span>화물선</span></div><div><b>${st.festivals}</b><span>축제</span></div></div>
     ${settingsHtml()}
     <div class="buttons"><button class="btn ghost" data-reset>처음부터</button><button class="btn orange" data-close>계속하기</button></div>
     <p style="margin:14px 0 0;font-size:12.5px">진행 상황은 이 브라우저에 자동 저장돼요.</p>`,
    (card) => {
      bindClose(card);
      bindSettings(card);
      card.querySelector('[data-reset]')?.addEventListener('click', () => {
        openModal(
          '<h2>정말 처음부터?</h2><p>지금 농장은 모두 사라져요.</p><div class="buttons"><button class="btn ghost" data-close>아니요</button><button class="btn orange" data-yes>새로 시작</button></div>',
          (c2) => {
            bindClose(c2);
            c2.querySelector('[data-yes]')?.addEventListener('click', () => {
              clearSave();
              state = G.newGame();
              closeModal();
              resetSigs();
              renderTools();
              toast('새 농장을 시작했어요', 'good');
            });
          },
        );
      });
    },
  );
}
$('menu-btn').addEventListener('click', showMenu);
$('weather-pill').addEventListener('click', () => {
  const se = G.season(state);
  openModal(
    `<div class="hero sicon">${SVG[state.weather]}</div><h2>${WEATHER_NAME[state.weather]}</h2><p>${WEATHER_DESC[state.weather]}</p>
     <p class="small">${G.year(state)}년차 ${SEASON_NAME[se]} ${G.seasonDay(state)}/${SEASON_DAYS}일 · 내일 예보: <b>${WEATHER_NAME[state.forecast]}</b></p>
     <p>이번 계절 작물</p>
     <div class="unlocks">${CROP_ORDER.filter((c) => CROPS[c].seasons.includes(se))
       .map((c) => unlockCard(icons.item[c], CROPS[c].name, CROPS[c].unlockLevel > state.level))
       .join('')}</div>
     <div class="buttons"><button class="btn orange" data-close>닫기</button></div>`,
    bindClose,
  );
});

// ---------- 도구 ----------
function renderTools(): void {
  $('tools').innerHTML = TOOLS.map(
    (t, i) =>
      `<button class="tool ${t.id === tool ? 'on' : ''}" data-tool="${t.id}" aria-label="${t.name}" title="${t.name} (${i + 1})"><kbd>${i + 1}</kbd>${ico(icons.tool[t.id])}<span>${t.name}</span>${t.id === 'fert' ? `<em class="cnt">${state.inv.fertilizer}</em>` : ''}</button>`,
  ).join('');
  renderPicker();
}

function renderPicker(): void {
  const p = $('picker');
  const se = G.season(state);
  p.classList.toggle('stack', tool === 'build');
  if (tool === 'plant') {
    p.innerHTML = CROP_ORDER.map((id) => {
      const c = CROPS[id];
      const locked = state.level < c.unlockLevel;
      const off = !c.seasons.includes(se);
      const seasons = c.seasons.map((q) => SEASON_NAME[q]).join('·');
      return `<button class="pick ${id === cropSel ? 'on' : ''} ${locked ? 'locked' : ''} ${off && !locked ? 'off' : ''}" data-crop="${id}" data-lock="Lv ${c.unlockLevel}" title="${seasons} · ${c.growTime}초 · 수확 ${c.yield}개${c.regrow ? ' · 다시 자람' : ''}">
          ${itemIco(id)}<span class="nm">${c.name}</span><span class="cost">${ico(icons.coin)}${c.seedCost} · ${seasons}</span></button>`;
    }).join('');
  } else if (tool === 'build') {
    const cats = (Object.keys(CATEGORY_NAME) as BuildingCategory[])
      .map(
        (k) =>
          `<button class="cat ${k === buildCat ? 'on' : ''}" data-cat="${k}">${CATEGORY_NAME[k]}</button>`,
      )
      .join('');
    const picks = BUILDING_ORDER.filter((id) => BUILDINGS[id].category === buildCat)
      .map((id) => {
        const b = BUILDINGS[id];
        const locked = state.level < b.unlockLevel;
        return `<button class="pick ${id === buildSel ? 'on' : ''} ${locked ? 'locked' : ''}" data-build="${id}" data-lock="Lv ${b.unlockLevel}" title="${esc(b.desc)}">
          ${ico(icons.building[id])}<span class="nm">${b.name}</span><span class="cost">${ico(icons.coin)}${fmt(b.cost)}</span></button>`;
      })
      .join('');
    p.innerHTML = `<div class="cats">${cats}</div><div class="picks">${picks}</div>`;
  } else p.innerHTML = '';
}

function setTool(t: ToolId): void {
  tool = t;
  renderTools();
  if (t === 'fert' && state.inv.fertilizer === 0)
    toast(
      state.level >= 5
        ? '비료가 없어요. 퇴비통(건설 → 농사 설비)에서 만들어요'
        : '비료는 레벨 5에 퇴비통을 지으면 만들 수 있어요',
      'info',
      icons.item.fertilizer,
      2600,
    );
}

$('tools').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
  if (b) setTool(b.dataset.tool as ToolId);
});
$('picker').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const c = el.closest<HTMLElement>('[data-crop]');
  const b = el.closest<HTMLElement>('[data-build]');
  const cat = el.closest<HTMLElement>('[data-cat]');
  if (c) {
    cropSel = c.dataset.crop as CropId;
    const def = CROPS[cropSel];
    if (!def.seasons.includes(G.season(state)))
      toast(
        `${def.name}는 ${def.seasons.map((q) => SEASON_NAME[q]).join('·')} 작물이에요. 온실 안에서는 언제든 키울 수 있어요`,
        'info',
        icons.item[cropSel],
        2600,
      );
  }
  if (b) {
    buildSel = b.dataset.build as BuildingId;
    toast(BUILDINGS[buildSel].desc, 'info', icons.building[buildSel], 2400);
  }
  if (cat) {
    buildCat = cat.dataset.cat as BuildingCategory;
    const first = BUILDING_ORDER.find((id) => BUILDINGS[id].category === buildCat);
    if (first && BUILDINGS[buildSel].category !== buildCat) buildSel = first;
  }
  renderPicker();
});

window.addEventListener('keydown', (e) => {
  if (!started) return;
  if (e.code === 'Escape' && modalOpen) closeModal();
  if (modalOpen) return;
  const n = Number(e.key);
  if (n >= 1 && n <= TOOLS.length) setTool(TOOLS[n - 1].id);
  if (e.code === 'KeyP') setSpeed(speed === 0 ? 1 : 0);
  if (e.code === 'KeyH') harvestEverything();
  if (e.code === 'KeyR') farm.setMode(farm.mode);
  if (e.code === 'KeyV') toggleMode();
  if (e.code === 'KeyC') toggleAllFold();
  if (e.code === 'Space' && farm.mode === 'walk') {
    e.preventDefault();
    heroStrike();
  }
  if (e.code === 'KeyF' && farm.mode === 'walk') interact();
});

function setSpeed(v: number): void {
  speed = v;
  document
    .querySelectorAll<HTMLElement>('[data-speed]')
    .forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === v));
}
document
  .querySelectorAll<HTMLElement>('[data-speed]')
  .forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));

type Tab = 'orders' | 'storage' | 'goals';
function setTab(t: Tab): void {
  document
    .querySelectorAll<HTMLElement>('[data-tab]')
    .forEach((q) => q.classList.toggle('on', q.dataset.tab === t));
  $('tab-orders').hidden = t !== 'orders';
  $('tab-storage').hidden = t !== 'storage';
  $('tab-goals').hidden = t !== 'goals';
}
document
  .querySelectorAll<HTMLElement>('[data-tab]')
  .forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab as Tab)));

// ---------- 타일 조작 ----------
function handClick(x: number, z: number, drag: boolean, t: G.Tile): G.Result | null {
  if (!t.owned) {
    if (drag) return null;
    if (G.canBuyPlot(state, x, z)) showBuyPlot(x, z);
    else toast('울타리와 맞닿은 구역부터 살 수 있어요');
    return null;
  }
  if (t.crop?.bug) return G.removeBug(state, x, z);
  if (t.crop?.withered) {
    const r = G.removeAt(state, x, z);
    if (r.ok) farm.effectTill(x, z);
    return r;
  }
  if (t.crop && t.crop.growth >= 1) return G.harvest(state, x, z);
  const b = G.buildingAt(state, x, z);
  if (b) {
    if (G.storedCount(b) > 0) return G.collect(state, x, z);
    if (drag) return null;
    const def = BUILDINGS[b.type];
    if (b.type === 'lamp')
      toast(
        `가로등 · 마을 밝기 ${Math.round(G.villageLight(state) * 100)}% (가로등 ${state.buildings.filter((q) => q.type === 'lamp').length}개) — 밤에 주변 5×5칸을 지켜요`,
        'info',
        icons.building.lamp,
        3200,
      );
    else if (def.category === 'decor')
      toast(`${def.name} · ${def.desc}`, 'info', icons.building[b.type]);
    else showBuilding(b.uid);
    return null;
  }
  if (drag) return null;
  if (t.crop)
    toast(
      `${CROPS[t.crop.id].name}가 자라는 중이에요 (${Math.floor(t.crop.growth * 100)}%)`,
      'info',
      icons.item[t.crop.id],
    );
  else if (t.soil) toast('심기 도구(3)로 씨앗을 심어요', 'info', icons.tool.plant);
  else toast('밭 갈기(2)로 밭을 만들거나 건설(6)로 건물을 지어요', 'info', icons.tool.till);
  return null;
}

function applyTool(x: number, z: number, drag: boolean): void {
  const t = G.tileAt(state, x, z);
  if (!t) return;
  // 까마귀는 어떤 도구로든 쫓을 수 있다
  if (G.crowAt(state, x, z)) {
    const r = G.shooCrow(state, x, z);
    if (r.ok) handleEvents(r.events, { x, z });
    return;
  }
  let r: G.Result | null = null;
  switch (tool) {
    case 'hand':
      r = handClick(x, z, drag, t);
      break;
    case 'till':
      r = G.till(state, x, z);
      if (r.ok) farm.effectTill(x, z);
      break;
    case 'plant':
      if (t.owned && !t.soil && !t.building && !t.crop) {
        const def = CROPS[cropSel];
        if (
          state.level >= def.unlockLevel &&
          G.canGrowHere(state, x, z, cropSel) &&
          G.till(state, x, z).ok
        )
          farm.effectTill(x, z);
      }
      r = G.plant(state, x, z, cropSel);
      if (r.ok) farm.poke(x, z);
      break;
    case 'water':
      r = G.water(state, x, z);
      if (r.ok) farm.effectWater(x, z);
      break;
    case 'fert':
      r = G.fertilize(state, x, z);
      if (r.ok) farm.effectTill(x, z);
      break;
    case 'build':
      if (drag) return;
      r = G.build(state, x, z, buildSel);
      if (r.ok) {
        farm.effectBuild(x, z);
        toast(
          buildSel === 'lamp'
            ? `가로등을 세웠어요! 마을 밝기 ${Math.round(G.villageLight(state) * 100)}%`
            : `${BUILDINGS[buildSel].name}을 지었어요!`,
          'good',
          icons.building[buildSel],
        );
      }
      break;
    case 'remove':
      if (drag) return;
      r = G.removeAt(state, x, z);
      if (r.ok) farm.effectTill(x, z);
      break;
  }
  if (!r) return;
  if (r.ok) {
    const sfx = {
      till: 'till',
      plant: 'plant',
      water: 'water',
      fert: 'till',
      build: 'build',
      remove: 'till',
    } as const;
    if (tool !== 'hand') sound.play(sfx[tool]);
    if (tool === 'build') farm.shake(0.15);
    handleEvents(r.events, { x, z });
  } else if (!drag) {
    sound.play('bad');
    toast(r.reason, 'bad');
  }
}

function buildingStatus(b: G.Building): string {
  const def = BUILDINGS[b.type];
  if (def.category === 'decor') return `아름다움 +${def.beauty}`;
  const r = def.recipes[b.recipe];
  if (!r) return def.desc;
  if (b.working) return `만드는 중 (${Math.ceil(G.recipeTime(b) - b.progress)}초 남음)`;
  if (G.storedCount(b) + r.qty > G.buildingCapacity(b)) return '가득 찼어요! 클릭해서 거두세요';
  const need = Object.entries(r.inputs)
    .map(([k, n]) => `${ITEMS[k as ItemId].name} ${n}`)
    .join(' + ');
  return `재료를 기다려요 (${need})`;
}

let pointerDown = false;
let lastCell = '';
const canvas = farm.renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (!started || modalOpen || e.button !== 0) return;
  if (farm.hitButterfly(e.clientX, e.clientY)) {
    handleEvents(F.catchButterfly(state));
    return;
  }
  const cell = farm.pick(e.clientX, e.clientY);
  if (cell && F.starAt(state, cell.x, cell.z)) {
    handleEvents(F.catchStar(state, cell.x, cell.z));
    return;
  }
  const pirate = farm.pickPirate(e.clientX, e.clientY);
  if (pirate) {
    // 까마귀 모드: 해적을 쪼아요
    handleEvents(M.heroAttack(state, pirate.x, pirate.z, 6 + state.level * 0.3, 1.2));
    farm.effectHit(pirate.x, pirate.z);
    return;
  }
  pointerDown = true;
  const c = farm.pick(e.clientX, e.clientY);
  if (!c) return;
  lastCell = `${c.x},${c.z}`;
  applyTool(c.x, c.z, false);
});
window.addEventListener('pointerup', () => {
  pointerDown = false;
  lastCell = '';
});
let hoverCell: { x: number; z: number } | null = null;
let hoverPos = { x: 0, y: 0 };
canvas.addEventListener('pointerleave', () => (hoverCell = null));
canvas.addEventListener('pointermove', (e) => {
  if (!started || modalOpen) return;
  const c = farm.pick(e.clientX, e.clientY);
  hoverCell = c;
  hoverPos = { x: e.clientX, y: e.clientY };
  if (pointerDown && c && e.buttons === 1) {
    const key = `${c.x},${c.z}`;
    if (key !== lastCell) {
      lastCell = key;
      applyTool(c.x, c.z, true);
    }
  }
});

function cropTip(t: G.Tile): { html: string; tone: 'ok' | 'bad' | 'info' } {
  const c = t.crop as G.Crop;
  const def = CROPS[c.id];
  if (c.withered)
    return {
      html: `<div class="t">${itemIco(def.id)}시든 ${def.name}</div><div class="sub">수확 도구로 치워요</div>`,
      tone: tool === 'hand' || tool === 'remove' ? 'ok' : 'info',
    };
  if (c.bug)
    return {
      html: `<div class="t">${itemIco(def.id)}${def.name}에 벌레!</div><div class="sub">수확 도구로 잡아야 다시 자라요</div>`,
      tone: tool === 'hand' ? 'ok' : 'bad',
    };
  const ready = c.growth >= 1;
  const left = ((1 - c.growth) * def.growTime) / (c.watered ? 2 : 1) / (t.fert ? 1.25 : 1);
  let html = `<div class="t">${itemIco(def.id)}${def.name} ${ready ? '· 수확 가능!' : `· ${Math.floor(c.growth * 100)}%`}</div>`;
  if (!ready)
    html += `<div class="bar"><i style="width:${c.growth * 100}%"></i></div><div class="sub">${c.watered ? '촉촉해요' : '물을 주면 2배 빨라요'}${t.fert ? ' · 비료' : ''} · 약 ${Math.ceil(left)}초</div>`;
  else if (t.fert) html += '<div class="sub">비료 효과로 품질이 좋아요</div>';
  const tone =
    (tool === 'hand' && ready) || (tool === 'water' && !c.watered && !ready)
      ? 'ok'
      : tool === 'remove'
        ? 'bad'
        : 'info';
  return { html, tone };
}

function refreshHover(): void {
  const tip = $('tooltip');
  const c = hoverCell;
  if (!c || modalOpen) {
    farm.setHover(null, 'info');
    farm.showRange(0, 0, 0);
    tip.hidden = true;
    return;
  }
  const t = G.tileAt(state, c.x, c.z);
  if (!t) return;
  let cells: [number, number][] = [[c.x, c.z]];
  let tone: 'ok' | 'bad' | 'info';
  let html: string;
  let ghost: BuildingId | null = null;
  const b = G.buildingAt(state, c.x, c.z);
  if (G.crowAt(state, c.x, c.z)) {
    tone = 'bad';
    html = '<div class="t">까마귀!</div><div class="sub">클릭해서 쫓아요</div>';
  } else if (!t.owned) {
    const [ox, oz] = G.plotOrigin(c.x, c.z);
    cells = [
      [ox, oz],
      [ox + 1, oz],
      [ox, oz + 1],
      [ox + 1, oz + 1],
    ];
    const can = G.canBuyPlot(state, c.x, c.z);
    tone = can && tool === 'hand' ? 'ok' : 'bad';
    html = can
      ? `<div class="t">${ico(icons.coin)}판매 중인 땅 · ${fmt(G.plotPrice(state))}코인</div><div class="sub">수확 도구(1)로 클릭해서 구매</div>`
      : '<div class="t">아직 살 수 없는 땅</div><div class="sub">울타리와 맞닿은 땅부터 넓힐 수 있어요</div>';
  } else if (b) {
    const def = BUILDINGS[b.type];
    const r = def.recipes[b.recipe];
    html = `<div class="t">${ico(icons.building[b.type])}${def.name} ${def.upgrade.length ? '★'.repeat(b.level) : ''}</div>`;
    if (r) {
      html += `<div class="sub">${ITEMS[r.output].name} · 보관 ${G.storedCount(b)}/${G.buildingCapacity(b)}</div>`;
      html += b.working
        ? `<div class="bar"><i style="width:${(b.progress / G.recipeTime(b)) * 100}%"></i></div>`
        : `<div class="sub">${buildingStatus(b)}</div>`;
      html += '<div class="sub">클릭: 거두기 · 레시피 · 업그레이드</div>';
    } else html += `<div class="sub">${buildingStatus(b)}</div>`;
    tone = tool === 'hand' && G.storedCount(b) > 0 ? 'ok' : tool === 'remove' ? 'bad' : 'info';
  } else if (t.crop) {
    ({ html, tone } = cropTip(t));
  } else {
    html = t.soil
      ? `<div class="t">갈아 둔 밭${t.fert ? ' · 비료' : ''}</div>`
      : '<div class="t">빈 풀밭</div>';
    const def = CROPS[cropSel];
    const okTill = tool === 'till' && !t.soil;
    const okPlant =
      tool === 'plant' &&
      state.level >= def.unlockLevel &&
      state.coins >= def.seedCost &&
      G.canGrowHere(state, c.x, c.z, cropSel);
    const okFert = tool === 'fert' && t.soil && !t.fert && state.inv.fertilizer > 0;
    const okBuild =
      tool === 'build' &&
      state.level >= BUILDINGS[buildSel].unlockLevel &&
      state.coins >= BUILDINGS[buildSel].cost;
    if (tool === 'plant' && !G.canGrowHere(state, c.x, c.z, cropSel))
      html += `<div class="sub">${def.name}는 지금 제철이 아니에요</div>`;
    if (tool === 'build') ghost = buildSel;
    tone =
      okTill || okPlant || okBuild || okFert
        ? 'ok'
        : tool === 'remove' && t.soil
          ? 'bad'
          : tool === 'build' || tool === 'plant'
            ? 'bad'
            : 'info';
  }
  farm.setHover(cells, tone, ghost);
  // 영향 범위 미리 보기: 지으려는 건물 또는 가리킨 건물
  const rangeOf = b ?? (ghost ? ({ type: ghost, level: 1 } as G.Building) : null);
  const rr = rangeOf ? G.effectRadius(rangeOf) : 0;
  farm.showRange(c.x, c.z, rr);
  if (rangeOf?.type === 'lamp')
    html += `<div class="sub">불빛 범위 5×5칸 · 마을 밝기 ${Math.round(G.villageLight(state) * 100)}%</div>`;
  tip.innerHTML = html;
  tip.hidden = false;
  tip.style.left = `${Math.min(hoverPos.x, innerWidth - 260)}px`;
  tip.style.top = `${Math.min(hoverPos.y, innerHeight - 130)}px`;
}

// ---------- 패널 ----------
const lastSig = { orders: '', inv: '', goals: '', ship: '', defense: '' };
function resetSigs(): void {
  lastSig.orders = lastSig.inv = lastSig.goals = lastSig.ship = lastSig.defense = '';
}

/** 게임 안 시간으로 남은 시간 표시. */
const timeLeft = (sec: number) => {
  const h = Math.ceil(((sec / DAY_LENGTH) * 24) | 0);
  return h >= 1 ? `${h}시간` : '곧';
};

function renderShip(tNow: number): string {
  const sh = state.ship;
  if (!sh)
    return state.level >= G.SHIP_LEVEL
      ? `<div class="ship empty-ship">화물선이 ${timeLeft(state.nextShipAt - tNow)} 뒤에 와요</div>`
      : '';
  const crates = sh.crates
    .map((c, i) => {
      const cls = c.filled ? 'filled' : state.inv[c.item] >= c.qty ? 'can' : '';
      return `<button class="crate ${cls}" data-crate="${i}" ${c.filled ? 'disabled' : ''} title="${ITEMS[c.item].name} ${c.qty}개">${itemIco(c.item)}<span>${c.filled ? '✓' : `${Math.min(state.inv[c.item], c.qty)}/${c.qty}`}</span></button>`;
    })
    .join('');
  return `<div class="ship"><div class="ship-head"><b>화물선</b><span>${timeLeft(sh.leaveAt - tNow)} 뒤 출항 · ${ico(icons.coin)}${fmt(sh.reward)}</span></div><div class="crates">${crates}</div></div>`;
}

function renderOrder(o: G.Order, tNow: number): string {
  const v = VILLAGERS[o.villager];
  const can = G.canFulfill(state, o);
  const need = o.lines
    .map((l) => {
      const have = state.inv[l.item];
      return `<span class="chip ${have >= l.qty ? 'ok' : 'lack'}" title="${ITEMS[l.item].name}">${itemIco(l.item)}${Math.min(have, l.qty)}/${l.qty}</span>`;
    })
    .join('');
  const express = o.expires
    ? `<span class="express">특급 · ${timeLeft(o.expires - tNow)}</span>`
    : '';
  return `<div class="order ${can ? 'can' : ''} ${o.expires ? 'exp' : ''}">${ico(icons.villager[o.villager], 'face')}
    <div><div class="who">${esc(v.name)} ${express}</div><div class="need">${need}</div>
    <div class="foot"><span class="reward">${ico(icons.coin)}${fmt(o.reward)}<span class="xp">${ico(icons.star)}${o.xp}</span></span>
    <button class="deliver" data-order="${o.id}" ${can ? '' : 'disabled'}>납품</button></div></div>
    <button class="discard" data-discard="${o.id}" title="주문 거절" aria-label="주문 거절">✕</button></div>`;
}

function renderStorage(): string {
  const used = G.storageUsed(state);
  const shown = ITEM_ORDER.filter((k) => state.inv[k] > 0 || state.codex[k]);
  const upCost = G.storageUpgradeCost(state);
  const market =
    state.hot || state.glut
      ? `<div class="market">${state.hot ? `<span class="hot">${itemIco(state.hot)}오늘의 인기 ${ITEMS[state.hot].name} ×1.7</span>` : ''}${state.glut ? `<span class="glut">${itemIco(state.glut)}공급 과잉 ${ITEMS[state.glut].name} ×0.6</span>` : ''}</div>`
      : '';
  const items = shown
    .map((k) => {
      const it = ITEMS[k];
      const p = G.price(state, k);
      const trend = state.priceMult[k] - state.prevMult[k];
      const arrow =
        trend > 0.02
          ? '<span class="up">▲</span>'
          : trend < -0.02
            ? '<span class="down">▼</span>'
            : '';
      const has = state.inv[k];
      const tag =
        k === state.hot
          ? '<b class="tag hot">인기</b>'
          : k === state.glut
            ? '<b class="tag glut">과잉</b>'
            : '';
      return `<div class="item">${itemIco(k)}<span class="name">${it.name}${tag}</span><span class="qty">${has}</span>
        <div class="row"><span class="price">${ico(icons.coin)}${p}${arrow}</span>
        <span class="sell"><button data-sell="${k}" data-n="1" ${has ? '' : 'disabled'}>1</button><button data-sell="${k}" data-n="all" ${has ? '' : 'disabled'}>전부</button></span></div></div>`;
    })
    .join('');
  return (
    `<div class="store"><div class="store-bar"><i style="width:${Math.min(100, (used / state.storageCap) * 100)}%" class="${used >= state.storageCap ? 'full' : ''}"></i></div>
     <div class="store-row"><span>창고 ${used}/${state.storageCap}</span><button class="mini-btn" data-storage ${state.coins < upCost ? 'disabled' : ''}>확장 +75 · ${ico(icons.coin)}${fmt(upCost)}</button></div></div>` +
    market +
    (items
      ? `<div class="items">${items}</div>`
      : '<div class="empty">아직 창고가 비어 있어요</div>') +
    `<p class="market-note">많이 팔수록 그날 값이 조금씩 내려가요. 제철이 아닌 작물은 30% 비싸게 팔려요. 아름다움 보너스 +${Math.round(G.beautyBonus(state) * 100)}%.</p>`
  );
}

function renderDefense(): string {
  const a = state.army;
  if (state.level < M.RAID_LEVEL)
    return `<div class="defense"><h4>영지 방어 <span>레벨 ${M.RAID_LEVEL}부터</span></h4><p>레벨 ${M.RAID_LEVEL}이 되면 바다에서 해적이 쳐들어와요. 성을 짓고 성벽·망루·병영으로 영지를 지켜요.</p></div>`;
  const cd = M.raidCountdown(state);
  const when = a.raid
    ? a.raid.phase === 'coming'
      ? `해적선 접근 중 ${Math.ceil(a.raid.t)}초`
      : '전투 중!'
    : cd !== null
      ? `다음 침략까지 약 ${Math.max(1, Math.round((cd / DAY_LENGTH) * 24))}시간`
      : '';
  const towers = state.buildings.filter((b) => b.type === 'tower' || b.type === 'cannon').length;
  const rank = ['작은 마을', '마을', '성읍', '왕국'][
    Math.min(3, state.buildings.find((b) => b.type === 'castle')?.level ?? 0)
  ];
  return `<div class="defense"><h4>${rank} 방어 · ${a.wave}차 <span>${when}</span></h4>
    <div class="grid4"><div><b>${Math.round(a.wallHp)}/${M.wallMax(state)}</b><span>성벽</span></div><div><b>${M.soldierCount(state)}</b><span>병사</span></div><div><b>${towers}</b><span>망루·대포</span></div><div><b>${M.defensePower(state)}</b><span>방어력</span></div></div>
    <p>${M.hasCastle(state) ? '해적은 성벽부터 부숴요. 성벽이 버티는 동안엔 약탈당하지 않아요.' : '건설(6) → <b>성·군사</b>에서 먼저 <b>성</b>을 지어요.'} 다음 침략: 해적 ${M.raidStrength(a.wave, state.level).count}명</p></div>`;
}

function renderGoals(claim: ReturnType<typeof G.claimableAchievements>): string {
  const f = state.festival;
  const fest = f
    ? `<div class="fest ${f.complete ? 'done' : ''}"><div class="fest-head"><b>${G.FESTIVAL_NAME[f.season]}</b><span>${f.complete ? '성공!' : `이번 ${SEASON_NAME[f.season]} 안에 · ${ico(icons.coin)}${fmt(f.reward)}`}</span></div>
       ${f.lines
         .map(
           (l, i) =>
             `<div class="fest-line">${itemIco(l.item)}<span>${ITEMS[l.item].name}</span><div class="bar2"><i style="width:${(l.done / l.qty) * 100}%"></i></div><span class="n">${l.done}/${l.qty}</span><button class="mini-btn" data-fest="${i}" ${f.complete || l.done >= l.qty || state.inv[l.item] === 0 ? 'disabled' : ''}>내기</button></div>`,
         )
         .join('')}</div>`
    : `<div class="fest locked">계절 축제는 레벨 ${G.FESTIVAL_LEVEL}부터 열려요</div>`;
  const claimIds = new Set(claim.map((a) => a.id));
  const achs = ACHIEVEMENTS.map((a) => {
    const p = Math.min(a.goal, G.achievementProgress(state, a));
    const done = state.achievements[a.id];
    const can = claimIds.has(a.id);
    return `<div class="ach ${done ? 'done' : can ? 'can' : ''}"><div><b>${a.name}</b><span>${a.desc}</span><div class="bar2"><i style="width:${(p / a.goal) * 100}%"></i></div></div>
      ${done ? '<span class="got">✓</span>' : `<button class="mini-btn" data-ach="${a.id}" ${can ? '' : 'disabled'}>${ico(icons.coin)}${fmt(a.reward)}</button>`}</div>`;
  }).join('');
  const found = ITEM_ORDER.filter((k) => state.codex[k]).length;
  const codex = ITEM_ORDER.map(
    (k) =>
      `<div class="cx ${state.codex[k] ? '' : 'unk'}" title="${state.codex[k] ? ITEMS[k].name : '???'}">${itemIco(k)}</div>`,
  ).join('');
  return `${fest}<h4>업적</h4><div class="achs">${achs}</div><h4>도감 <small>${found}/${ITEM_ORDER.length}</small></h4><div class="codex">${codex}</div>`;
}

function renderPanels(): void {
  const invKey = ITEM_ORDER.map((k) => state.inv[k]).join(',');
  const tNow = G.now(state);
  const tick5 = Math.floor(tNow / 5);

  const shipSig = JSON.stringify([state.ship, invKey, tick5]);
  if (shipSig !== lastSig.ship) {
    lastSig.ship = shipSig;
    $('ship').innerHTML = renderShip(tNow);
  }
  const ordSig = JSON.stringify([state.orders, invKey, tick5]);
  if (ordSig !== lastSig.orders) {
    lastSig.orders = ordSig;
    const shipReady =
      state.ship?.crates.some((c) => !c.filled && state.inv[c.item] >= c.qty) ?? false;
    const ready = state.orders.some((o) => G.canFulfill(state, o)) || shipReady;
    const badge = $('order-count');
    badge.textContent = String(state.orders.length);
    badge.classList.toggle('ready', ready);
    $('orders').innerHTML = state.orders.length
      ? state.orders.map((o) => renderOrder(o, tNow)).join('')
      : `<div class="empty">곧 새 주문이 들어와요… (${Math.ceil(Math.max(0, state.nextOrderIn))}초)</div>`;
  }
  const invSig = JSON.stringify([
    invKey,
    state.priceMult,
    state.soldToday,
    state.hot,
    state.glut,
    state.storageCap,
    G.beauty(state),
    state.codex,
    state.coins >= G.storageUpgradeCost(state),
  ]);
  if (invSig !== lastSig.inv) {
    lastSig.inv = invSig;
    $('inventory').innerHTML = renderStorage();
  }
  const claim = G.claimableAchievements(state);
  const goalSig = JSON.stringify([
    state.festival,
    invKey,
    state.achievements,
    claim.map((a) => a.id),
    state.stats,
    state.codex,
    state.level,
    G.beauty(state),
  ]);
  if (goalSig !== lastSig.goals) {
    lastSig.goals = goalSig;
    const f = state.festival;
    const festReady =
      !!f && !f.complete && f.lines.some((l) => l.done < l.qty && state.inv[l.item] > 0);
    const n = claim.length + (festReady ? 1 : 0);
    const gb = $('goal-count');
    gb.textContent = String(n);
    gb.hidden = n === 0;
    gb.classList.add('ready');
    $('goals').innerHTML = renderGoals(claim);
  }
  const defSig = JSON.stringify([
    state.level,
    Math.round(state.army.wallHp),
    state.army.wave,
    state.army.raid?.phase,
    Math.ceil(state.army.raid?.t ?? 0),
    Math.round((M.raidCountdown(state) ?? 0) / 6),
    state.buildings.length,
  ]);
  if (defSig !== lastSig.defense) {
    lastSig.defense = defSig;
    $('defense').innerHTML = renderDefense();
  }
}

$('side').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const q = (sel: string) => el.closest<HTMLElement>(sel);
  const rect = el.getBoundingClientRect();
  const from = { x: rect.left + rect.width / 2, y: rect.top };
  let r: G.Result | null = null;
  const d = q('[data-order]');
  const x = q('[data-discard]');
  const s = q('[data-sell]');
  const cr = q('[data-crate]');
  const fe = q('[data-fest]');
  const ac = q('[data-ach]');
  if (d) {
    r = G.fulfillOrder(state, Number(d.dataset.order));
    if (r.ok) toast('납품 완료! 고마워요', 'good', icons.tool.hand);
  } else if (x) G.discardOrder(state, Number(x.dataset.discard));
  else if (s) {
    const item = s.dataset.sell as ItemId;
    r = G.sell(state, item, s.dataset.n === 'all' ? state.inv[item] : 1);
  } else if (cr) {
    r = G.fillCrate(state, Number(cr.dataset.crate));
    if (r.ok) toast('상자를 채웠어요', 'good');
  } else if (fe) r = G.deliverFestival(state, Number(fe.dataset.fest));
  else if (ac) r = G.claimAchievement(state, ac.dataset.ach as string);
  else if (q('[data-storage]')) {
    r = G.upgradeStorage(state);
    if (r.ok) toast(`창고가 넓어졌어요 (${state.storageCap}칸)`, 'good');
  }
  if (r) {
    if (r.ok) handleEvents(r.events, undefined, from);
    else toast(r.reason, 'bad');
  }
});

// ---------- 상단 ----------
function setText(id: string, v: string): void {
  const el = $(id);
  if (el.textContent !== v) el.textContent = v;
}
let lastWeatherKey = '';
function renderTop(): void {
  setText('coins', fmt(state.coins));
  setText('level', String(state.level));
  const xp = G.xpProgress(state);
  $('lv-ring').style.setProperty('--p', String(Math.round(xp.ratio * 100)));
  setText(
    'xptext',
    state.level >= MAX_LEVEL
      ? '최고 레벨'
      : `${fmt(state.xp - LEVEL_XP[state.level - 1])} / ${fmt(xp.need)}`,
  );
  setText('day', `${state.day}일차`);
  const frac = state.time / DAY_LENGTH;
  const mins = Math.floor(frac * 24 * 60);
  setText(
    'time',
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`,
  );
  $('dial').style.transform = `rotate(${(frac - 0.5) * 360}deg)`;
  const se = G.season(state);
  setText('season', `${SEASON_NAME[se]} ${G.seasonDay(state)}일`);
  setText('weather', WEATHER_NAME[state.weather]);
  const wk = `${se}${state.weather}`;
  if (wk !== lastWeatherKey) {
    lastWeatherKey = wk;
    $('season-icon').innerHTML = SVG[state.weather === 'sunny' ? se : state.weather];
  }
  setText('beauty', String(G.beauty(state)));
  setText('beauty-bonus', `판매 +${Math.round(G.beautyBonus(state) * 100)}%`);
}

// ---------- 안내 ----------
function currentTip(): string {
  const s = state;
  if (s.crows.length)
    return '<b>까마귀</b>가 왔어요! 아무 도구로나 클릭해서 쫓아요. 허수아비가 있으면 오지 않아요.';
  if (s.tiles.some((t) => t.crop?.bug))
    return '작물에 <b>벌레</b>가 붙었어요. <b>수확(1)</b> 도구로 눌러 잡아요.';
  if (s.tiles.some((t) => t.crop?.withered))
    return '시든 작물은 <b>수확(1)</b> 도구로 눌러 치워요.';
  if (G.storageFree(s) < 10) return '창고가 거의 찼어요! <b>창고</b> 탭에서 팔거나 넓혀요.';
  if (s.army.raid?.phase === 'fight')
    return farm.mode === 'walk'
      ? '해적에게 다가가 <b>Space</b>로 칼을 휘둘러요! <b>Shift</b>로 달릴 수 있어요.'
      : '해적을 <b>클릭</b>하면 까마귀가 쪼아요. <b>V</b>를 눌러 직접 싸울 수도 있어요!';
  if (
    G.isNight(s) &&
    s.level >= 3 &&
    !s.buildings.some((b) => b.type === 'lamp') &&
    s.tiles.some((t) => t.crop)
  )
    return '밤이 어두워요. <b>가로등</b>(건설 → 장식)을 세우면 불빛 안에선 벌레·까마귀가 오지 않아요.';
  if (s.level >= M.RAID_LEVEL && !M.hasCastle(s))
    return '곧 <b>해적</b>이 쳐들어와요! <b>건설(6) → 성·군사</b>에서 성과 성벽을 지어요.';
  if (s.level >= 6) return '';
  const crops = s.tiles.filter((t) => t.crop);
  const ready = crops.some((t) => t.crop && t.crop.growth >= 1);
  if (s.orders.some((o) => G.canFulfill(s, o)))
    return '오른쪽 <b>주문</b>을 <b>납품</b>하면 시장보다 훨씬 많이 받아요!';
  if (ready) return '반짝이는 작물을 <b>수확(1)</b> 도구로 눌러요. 끌면 한 번에 여러 칸!';
  if (crops.length === 0) return '<b>심기(3)</b>를 고르고 갈아 둔 밭을 눌러 씨앗을 심어 봐요.';
  if (crops.some((t) => t.crop && !t.crop.watered) && s.weather !== 'rain')
    return '<b>물 주기(4)</b>로 적셔 주면 두 배 빨리 자라요.';
  if (s.level >= 2 && !s.buildings.length)
    return '레벨 2가 됐어요! <b>건설(6)</b>로 닭장을 지어 봐요.';
  if (s.level >= 3 && !s.buildings.some((b) => b.type === 'scarecrow'))
    return '<b>허수아비</b>(건설 → 농사 설비)를 세우면 까마귀가 오지 않아요.';
  if (s.coins >= G.plotPrice(s) + 40)
    return '울타리 밖 <b>동전 표지판</b> 땅을 누르면 농장을 넓힐 수 있어요.';
  return '작물마다 <b>제철</b>이 있어요. 위쪽 날씨 칸을 누르면 이번 계절 작물을 볼 수 있어요.';
}

// ---------- 시작 ----------
function start(fresh: boolean): void {
  if (fresh) {
    clearSave();
    state = G.newGame();
  }
  started = true;
  $('title').classList.add('out');
  setTimeout(() => ($('title').hidden = true), 520);
  for (const id of ['hud-left', 'hud-right', 'side', 'toolbar']) $(id).hidden = false;
  farm.setMode('crow');
  renderMode();
  applySettings();
  renderTools();
  setSpeed(1);
  toast(
    fresh ? '윤성이네 농장에 오신 걸 환영해요!' : `${state.day}일차 농장으로 돌아왔어요`,
    'good',
    icons.villager[GUIDE_FACE],
  );
  if (hasRobot) {
    robotGreeted = true;
    if (!fresh) void catchUp(awaySeconds());
    markSeen(true);
  }
}

// ---------- 온라인 ----------
function castleRank(): string {
  const lv = state.buildings.find((b) => b.type === 'castle')?.level ?? 0;
  return ['', '마을', '성읍', '왕국'][Math.min(3, lv)];
}
online = new Online({
  getState: () => state,
  setState: (s) => {
    state = s;
    resetSigs();
    renderTools();
    writeSave(state);
  },
  openModal,
  closeModal,
  bindClose,
  isModalOpen: () => modalOpen,
  toast,
  itemIco,
  coinIco: () => ico(icons.coin),
  fmt,
  esc,
  refresh: () => {
    resetSigs();
    renderTools();
    writeSave(state);
  },
  place: () =>
    farm.mode !== 'walk'
      ? '농장'
      : { market: '시장', farm: '농장', wild: '산책 중' }[farm.heroPlace()],
  rank: castleRank,
  face: icons.villager[GUIDE_FACE],
  onPerks: (v) => {
    hasRobot = v;
    if (v && started) {
      void catchUp(awaySeconds());
    }
    if (v && started && !robotGreeted) {
      robotGreeted = true;
      robot.x = 0;
      robot.z = 3;
      toast(
        '🤖 첫 번째 농부 특전! 자동 농사 로봇이 도착했어요. 오른쪽 위 로봇 버튼으로 켜고 끌 수 있어요',
        'good',
        undefined,
        4200,
      );
    }
    renderRobotBtn();
  },
  afterLogin: () => {
    if (!started) start(false);
  },
  onAccount: () => renderTitleAccount(),
});

/** 시작 화면: 로그인·회원가입 버튼, 또는 로그인된 이름. */
function renderTitleAccount(): void {
  const el = $('title-account');
  if (!online?.available) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.innerHTML = online.name
    ? `<p class="who">🧑‍🌾 ${esc(online.name)}님으로 로그인됨${online.robot ? ' · 🤖 로봇 보유' : ''}</p>
       <p>이어하기를 누르면 서버에 저장된 농장으로 시작해요 · <a href="#" data-logout>로그아웃</a></p>`
    : `<div class="row2"><button class="btn green" data-auth="login">로그인</button><button class="btn ghost" data-auth="signup">회원가입</button></div>
       <p>로그인하면 농장이 서버에 저장되고, 친구와 만나 거래할 수 있어요</p>`;
  el.querySelectorAll<HTMLElement>('[data-auth]').forEach((b) =>
    b.addEventListener('click', () => online?.showLogin(b.dataset.auth as 'login' | 'signup')),
  );
  el.querySelector('[data-logout]')?.addEventListener('click', async (e) => {
    e.preventDefault();
    await online?.logout();
    toast('로그아웃했어요', 'info');
  });
}

// 회원가입 · 로그인 바로가기 링크: /join, /login, ?signup, ?login
const authLink =
  /\/join\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('signup')
    ? 'signup'
    : /\/login\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('login')
      ? 'login'
      : null;
void online.init().then(() => {
  renderTitleAccount();
  if (!authLink) return;
  if (!online?.available) {
    toast('로그인·회원가입은 Cloudflare 주소에서만 할 수 있어요', 'bad', undefined, 3500);
    return;
  }
  if (online.name) toast(`이미 ${online.name}(으)로 로그인돼 있어요`, 'info');
  else online.showLogin(authLink);
});

const saved = loadSave();
if (saved) {
  state = saved;
  $('btn-continue').hidden = false;
  $('btn-new').className = 'btn ghost';
}
$('btn-new').addEventListener('click', () => start(true));
$('btn-continue').addEventListener('click', () => start(false));

window.addEventListener('beforeunload', () => {
  if (!started) return;
  writeSave(state);
  void online?.upload();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && started) writeSave(state);
});

// ---------- 루프 ----------
const timer = new THREE.Timer();
timer.connect(document);
let titleAngle = 0.4;
let tipShown = '';
let panelTimer = 0;
let fertShown = -1;
let uiTimer = 0;
let readyShown = -1;
let fpsTimer = 0;
farm.renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(0.1, timer.getDelta());
  // 다른 탭에 있거나 창이 잠들어 있던 시간만큼 로봇이 일한 걸 반영
  const gap = (Date.now() - lastWall) / 1000;
  if (started && gap > 20 && !catchingUp) void catchUp(gap);
  markSeen();
  if (!started) {
    titleAngle += dt * 0.06;
    farm.camera.position.set(Math.sin(titleAngle) * 48, 26, Math.cos(titleAngle) * 48);
    farm.controls.target.set(0, 0, 0);
    G.tick(state, dt * 0.4);
    farm.sync(state);
    farm.render(dt);
    return;
  }
  // 건물 창을 열어 두는 동안에도 생산은 계속된다 (다른 창은 일시정지)
  // 로봇이 일하는 동안엔 레벨업 같은 알림 창이 떠 있어도 농장이 멈추지 않는다
  const robotOn = hasRobot && robot.enabled;
  if (speed > 0 && !catchingUp && (!modalOpen || panelUid !== null || robotOn)) {
    handleEvents(G.tick(state, dt * speed));
    handleEvents(M.tickArmy(state, dt * speed));
    handleEvents(F.tickFun(state, dt * speed));
    stepRobot(dt * speed);
  } else farm.setRobot(hasRobot, robot.x, robot.z);
  farm.sync(state);
  farm.render(dt);
  refreshHover();
  // DOM 갱신은 초당 약 8번이면 충분하다 (매 프레임 하면 버벅임의 원인)
  uiTimer += dt;
  if (uiTimer > 0.12) {
    uiTimer = 0;
    renderTop();
    renderPanels();
    renderRaid();
    renderFun();
    renderRobotBtn();
    updateWalk();
    sound.setMood(
      state.army.raid?.phase === 'fight' ? 'battle' : G.isNight(state) ? 'night' : 'day',
    );
    if (fold.side) {
      const n = Number($('order-count').textContent) || 0;
      const g = $('goal-count').hidden ? 0 : Number($('goal-count').textContent) || 0;
      const badge = $('side-badge');
      const ready = $('order-count').classList.contains('ready') || g > 0;
      badge.textContent = ready ? '!' : String(n);
      badge.hidden = !ready;
    } else $('side-badge').hidden = true;
    const ready = G.readyCount(state);
    if (ready !== readyShown) {
      readyShown = ready;
      $('ready-count').textContent = String(ready);
      $('harvest-all').hidden = ready === 0;
    }
  }
  online?.tick(dt);
  if (comboTimer > 0) {
    comboTimer -= dt;
    if (comboTimer <= 0) $('combo').hidden = true;
  }
  fpsTimer += dt;
  if (settings.fps && fpsTimer > 0.5) {
    fpsTimer = 0;
    $('fps').textContent = `${farm.fps} FPS · ${QUALITY_NAME[farm.quality]}`;
  }
  if (fertShown !== state.inv.fertilizer) {
    fertShown = state.inv.fertilizer;
    const cnt = document.querySelector('[data-tool="fert"] .cnt');
    if (cnt) cnt.textContent = String(fertShown);
  }
  panelTimer += dt;
  if (panelUid !== null && panelTimer > 0.4) {
    panelTimer = 0;
    const bar = document.querySelector<HTMLElement>('#modal-card .prog i');
    const b = state.buildings.find((q) => q.uid === panelUid);
    if (bar && b) bar.style.width = `${b.working ? (b.progress / G.recipeTime(b)) * 100 : 0}%`;
  }
  const tipHtml = currentTip();
  if (tipHtml !== tipShown) {
    tipShown = tipHtml;
    $('guide-text').innerHTML = tipHtml;
    $('guide').hidden = !tipHtml;
  }
  saveTimer += dt;
  if (saveTimer > 5) {
    saveTimer = 0;
    writeSave(state);
  }
});

// ---------- QA 훅 (?qa) ----------
if (new URLSearchParams(location.search).has('qa')) {
  Object.assign(window, {
    __farm: {
      get state() {
        return state;
      },
      set state(v: G.GameState) {
        state = v;
        resetSigs();
      },
      G,
      farm,
      screen: (x: number, z: number) => farm.toScreen(x, z, 0),
      setTool,
      setTab,
      renderTools,
      harvestEverything,
      settings,
      M,
      F,
      robot,
      catchUp,
      setRobotPerk: (v: boolean) => {
        hasRobot = v;
        renderRobotBtn();
      },
      toggleMode,
      worldToScreen,
    },
  });
}
