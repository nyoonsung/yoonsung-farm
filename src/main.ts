// 윤성이네 농장: 입력·UI·게임 루프 연결.

import './styles.css';
import * as THREE from 'three';
import {
  BUILDINGS,
  BUILDING_ORDER,
  CROPS,
  DAY_LENGTH,
  ITEMS,
  ITEM_ORDER,
  PLOT,
  VILLAGERS,
  type BuildingId,
  type CropId,
  type ItemId,
} from './data.ts';
import * as G from './game.ts';
import { FarmScene } from './scene.ts';

type ToolId = 'hand' | 'till' | 'plant' | 'water' | 'build' | 'remove';
const TOOLS: { id: ToolId; emo: string; name: string }[] = [
  { id: 'hand', emo: '👆', name: '손' },
  { id: 'till', emo: '⛏️', name: '밭 갈기' },
  { id: 'plant', emo: '🌱', name: '심기' },
  { id: 'water', emo: '💧', name: '물 주기' },
  { id: 'build', emo: '🔨', name: '건설' },
  { id: 'remove', emo: '🧹', name: '치우기' },
];
// 이전 이름(햇살 농장) 때의 저장 키를 그대로 써서 기존 진행 상황을 이어간다
const SAVE_KEY = 'sunny-farm-save-v1';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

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

// ---------- 상태 ----------
let state: G.GameState = G.newGame();
let started = false;
let speed = 1;
let tool: ToolId = 'hand';
let cropSel: CropId = 'carrot';
let buildSel: BuildingId = 'coop';
let modalOpen = false;
let saveTimer = 0;

const farm = new FarmScene($('world'));

