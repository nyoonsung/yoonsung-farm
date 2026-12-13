// 윤성이네 농장: 입력 · UI · 게임 루프 연결.

import './styles.css';
import * as THREE from 'three';
import {
  BUILDINGS,
  BUILDING_ORDER,
  CROPS,
  DAY_LENGTH,
  ITEMS,
  ITEM_ORDER,
  LEVEL_XP,
  MAX_LEVEL,
  PLOT,
  VILLAGERS,
  type BuildingId,
  type CropId,
  type ItemId,
} from './data.ts';
import * as G from './game.ts';
import { renderIcons } from './icons.ts';
import type { ToolKind } from './models.ts';
import { FarmScene } from './scene.ts';

type ToolId = ToolKind;
const TOOLS: { id: ToolId; name: string }[] = [
  { id: 'hand', name: '수확' },
  { id: 'till', name: '밭 갈기' },
  { id: 'plant', name: '심기' },
  { id: 'water', name: '물 주기' },
  { id: 'build', name: '건설' },
  { id: 'remove', name: '치우기' },
];
// 이전 이름(햇살 농장) 때의 저장 키를 그대로 써서 기존 진행 상황을 이어간다
const SAVE_KEY = 'sunny-farm-save-v1';
const GUIDE_FACE = 4; // 밀짚모자 농부 = 윤성이

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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

// ---------- 준비 ----------
const icons = renderIcons();
document.querySelectorAll<HTMLImageElement>('img[data-icon]').forEach((img) => {
  img.src = img.dataset.icon === 'coin' ? icons.coin : icons.star;
});
$<HTMLImageElement>('guide-face').src = icons.villager[GUIDE_FACE];
$('title-icons').innerHTML = (['carrot', 'wheat', 'strawberry', 'pumpkin', 'bread'] as ItemId[])
  .map((k, i) => `<img src="${icons.item[k]}" style="animation-delay:${i * 0.2}s" alt="" />`)
  .join('');
const ico = (src: string, cls = '') => `<img class="${cls}" src="${src}" alt="" />`;

let state: G.GameState = G.newGame();
let started = false;
let speed = 1;
let tool: ToolId = 'hand';
let cropSel: CropId = 'carrot';
let buildSel: BuildingId = 'coop';
let modalOpen = false;
let saveTimer = 0;
let tab: 'orders' | 'storage' = 'orders';

const farm = new FarmScene($('world'), icons);
$('loading').hidden = true;