// ---------- 알림 · 떠오르는 글자 ----------
let toastTimer = 0;
function toast(text: string, tone: 'info' | 'good' | 'bad' = 'info'): void {
  const t = $('toast');
  t.textContent = text;
  t.className = `show ${tone === 'info' ? '' : tone}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = ''), 1800);
}

function floatText(x: number, z: number, text: string, cls = ''): void {
  const p = farm.toScreen(x, z, 1.2);
  const el = document.createElement('div');
  el.className = `float ${cls}`;
  el.textContent = text;
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  $('floats').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

function handleEvents(events: G.GameEvent[], at?: { x: number; z: number }): void {
  for (const e of events) {
    if (e.type === 'harvest' || e.type === 'collect') {
      floatText(e.x, e.z, `+${e.qty} ${ITEMS[e.item].emoji}`);
      farm.poke(e.x, e.z);
    } else if (e.type === 'coins') {
      const c = document.querySelector('.coins');
      c?.classList.remove('bump');
      void (c as HTMLElement | null)?.offsetWidth;
      c?.classList.add('bump');
      if (at) floatText(at.x, at.z, `+${e.amount} 🪙`, 'coin');
    } else if (e.type === 'levelup') {
      showLevelUp(e.level);
    } else if (e.type === 'neworder') {
      toast('📮 새 주문이 들어왔어요');
    } else if (e.type === 'newday') {
      toast(`☀️ ${e.day}일차 아침 — 시장 시세가 바뀌었어요`);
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
}
function closeModal(): void {
  modalOpen = false;
  $('modal').hidden = true;
}
$('modal').addEventListener('pointerdown', (e) => {
  if (e.target === $('modal')) closeModal();
});

function showLevelUp(level: number): void {
  const unlocks = [
    ...Object.values(CROPS)
      .filter((c) => c.unlockLevel === level)
      .map((c) => `${c.emoji} ${c.name} 씨앗`),
    ...Object.values(BUILDINGS)
      .filter((b) => b.unlockLevel === level)
      .map((b) => `${b.emoji} ${b.name}`),
  ];
  openModal(
    `<div class="big">🎉</div><p class="eyebrow">LEVEL UP</p><h2>레벨 ${level}!</h2>
     ${unlocks.length ? `<p>새로 열렸어요</p><div class="unlocks">${unlocks.map((u) => `<span>${u}</span>`).join('')}</div>` : '<p>농장이 점점 커지고 있어요.</p>'}
     <div class="buttons"><button class="primary" data-close>좋아요</button></div>`,
    (card) => card.querySelector('[data-close]')?.addEventListener('click', closeModal),
  );
  renderPicker();
}

function showBuyPlot(x: number, z: number): void {
  const price = G.plotPrice(state);
  openModal(
    `<div class="big">🗺️</div><h2>땅 넓히기</h2>
     <p>이 ${PLOT}×${PLOT} 구역을 <b>${price}코인</b>에 살까요?<br/>지금 가진 코인: ${state.coins}</p>
     <div class="buttons"><button class="secondary" data-no>취소</button><button class="primary" data-yes ${state.coins < price ? 'disabled' : ''}>구매</button></div>`,
    (card) => {
      card.querySelector('[data-no]')?.addEventListener('click', closeModal);
      card.querySelector('[data-yes]')?.addEventListener('click', () => {
        const r = G.buyPlot(state, x, z);
        closeModal();
        if (r.ok) {
          toast('🌱 새 땅을 샀어요!', 'good');
          handleEvents(r.events);
        } else toast(r.reason, 'bad');
      });
    },
  );
}

function showMenu(): void {
  openModal(
    `<div class="big">🌻</div><h2>윤성이네 농장</h2>
     <p>${state.day}일차 · 레벨 ${state.level}<br/>수확 ${state.stats.harvested} · 판매 ${state.stats.sold} · 주문 완료 ${state.stats.ordersDone}</p>
     <div class="buttons"><button class="secondary" data-reset>처음부터</button><button class="primary" data-close>계속하기</button></div>
     <p style="margin-top:14px;font-size:12px">진행 상황은 이 브라우저에 자동 저장돼요.</p>`,
    (card) => {
      card.querySelector('[data-close]')?.addEventListener('click', closeModal);
      card.querySelector('[data-reset]')?.addEventListener('click', () => {
        clearSave();
        state = G.newGame();
        closeModal();
        lastSig.orders = lastSig.inv = '';
        renderPicker();
        toast('새 농장을 시작했어요');
      });
    },
  );
}
$('menu-btn').addEventListener('click', showMenu);

// ---------- 도구 ----------
function renderTools(): void {
  $('tools').innerHTML = TOOLS.map(
    (t, i) =>
      `<button class="tool ${t.id === tool ? 'on' : ''}" data-tool="${t.id}"><kbd>${i + 1}</kbd><span class="emo">${t.emo}</span>${t.name}</button>`,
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
        return `<button class="pick ${id === cropSel ? 'on' : ''} ${locked ? 'locked' : ''}" data-crop="${id}" title="${c.growTime}초 · 수확 ${c.yield}개">
          <span class="emo">${c.emoji}</span>${c.name}<span class="cost">${locked ? `Lv ${c.unlockLevel}` : `🪙${c.seedCost} · ${c.growTime}초`}</span></button>`;
      })
      .join('');
  } else if (tool === 'build') {
    p.innerHTML = BUILDING_ORDER.map((id) => {
      const b = BUILDINGS[id];
      const locked = state.level < b.unlockLevel;
      return `<button class="pick ${id === buildSel ? 'on' : ''} ${locked ? 'locked' : ''}" data-build="${id}" title="${b.desc}">
          <span class="emo">${b.emoji}</span>${b.name}<span class="cost">${locked ? `Lv ${b.unlockLevel}` : `🪙${b.cost}`}</span></button>`;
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
    toast(`${BUILDINGS[buildSel].emoji} ${BUILDINGS[buildSel].desc}`);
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
        else toast('가진 땅과 맞닿은 구역부터 살 수 있어요');
        return;
      }
      if (t.crop && t.crop.growth >= 1) r = G.harvest(state, x, z);
      else if (t.building) {
        const b = G.buildingAt(state, x, z);
        if (b && b.stored > 0) r = G.collect(state, x, z);
        else if (!drag && b) toast(buildingStatus(b));
        if (!r) return;
      } else if (!drag) {
        if (t.crop)
          toast(`${CROPS[t.crop.id].name}가 자라는 중이에요 (${Math.floor(t.crop.growth * 100)}%)`);
        else if (t.soil) toast('🌱 심기 도구(3)로 씨앗을 심어요');
        else toast('⛏️ 밭 갈기 도구(2)로 밭을 만들거나 🔨 건물을 지어요');
        return;
      } else return;
      break;
    }
    case 'till':
      r = G.till(state, x, z);
      break;
    case 'plant':
      if (t.owned && !t.soil && !t.building && !t.crop) G.till(state, x, z);
      r = G.plant(state, x, z, cropSel);
      break;
    case 'water':
      r = G.water(state, x, z);
      break;
    case 'build':
      if (drag) return;
      r = G.build(state, x, z, buildSel);
      if (r.ok)
        toast(`${BUILDINGS[buildSel].emoji} ${BUILDINGS[buildSel].name}을 지었어요!`, 'good');
      break;
    case 'remove':
      if (drag) return;
      r = G.removeAt(state, x, z);
      break;
  }
  if (!r) return;
  if (r.ok) handleEvents(r.events, { x, z });
  else if (!drag) toast(r.reason, 'bad');
}

function buildingStatus(b: G.Building): string {
  const def = BUILDINGS[b.type];
  if (!def.recipe) return `${def.emoji} ${def.name}: 주변 8칸에 물을 주고 있어요`;
  if (b.working)
    return `${def.emoji} ${def.name}: 만드는 중 (${Math.ceil(def.recipe.time - b.progress)}초 남음)`;
  if (b.stored >= def.capacity) return `${def.emoji} ${def.name}: 가득 찼어요! 클릭해서 거두세요`;
  const need = Object.entries(def.recipe.inputs)
    .map(([k, n]) => `${ITEMS[k as ItemId].emoji}${n}`)
    .join(' ');
  return `${def.emoji} ${def.name}: 재료를 기다려요 (${need})`;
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
canvas.addEventListener('pointerleave', () => {
  farm.setHover(null, 'info');
  $('tooltip').hidden = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (!started || modalOpen) return;
  const c = farm.pick(e.clientX, e.clientY);
  updateHover(c, e.clientX, e.clientY);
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
function updateHover(c: { x: number; z: number } | null, px: number, py: number): void {
  hoverCell = c;
  hoverPos = { x: px, y: py };
}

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
      ? `🗺️ 판매 중인 땅 · <b>${G.plotPrice(state)}코인</b><br/>👆 손 도구로 클릭해서 구매`
      : '🔒 아직 살 수 없는 땅';
  } else if (b) {
    const def = BUILDINGS[b.type];
    const r = def.recipe;
    html = `${def.emoji} <b>${def.name}</b>`;
    if (r?.output) {
      html += `<br/>${ITEMS[r.output].emoji} ${b.stored}/${def.capacity}`;
      html += b.working
        ? `<div class="bar"><i style="width:${(b.progress / r.time) * 100}%"></i></div>`
        : `<br/><span style="opacity:.75">${buildingStatus(b).split(': ')[1]}</span>`;
    } else html += '<br/>주변 8칸 자동 물 주기';
    tone = tool === 'hand' && b.stored > 0 ? 'ok' : tool === 'remove' ? 'bad' : 'info';
  } else if (t.crop) {
    const def = CROPS[t.crop.id];
    const ready = t.crop.growth >= 1;
    const left = ((1 - t.crop.growth) * def.growTime) / (t.crop.watered ? 2 : 1);
    html = `${def.emoji} <b>${def.name}</b> ${ready ? '· 수확 가능!' : `· ${Math.floor(t.crop.growth * 100)}%`}`;
    if (!ready) {
      html += `<div class="bar"><i style="width:${t.crop.growth * 100}%"></i></div>${t.crop.watered ? '💧 촉촉해요' : '🌵 물을 주면 2배 빨라요'} · 약 ${Math.ceil(left)}초`;
    }
    tone =
      (tool === 'hand' && ready) || (tool === 'water' && !t.crop.watered && !ready)
        ? 'ok'
        : tool === 'remove'
          ? 'bad'
          : 'info';
  } else {
    html = t.soil ? '🟫 갈아 둔 밭' : '🌿 빈 풀밭';
    const okTill = tool === 'till' && !t.soil;
    const okPlant =
      tool === 'plant' &&
      state.level >= CROPS[cropSel].unlockLevel &&
      state.coins >= CROPS[cropSel].seedCost;
    const okBuild =
      tool === 'build' &&
      state.level >= BUILDINGS[buildSel].unlockLevel &&
      state.coins >= BUILDINGS[buildSel].cost;
    tone = okTill || okPlant || okBuild ? 'ok' : tool === 'remove' && t.soil ? 'bad' : 'info';
  }
  farm.setHover(cells, tone);
  tip.innerHTML = html;
  tip.hidden = !html;
  tip.style.left = `${hoverPos.x}px`;
  tip.style.top = `${hoverPos.y}px`;
}

// ---------- 패널 ----------
const lastSig = { orders: '', inv: '' };

function renderPanels(): void {
  const avail = new Set(G.availableItems(state));
  const ordSig = JSON.stringify([state.orders, ITEM_ORDER.map((k) => state.inv[k])]);
  if (ordSig !== lastSig.orders) {
    lastSig.orders = ordSig;
    $('orders').innerHTML = state.orders.length
      ? state.orders
          .map((o) => {
            const v = VILLAGERS[o.villager];
            const need = o.lines
              .map((l) => {
                const have = state.inv[l.item];
                return `<span class="${have < l.qty ? 'lack' : ''}">${ITEMS[l.item].emoji}${Math.min(have, l.qty)}/${l.qty}</span>`;
              })
              .join(' ');
            return `<div class="order"><div class="who">${v.emoji}</div>
              <div><div class="name">${v.name}</div><div class="need">${need}</div><div class="reward">🪙${o.reward} · ⭐${o.xp}</div></div>
              <button class="deliver" data-order="${o.id}" ${G.canFulfill(state, o) ? '' : 'disabled'}>납품</button>
              <button class="discard" data-discard="${o.id}" title="주문 거절">✕</button></div>`;
          })
          .join('')
      : `<div class="empty">곧 새 주문이 들어와요… (${Math.ceil(Math.max(0, state.nextOrderIn))}초)</div>`;
  }
  const invSig = JSON.stringify([state.inv, state.priceMult, [...avail]]);
  if (invSig !== lastSig.inv) {
    lastSig.inv = invSig;
    $('inventory').innerHTML = ITEM_ORDER.map((k) => {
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
      return `<div class="inv-row ${locked ? 'locked' : ''}"><span class="emo">${it.emoji}</span>
        <span>${it.name} <span class="qty">${has}</span></span>
        <span class="price">🪙${p}${arrow}</span>
        <span class="sell"><button data-sell="${k}" data-n="1" ${has ? '' : 'disabled'}>1</button><button data-sell="${k}" data-n="all" ${has ? '' : 'disabled'}>전부</button></span></div>`;
    }).join('');
  }
}

$('side').addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const d = el.closest<HTMLElement>('[data-order]');
  const x = el.closest<HTMLElement>('[data-discard]');
  const s = el.closest<HTMLElement>('[data-sell]');
  if (d) {
    const r = G.fulfillOrder(state, Number(d.dataset.order));
    if (r.ok) {
      toast('📦 납품 완료! 고마워요', 'good');
      handleEvents(r.events);
    } else toast(r.reason, 'bad');
  } else if (x) {
    G.discardOrder(state, Number(x.dataset.discard));
  } else if (s) {
    const item = s.dataset.sell as ItemId;
    const n = s.dataset.n === 'all' ? state.inv[item] : 1;
    const r = G.sell(state, item, n);
    if (r.ok) {
      const gained = r.events.find((ev) => ev.type === 'coins');
      toast(
        `${ITEMS[item].emoji} ${n}개 판매 · +${gained && gained.type === 'coins' ? gained.amount : 0}🪙`,
        'good',
      );
      handleEvents(r.events);
    }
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
  $('xpfill').style.width = `${G.xpProgress(state).ratio * 100}%`;
  setText('day', `${state.day}일차`);
  const mins = Math.floor((state.time / DAY_LENGTH) * 24 * 60);
  setText(
    'time',
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`,
  );
  setText('clock', G.isNight(state) ? '🌙' : '☀️');
}

// ---------- 안내 ----------
function currentTip(): string {
  const s = state;
  if (s.level >= 4) return '';
  const crops = s.tiles.filter((t) => t.crop);
  const ready = crops.some((t) => t.crop && t.crop.growth >= 1);
  const canOrder = s.orders.some((o) => G.canFulfill(s, o));
  if (canOrder) return '📋 오른쪽 <b>마을 주문</b>을 <b>납품</b>하면 시장보다 더 많이 받아요.';
  if (ready)
    return '✨ 다 자란 작물을 <b>손 도구(1)</b>로 클릭해 수확하세요. 끌면 여러 칸을 한 번에!';
  if (crops.length === 0)
    return '🌱 <b>심기 도구(3)</b>를 고르고 갈아 둔 밭을 클릭해 당근을 심어 보세요.';
  if (crops.some((t) => t.crop && !t.crop.watered))
    return '💧 <b>물 주기(4)</b>로 작물을 적시면 두 배 빨리 자라요.';
  if (s.level >= 2 && !s.buildings.length)
    return '🔨 레벨 2부터 <b>건설(5)</b>로 닭장·스프링클러를 지을 수 있어요.';
  if (s.coins >= G.plotPrice(s) + 40)
    return '🗺️ 울타리 밖 💰 표지판 땅을 클릭하면 농장을 넓힐 수 있어요.';
  return '⏳ 작물이 자라는 동안 <b>밭 갈기(2)</b>로 밭을 늘려 보세요.';
}