// ---------- 알림 · 떠오르는 글자 · 날아가는 아이콘 ----------
let toastTimer = 0;
function toast(text: string, tone: 'info' | 'good' | 'bad' = 'info', icon?: string): void {
  const t = $('toast');
  const img = t.querySelector('img') as HTMLImageElement;
  if (icon) img.src = icon;
  else img.removeAttribute('src');
  (t.querySelector('span') as HTMLElement).textContent = text;
  t.className = `show ${tone === 'info' ? '' : tone}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = ''), 1900);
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

function handleEvents(
  events: G.GameEvent[],
  at?: { x: number; z: number },
  from?: { x: number; y: number },
): void {
  for (const e of events) {
    if (e.type === 'harvest' || e.type === 'collect') {
      const p = farm.toScreen(e.x, e.z, 1.3);
      floatAt(p.x, p.y, `${ico(icons.item[e.item])}+${e.qty}`);
      farm.poke(e.x, e.z);
      farm.effectHarvest(e.x, e.z, e.item);
      const tabBtn = document.querySelector<HTMLElement>('[data-tab="storage"]');
      if (tabBtn)
        for (let i = 0; i < Math.min(e.qty, 4); i++) flyIcon(icons.item[e.item], p, tabBtn, i * 70);
    } else if (e.type === 'coins') {
      const coinEl = document.querySelector<HTMLElement>('.coins') as HTMLElement;
      const start =
        from ?? (at ? farm.toScreen(at.x, at.z, 1) : { x: innerWidth / 2, y: innerHeight / 2 });
      for (let i = 0; i < Math.min(6, 2 + Math.floor(e.amount / 40)); i++)
        flyIcon(
          icons.coin,
          { x: start.x + (Math.random() - 0.5) * 40, y: start.y },
          coinEl,
          i * 60,
        );
      floatAt(start.x, start.y - 10, `${ico(icons.coin)}+${e.amount}`);
    } else if (e.type === 'levelup') {
      showLevelUp(e.level);
    } else if (e.type === 'neworder') {
      toast(
        '새 주문이 들어왔어요',
        'info',
        icons.villager[state.orders.find((o) => o.id === e.id)?.villager ?? 0],
      );
    } else if (e.type === 'newday') {
      toast(`${e.day}일차 아침 — 시장 시세가 바뀌었어요`, 'info', icons.coin);
    }
  }
}

// ---------- 모달 ----------
function openModal(html: string, bind: (card: HTMLElement) => void): void {
  modalOpen = true;
  const card = $('modal-card');
  card.innerHTML = html;
  $('modal').hidden = false;
  bind(card);
  card.querySelector<HTMLElement>('.btn:not([disabled])')?.focus();
}
function closeModal(): void {
  modalOpen = false;
  $('modal').hidden = true;
}
$('modal').addEventListener('pointerdown', (e) => {
  if (e.target === $('modal')) closeModal();
});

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

function showLevelUp(level: number): void {
  const unlocks = [
    ...Object.values(CROPS)
      .filter((c) => c.unlockLevel === level)
      .map((c) => `<div class="unlock">${ico(icons.item[c.id])}${c.name} 씨앗</div>`),
    ...Object.values(BUILDINGS)
      .filter((b) => b.unlockLevel === level)
      .map((b) => `<div class="unlock">${ico(icons.building[b.id])}${b.name}</div>`),
  ];
  confetti();
  openModal(
    `${ico(icons.star, 'hero')}<h2>레벨 ${level} 달성!</h2>
     ${unlocks.length ? `<p>새로 열렸어요</p><div class="unlocks">${unlocks.join('')}</div>` : '<p>농장이 무럭무럭 자라고 있어요.</p>'}
     <div class="buttons"><button class="btn orange" data-close>좋아요!</button></div>`,
    (card) => card.querySelector('[data-close]')?.addEventListener('click', closeModal),
  );
  renderPicker();
}

function showBuyPlot(x: number, z: number): void {
  const price = G.plotPrice(state);
  const short = state.coins < price;
  openModal(
    `${ico(icons.coin, 'hero')}<h2>땅 넓히기</h2>
     <p>울타리 밖 ${PLOT}×${PLOT} 구역을 <b>${price}코인</b>에 살까요?<br/>지금 가진 코인: ${state.coins.toLocaleString('ko-KR')}</p>
     <div class="buttons"><button class="btn ghost" data-no>취소</button><button class="btn green" data-yes ${short ? 'disabled' : ''}>${short ? '코인 부족' : '구매하기'}</button></div>`,
    (card) => {
      card.querySelector('[data-no]')?.addEventListener('click', closeModal);
      card.querySelector('[data-yes]')?.addEventListener('click', () => {
        const r = G.buyPlot(state, x, z);
        closeModal();
        if (r.ok) {
          toast('새 땅을 샀어요!', 'good', icons.tool.till);
          for (const [dx, dz] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ]) {
            const [ox, oz] = G.plotOrigin(x, z);
            farm.effectBuild(ox + dx, oz + dz);
          }
          handleEvents(r.events);
        } else toast(r.reason, 'bad');
      });
    },
  );
}

function showMenu(): void {
  const st = state.stats;
  openModal(
    `${ico(icons.villager[GUIDE_FACE], 'hero')}<h2>윤성이네 농장</h2>
     <p>${state.day}일차 · 레벨 ${state.level}</p>
     <div class="stats"><div><b>${st.harvested}</b><span>수확</span></div><div><b>${st.sold}</b><span>판매</span></div><div><b>${st.ordersDone}</b><span>주문 완료</span></div></div>
     <div class="buttons"><button class="btn ghost" data-reset>처음부터</button><button class="btn orange" data-close>계속하기</button></div>
     <p style="margin:14px 0 0;font-size:12.5px">진행 상황은 이 브라우저에 자동 저장돼요.</p>`,
    (card) => {
      card.querySelector('[data-close]')?.addEventListener('click', closeModal);
      card.querySelector('[data-reset]')?.addEventListener('click', () => {
        clearSave();
        state = G.newGame();
        closeModal();
        lastSig.orders = lastSig.inv = '';
        renderPicker();
        toast('새 농장을 시작했어요', 'good');
      });
    },
  );
}
$('menu-btn').addEventListener('click', showMenu);

// ---------- 도구 ----------
function renderTools(): void {
  $('tools').innerHTML = TOOLS.map(
    (t, i) =>
      `<button class="tool ${t.id === tool ? 'on' : ''}" data-tool="${t.id}" aria-label="${t.name}"><kbd>${i + 1}</kbd>${ico(icons.tool[t.id])}<span>${t.name}</span></button>`,
  ).join('');
  renderPicker();
}

function renderPicker(): void {
  const p = $('picker');
  if (tool === 'plant') {
    p.innerHTML = (Object.keys(CROPS) as CropId[])
      .map((id) => {
        const c = CROPS[id];
        const locked = state.level < c.unlockLevel;
        return `<button class="pick ${id === cropSel ? 'on' : ''} ${locked ? 'locked' : ''}" data-crop="${id}" data-lock="Lv ${c.unlockLevel}" title="${c.growTime}초 · 수확 ${c.yield}개">
          ${ico(icons.item[id])}<span class="nm">${c.name}</span><span class="cost">${ico(icons.coin)}${c.seedCost} · ${c.growTime}초</span></button>`;
      })
      .join('');
  } else if (tool === 'build') {
    p.innerHTML = BUILDING_ORDER.map((id) => {
      const b = BUILDINGS[id];
      const locked = state.level < b.unlockLevel;
      return `<button class="pick ${id === buildSel ? 'on' : ''} ${locked ? 'locked' : ''}" data-build="${id}" data-lock="Lv ${b.unlockLevel}" title="${esc(b.desc)}">
          ${ico(icons.building[id])}<span class="nm">${b.name}</span><span class="cost">${ico(icons.coin)}${b.cost}</span></button>`;
    }).join('');
  } else p.innerHTML = '';
}

function setTool(t: ToolId): void {
  tool = t;
  renderTools();
}

$('tools').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
  if (b) setTool(b.dataset.tool as ToolId);
});
$('picker').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const c = el.closest<HTMLElement>('[data-crop]');
  const b = el.closest<HTMLElement>('[data-build]');
  if (c) cropSel = c.dataset.crop as CropId;
  if (b) {
    buildSel = b.dataset.build as BuildingId;
    toast(BUILDINGS[buildSel].desc, 'info', icons.building[buildSel]);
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

document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) =>
  b.addEventListener('click', () => {
    tab = b.dataset.tab as typeof tab;
    document
      .querySelectorAll<HTMLElement>('[data-tab]')
      .forEach((q) => q.classList.toggle('on', q === b));
    $('tab-orders').hidden = tab !== 'orders';
    $('tab-storage').hidden = tab !== 'storage';
  }),
);

// ---------- 타일 조작 ----------
function applyTool(x: number, z: number, drag: boolean): void {
  const t = G.tileAt(state, x, z);
  if (!t) return;
  let r: G.Result | null = null;
  switch (tool) {
    case 'hand': {
      if (!t.owned) {
        if (drag) return;
        if (G.canBuyPlot(state, x, z)) showBuyPlot(x, z);
        else toast('울타리와 맞닿은 구역부터 살 수 있어요');
        return;
      }
      if (t.crop && t.crop.growth >= 1) r = G.harvest(state, x, z);
      else if (t.building) {
        const b = G.buildingAt(state, x, z);
        if (b && b.stored > 0) r = G.collect(state, x, z);
        else if (!drag && b) toast(buildingStatus(b), 'info', icons.building[b.type]);
        if (!r) return;
      } else if (!drag) {
        if (t.crop)
          toast(
            `${CROPS[t.crop.id].name}가 자라는 중이에요 (${Math.floor(t.crop.growth * 100)}%)`,
            'info',
            icons.item[t.crop.id],
          );
        else if (t.soil) toast('심기 도구(3)로 씨앗을 심어요', 'info', icons.tool.plant);
        else toast('밭 갈기(2)로 밭을 만들거나 건설(5)로 건물을 지어요', 'info', icons.tool.till);
        return;
      } else return;
      break;
    }
    case 'till':
      r = G.till(state, x, z);
      if (r.ok) farm.effectTill(x, z);
      break;
    case 'plant':
      if (t.owned && !t.soil && !t.building && !t.crop && G.till(state, x, z).ok)
        farm.effectTill(x, z);
      r = G.plant(state, x, z, cropSel);
      if (r.ok) farm.poke(x, z);
      break;
    case 'water':
      r = G.water(state, x, z);
      if (r.ok) farm.effectWater(x, z);
      break;
    case 'build':
      if (drag) return;
      r = G.build(state, x, z, buildSel);
      if (r.ok) {
        farm.effectBuild(x, z);
        toast(`${BUILDINGS[buildSel].name}을 지었어요!`, 'good', icons.building[buildSel]);
      }
      break;
    case 'remove':
      if (drag) return;
      r = G.removeAt(state, x, z);
      if (r.ok) farm.effectTill(x, z);
      break;
  }
  if (!r) return;
  if (r.ok) handleEvents(r.events, { x, z });
  else if (!drag) toast(r.reason, 'bad');
}

function buildingStatus(b: G.Building): string {
  const def = BUILDINGS[b.type];
  if (!def.recipe) return `${def.name}: 주변 8칸에 물을 주고 있어요`;
  if (b.working)
    return `${def.name}: 만드는 중 (${Math.ceil(def.recipe.time - b.progress)}초 남음)`;
  if (b.stored >= def.capacity) return `${def.name}: 가득 찼어요! 클릭해서 거두세요`;
  const need = Object.entries(def.recipe.inputs)
    .map(([k, n]) => `${ITEMS[k as ItemId].name} ${n}`)
    .join(' + ');
  return `${def.name}: 재료를 기다려요 (${need})`;
}

let pointerDown = false;
let lastCell = '';
const canvas = farm.renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (!started || modalOpen || e.button !== 0) return;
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

let hoverCell: { x: number; z: number } | null = null;
let hoverPos = { x: 0, y: 0 };

function refreshHover(): void {
  const tip = $('tooltip');
  const c = hoverCell;
  if (!c || modalOpen) {
    farm.setHover(null, 'info');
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
  if (!t.owned) {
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
      ? `<div class="t">${ico(icons.coin)}판매 중인 땅 · ${G.plotPrice(state)}코인</div><div class="sub">수확 도구(1)로 클릭해서 구매</div>`
      : '<div class="t">아직 살 수 없는 땅</div><div class="sub">울타리와 맞닿은 땅부터 넓힐 수 있어요</div>';
  } else if (b) {
    const def = BUILDINGS[b.type];
    const r = def.recipe;
    html = `<div class="t">${ico(icons.building[b.type])}${def.name}</div>`;
    if (r?.output) {
      html += `<div class="sub">${ITEMS[r.output].name} ${b.stored}/${def.capacity}</div>`;
      html += b.working
        ? `<div class="bar"><i style="width:${(b.progress / r.time) * 100}%"></i></div>`
        : `<div class="sub">${buildingStatus(b).split(': ')[1]}</div>`;
    } else html += '<div class="sub">주변 8칸 자동 물 주기</div>';
    tone = tool === 'hand' && b.stored > 0 ? 'ok' : tool === 'remove' ? 'bad' : 'info';
  } else if (t.crop) {
    const def = CROPS[t.crop.id];
    const ready = t.crop.growth >= 1;
    const left = ((1 - t.crop.growth) * def.growTime) / (t.crop.watered ? 2 : 1);
    html = `<div class="t">${ico(icons.item[def.id])}${def.name} ${ready ? '· 수확 가능!' : `· ${Math.floor(t.crop.growth * 100)}%`}</div>`;
    if (!ready)
      html += `<div class="bar"><i style="width:${t.crop.growth * 100}%"></i></div><div class="sub">${t.crop.watered ? '촉촉해요' : '물을 주면 2배 빨라요'} · 약 ${Math.ceil(left)}초</div>`;
    tone =
      (tool === 'hand' && ready) || (tool === 'water' && !t.crop.watered && !ready)
        ? 'ok'
        : tool === 'remove'
          ? 'bad'
          : 'info';
  } else {
    html = t.soil ? '<div class="t">갈아 둔 밭</div>' : '<div class="t">빈 풀밭</div>';
    const okTill = tool === 'till' && !t.soil;
    const okPlant =
      tool === 'plant' &&
      state.level >= CROPS[cropSel].unlockLevel &&
      state.coins >= CROPS[cropSel].seedCost;
    const okBuild =
      tool === 'build' &&
      state.level >= BUILDINGS[buildSel].unlockLevel &&
      state.coins >= BUILDINGS[buildSel].cost;
    if (tool === 'build') ghost = buildSel;
    tone =
      okTill || okPlant || okBuild
        ? 'ok'
        : tool === 'remove' && t.soil
          ? 'bad'
          : tool === 'build'
            ? 'bad'
            : 'info';
  }
  farm.setHover(cells, tone, ghost);
  tip.innerHTML = html;
  tip.hidden = false;
  tip.style.left = `${Math.min(hoverPos.x, innerWidth - 240)}px`;
  tip.style.top = `${Math.min(hoverPos.y, innerHeight - 120)}px`;
}

// ---------- 패널 ----------
const lastSig = { orders: '', inv: '' };

function renderPanels(): void {
  const avail = new Set(G.availableItems(state));
  const ordSig = JSON.stringify([state.orders, ITEM_ORDER.map((k) => state.inv[k])]);
  if (ordSig !== lastSig.orders) {
    lastSig.orders = ordSig;
    const ready = state.orders.filter((o) => G.canFulfill(state, o)).length;
    const badge = $('order-count');
    badge.textContent = String(state.orders.length);
    badge.classList.toggle('ready', ready > 0);
    $('orders').innerHTML = state.orders.length
      ? state.orders
          .map((o) => {
            const v = VILLAGERS[o.villager];
            const can = G.canFulfill(state, o);
            const need = o.lines
              .map((l) => {
                const have = state.inv[l.item];
                return `<span class="chip ${have >= l.qty ? 'ok' : 'lack'}">${ico(icons.item[l.item])}${Math.min(have, l.qty)}/${l.qty}</span>`;
              })
              .join('');
            return `<div class="order ${can ? 'can' : ''}">${ico(icons.villager[o.villager], 'face')}
              <div><div class="who">${esc(v.name)}</div><div class="need">${need}</div>
              <div class="foot"><span class="reward">${ico(icons.coin)}${o.reward}<span class="xp">${ico(icons.star)}${o.xp}</span></span>
              <button class="deliver" data-order="${o.id}" ${can ? '' : 'disabled'}>납품</button></div></div>
              <button class="discard" data-discard="${o.id}" title="주문 거절" aria-label="주문 거절">✕</button></div>`;
          })
          .join('')
      : `<div class="empty">곧 새 주문이 들어와요… (${Math.ceil(Math.max(0, state.nextOrderIn))}초)</div>`;
  }
  const invSig = JSON.stringify([state.inv, state.priceMult, [...avail]]);
  if (invSig !== lastSig.inv) {
    lastSig.inv = invSig;
    $('inventory').innerHTML = `<div class="items">${ITEM_ORDER.map((k) => {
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
      const locked = !avail.has(k) && has === 0;
      return `<div class="item ${locked ? 'locked' : ''}">${ico(icons.item[k])}<span class="name">${it.name}</span><span class="qty">${has}</span>
          <div class="row"><span class="price">${ico(icons.coin)}${p}${arrow}</span>
          <span class="sell"><button data-sell="${k}" data-n="1" ${has ? '' : 'disabled'}>1</button><button data-sell="${k}" data-n="all" ${has ? '' : 'disabled'}>전부</button></span></div></div>`;
    }).join('')}</div><p class="market-note">시세는 매일 아침 바뀌어요. ▲ 오름 · ▼ 내림</p>`;
  }
}

$('side').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const d = el.closest<HTMLElement>('[data-order]');
  const x = el.closest<HTMLElement>('[data-discard]');
  const s = el.closest<HTMLElement>('[data-sell]');
  const rect = el.getBoundingClientRect();
  const from = { x: rect.left + rect.width / 2, y: rect.top };
  if (d) {
    const r = G.fulfillOrder(state, Number(d.dataset.order));
    if (r.ok) {
      toast('납품 완료! 고마워요', 'good', icons.tool.hand);
      handleEvents(r.events, undefined, from);
    } else toast(r.reason, 'bad');
  } else if (x) {
    G.discardOrder(state, Number(x.dataset.discard));
  } else if (s) {
    const item = s.dataset.sell as ItemId;
    const n = s.dataset.n === 'all' ? state.inv[item] : 1;
    const r = G.sell(state, item, n);
    if (r.ok) handleEvents(r.events, undefined, from);
  }
});

// ---------- 상단 ----------
function setText(id: string, v: string): void {
  const el = $(id);
  if (el.textContent !== v) el.textContent = v;
}

function renderTop(): void {
  setText('coins', state.coins.toLocaleString('ko-KR'));
  setText('level', String(state.level));
  const xp = G.xpProgress(state);
  $('lv-ring').style.setProperty('--p', String(Math.round(xp.ratio * 100)));
  setText(
    'xptext',
    state.level >= MAX_LEVEL ? '최고 레벨' : `${state.xp - LEVEL_XP[state.level - 1]} / ${xp.need}`,
  );
  setText('day', `${state.day}일차`);
  const frac = state.time / DAY_LENGTH;
  const mins = Math.floor(frac * 24 * 60);
  setText(
    'time',
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`,
  );
  // 정오에 해가 위, 자정에 달이 위
  $('dial').style.transform = `rotate(${(frac - 0.5) * 360}deg)`;
}

// ---------- 안내 ----------
function currentTip(): string {
  const s = state;
  if (s.level >= 4) return '';
  const crops = s.tiles.filter((t) => t.crop);
  const ready = crops.some((t) => t.crop && t.crop.growth >= 1);
  const canOrder = s.orders.some((o) => G.canFulfill(s, o));
  if (canOrder) return '오른쪽 <b>주문</b>을 <b>납품</b>하면 시장보다 훨씬 많이 받아요!';
  if (ready) return '반짝이는 작물을 <b>수확(1)</b> 도구로 눌러요. 끌면 한 번에 여러 칸!';
  if (crops.length === 0) return '<b>심기(3)</b>를 고르고 갈아 둔 밭을 눌러 당근을 심어 봐요.';
  if (crops.some((t) => t.crop && !t.crop.watered))
    return '<b>물 주기(4)</b>로 적셔 주면 두 배 빨리 자라요.';
  if (s.level >= 2 && !s.buildings.length)
    return '레벨 2가 됐어요! <b>건설(5)</b>로 닭장을 지어 봐요.';
  if (s.coins >= G.plotPrice(s) + 40)
    return '울타리 밖 <b>동전 표지판</b> 땅을 누르면 농장을 넓힐 수 있어요.';
  return '작물이 자라는 동안 <b>밭 갈기(2)</b>로 밭을 늘려 둬요.';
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
  farm.camera.position.set(0, 18.5, 20);
  farm.controls.target.set(0, 0, 1);
  renderTools();
  setSpeed(1);
  toast(
    fresh ? '윤성이네 농장에 오신 걸 환영해요!' : `${state.day}일차 농장으로 돌아왔어요`,
    'good',
    icons.villager[GUIDE_FACE],
  );
}

const saved = loadSave();
if (saved) {
  state = saved;
  $('btn-continue').hidden = false;
  $('btn-new').className = 'btn ghost';
}
$('btn-new').addEventListener('click', () => start(true));
$('btn-continue').addEventListener('click', () => start(false));

window.addEventListener('beforeunload', () => started && writeSave(state));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && started) writeSave(state);
});

// ---------- 루프 ----------
const timer = new THREE.Timer();
timer.connect(document);
let titleAngle = 0.4;
let tipShown = '';
farm.renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(0.1, timer.getDelta());
  if (!started) {
    titleAngle += dt * 0.06;
    farm.camera.position.set(Math.sin(titleAngle) * 40, 22, Math.cos(titleAngle) * 40);
    farm.controls.target.set(0, 0, 0);
    G.tick(state, dt * 0.4);
    farm.sync(state);
    farm.render(dt);
    return;
  }
  if (!modalOpen && speed > 0) handleEvents(G.tick(state, dt * speed));
  farm.sync(state);
  farm.render(dt);
  renderTop();
  renderPanels();
  refreshHover();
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
      G,
      farm,
      screen: (x: number, z: number) => farm.toScreen(x, z, 0),
      setTool,
    },
  });
}