// ---------- 시작 ----------
function start(fresh: boolean): void {
  if (fresh) {
    clearSave();
    state = G.newGame();
  }
  started = true;
  $('title').hidden = true;
  for (const id of ['topbar', 'side', 'toolbar']) $(id).hidden = false;
  renderTools();
  setSpeed(1);
  toast(
    fresh ? '🌻 윤성이네 농장에 오신 걸 환영해요!' : `🌻 ${state.day}일차 농장으로 돌아왔어요`,
    'good',
  );
}

const saved = loadSave();
if (saved) {
  state = saved;
  $('btn-continue').hidden = false;
  $('btn-new').className = 'secondary';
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
let titleAngle = 0;
farm.renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(0.1, timer.getDelta());
  if (!started) {
    // 타이틀 뒤로 농장이 천천히 돈다
    titleAngle += dt * 0.08;
    farm.camera.position.set(Math.sin(titleAngle) * 38, 26, Math.cos(titleAngle) * 38);
    farm.controls.target.set(0, 0, 0);
    G.tick(state, dt * 0.5);
    farm.sync(state);
    farm.render(dt);
    return;
  }
  if (!modalOpen && speed > 0) {
    const step = dt * speed;
    handleEvents(G.tick(state, step));
  }
  farm.sync(state);
  farm.render(dt);
  renderTop();
  renderPanels();
  refreshHover();
  const tipHtml = currentTip();
  const tipEl = $('tip');
  if (tipEl.innerHTML !== tipHtml) tipEl.innerHTML = tipHtml;
  tipEl.hidden = !tipHtml;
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
      setState: (s: G.GameState) => (state = s),
      screen: (x: number, z: number) => farm.toScreen(x, z, 0),
      setTool,
      select: (c?: CropId, b?: BuildingId) => {
        if (c) cropSel = c;
        if (b) buildSel = b;
        renderPicker();
      },
    },
  });
}
