// 온라인: 로그인·회원가입, 클라우드 저장, 접속자, 거래소, 선물, 우편함.
// 서버(server/worker.ts)는 같은 주소의 /api 아래에 있다. 서버가 없는 곳(GitHub Pages 등)에서는 조용히 꺼진다.

import { ITEM_ORDER, ITEMS, type ItemId } from './data.ts';
import * as G from './game.ts';

export interface OnlineCtx {
  getState(): G.GameState;
  setState(s: G.GameState): void;
  openModal(html: string, bind: (card: HTMLElement) => void, wide?: boolean): void;
  closeModal(): void;
  bindClose(card: HTMLElement): void;
  isModalOpen(): boolean;
  toast(text: string, tone?: 'info' | 'good' | 'bad', icon?: string, ms?: number): void;
  itemIco(k: ItemId, cls?: string): string;
  coinIco(): string;
  fmt(n: number): string;
  esc(s: string): string;
  refresh(): void;
  place(): string;
  rank(): string;
  face: string;
  /** 계정 특전이 바뀔 때 (첫 번째 계정 = 자동 농사 로봇) */
  onPerks(robot: boolean): void;
  /** 로그인·가입이 끝나고 어느 농장으로 할지까지 정해졌을 때 */
  afterLogin(): void;
  /** 로그인 상태가 바뀔 때 (시작 화면 갱신용) */
  onAccount(): void;
}

interface Player {
  name: string;
  level: number;
  rank: string;
  place: string;
}
interface Trade {
  id: number;
  seller: string;
  item: ItemId;
  qty: number;
  price: number;
  status?: string;
  buyer?: string | null;
}
interface Mail {
  id: number;
  sender: string;
  kind: 'sale' | 'return' | 'gift';
  item: ItemId | null;
  qty: number;
  coins: number;
  note: string;
}

const TOKEN_KEY = 'yoonsung-farm-token';
const NAME_KEY = 'yoonsung-farm-name';
type Tab = 'players' | 'market' | 'mail' | 'account';

export class Online {
  available = false;
  name: string | null = null;
  robot = false;
  private token: string | null = null;
  private ws: WebSocket | null = null;
  private wsRetry = 0;
  private players: Player[] = [];
  private mailCount = 0;
  private tab: Tab = 'players';
  private open = false;
  private lastStatus = '';
  private saveTimer = 0;
  private ctx: OnlineCtx;
  private btn: HTMLButtonElement;

  constructor(ctx: OnlineCtx) {
    this.ctx = ctx;
    this.btn = document.getElementById('online-btn') as HTMLButtonElement;
    this.btn.addEventListener('click', () => (this.name ? this.show('players') : this.showLogin()));
    try {
      this.token = localStorage.getItem(TOKEN_KEY);
      this.name = localStorage.getItem(NAME_KEY);
    } catch {
      /* 저장소 없음 */
    }
  }

  // ---------- 서버 호출 ----------
  private async api<T>(
    path: string,
    opts: { method?: string; body?: unknown; raw?: string } = {},
  ): Promise<T> {
    const r = await fetch(`/api${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        'content-type': 'application/json',
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      },
      body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
      keepalive: opts.method === 'PUT',
    });
    const data = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (r.status === 401 && this.name) this.forget();
    if (!r.ok) throw new Error(data.error ?? '서버에 연결하지 못했어요');
    return data;
  }

  /** 로그아웃 (시작 화면에서). */
  async logout(): Promise<void> {
    await this.upload();
    try {
      await this.api('/logout', { method: 'POST' });
    } catch {
      /* 무시 */
    }
    this.forget();
  }

  /** 서버가 있는지 확인하고, 저장된 로그인이 있으면 이어서 접속한다. */
  async init(): Promise<void> {
    try {
      const r = await fetch('/api/health', { cache: 'no-store' });
      this.available = r.ok && (await r.json()).ok === true;
    } catch {
      this.available = false;
    }
    this.btn.hidden = !this.available;
    if (!this.available) return;
    if (this.token) {
      try {
        const me = await this.api<{ name: string; robot?: boolean }>('/me');
        this.name = me.name;
        this.setRobot(!!me.robot);
        this.connect();
        void this.refreshMail();
      } catch {
        this.forget();
      }
    }
    this.renderBtn();
  }

  private setRobot(v: boolean): void {
    if (v === this.robot) return;
    this.robot = v;
    this.ctx.onPerks(v);
  }

  private forget(): void {
    this.token = null;
    this.name = null;
    this.setRobot(false);
    this.ws?.close();
    this.ws = null;
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(NAME_KEY);
    } catch {
      /* 무시 */
    }
    this.renderBtn();
  }

  private renderBtn(): void {
    this.ctx.onAccount();
    const n = this.players.length;
    this.btn.innerHTML = this.name
      ? `<span class="dot"></span><b>${n}명 접속</b>${this.mailCount ? `<em>${this.mailCount}</em>` : ''}`
      : '<b>로그인</b>';
    this.btn.classList.toggle('on', !!this.name);
    this.btn.title = this.name
      ? `${this.name} · 마을 광장 (접속자·거래소·우편함)`
      : '로그인 · 회원가입';
  }

  // ---------- 실시간 접속 ----------
  private connect(): void {
    if (!this.token || this.ws) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(
      `${proto}://${location.host}/api/ws?token=${encodeURIComponent(this.token)}&level=${this.ctx.getState().level}`,
    );
    this.ws = ws;
    ws.onopen = () => {
      this.wsRetry = 0;
      this.lastStatus = '';
      this.tick(0, true);
    };
    ws.onmessage = (e) => {
      let m: { type: string; players?: Player[] };
      try {
        m = JSON.parse(e.data as string);
      } catch {
        return;
      }
      if (m.type === 'online' && m.players) {
        const before = new Set(this.players.map((p) => p.name));
        const joined = m.players.filter((p) => !before.has(p.name) && p.name !== this.name);
        if (this.players.length && joined.length)
          this.ctx.toast(
            `${joined.map((p) => p.name).join(', ')}님이 마을에 들어왔어요`,
            'info',
            this.ctx.face,
            2200,
          );
        this.players = m.players;
        this.renderBtn();
        if (this.open && this.tab === 'players') this.show('players');
      } else if (m.type === 'mail') {
        void this.refreshMail(true);
      } else if (m.type === 'trades') {
        if (this.open && this.tab === 'market') this.show('market');
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.token) return;
      // 끊기면 잠시 뒤 다시 연결
      this.wsRetry = Math.min(this.wsRetry + 1, 6);
      setTimeout(() => this.connect(), 1000 * 2 ** this.wsRetry);
    };
  }

  /** 게임 루프에서 부른다: 상태 알리기, 자동 클라우드 저장. */
  tick(dt: number, force = false): void {
    if (!this.name) return;
    const s = this.ctx.getState();
    const status = JSON.stringify({
      type: 'status',
      level: s.level,
      rank: this.ctx.rank(),
      place: this.ctx.place(),
    });
    if ((force || status !== this.lastStatus) && this.ws?.readyState === WebSocket.OPEN) {
      this.lastStatus = status;
      this.ws.send(status);
    }
    this.saveTimer += dt;
    if (this.saveTimer > 30) {
      this.saveTimer = 0;
      void this.upload();
    }
  }

  async upload(): Promise<void> {
    if (!this.name) return;
    try {
      await this.api('/save', { method: 'PUT', raw: G.serialize(this.ctx.getState()) });
    } catch {
      /* 다음에 다시 */
    }
  }

  private async refreshMail(announce = false): Promise<void> {
    try {
      const r = await this.api<{ mail: Mail[] }>('/mail');
      const had = this.mailCount;
      this.mailCount = r.mail.length;
      this.renderBtn();
      if (announce && this.mailCount > had)
        this.ctx.toast('우편이 왔어요! 마을 광장 → 우편함에서 받아요', 'good', this.ctx.face, 2600);
      if (this.open && this.tab === 'mail') this.show('mail');
    } catch {
      /* 무시 */
    }
  }

  // ---------- 로그인 · 회원가입 ----------
  showLogin(mode: 'login' | 'signup' = 'login'): void {
    const c = this.ctx;
    c.openModal(
      `<img class="hero" src="${c.face}" alt="" /><h2>${mode === 'login' ? '로그인' : '회원가입'}</h2>
       <p>로그인하면 농장이 서버에 저장되고, 다른 농부들과 만나 거래할 수 있어요.</p>
       <form class="auth" autocomplete="on">
         <input name="name" placeholder="농부 이름 (한글·영어·숫자 2~12자)" maxlength="12" autocomplete="username" required />
         <input name="password" type="password" placeholder="비밀번호 (4자 이상)" maxlength="64" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required />
         ${mode === 'signup' ? '<input name="password2" type="password" placeholder="비밀번호 한 번 더" maxlength="64" autocomplete="new-password" required />' : ''}
         <p class="auth-err" hidden></p>
         <div class="buttons"><button type="button" class="btn ghost" data-close>닫기</button><button class="btn orange" type="submit">${mode === 'login' ? '로그인' : '가입하기'}</button></div>
       </form>
       <p class="small">${mode === 'login' ? '처음이에요? <a href="#" data-switch>회원가입</a>' : '이미 가입했어요? <a href="#" data-switch>로그인</a>'}</p>`,
      (card) => {
        c.bindClose(card);
        card.querySelector('[data-switch]')?.addEventListener('click', (e) => {
          e.preventDefault();
          this.showLogin(mode === 'login' ? 'signup' : 'login');
        });
        const form = card.querySelector('form') as HTMLFormElement;
        const errEl = card.querySelector('.auth-err') as HTMLElement;
        (form.elements.namedItem('name') as HTMLInputElement).focus();
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = new FormData(form);
          const name = String(f.get('name') ?? '').trim();
          const password = String(f.get('password') ?? '');
          if (mode === 'signup' && password !== f.get('password2')) {
            errEl.textContent = '비밀번호가 서로 달라요';
            errEl.hidden = false;
            return;
          }
          const btn = form.querySelector('[type=submit]') as HTMLButtonElement;
          btn.disabled = true;
          try {
            const r = await this.api<{ name: string; token: string; robot?: boolean }>(`/${mode}`, {
              method: 'POST',
              body: { name, password },
            });
            await this.loggedIn(r.name, r.token, mode === 'signup');
            this.setRobot(!!r.robot);
          } catch (er) {
            errEl.textContent = (er as Error).message;
            errEl.hidden = false;
            btn.disabled = false;
          }
        });
      },
    );
  }

  private async loggedIn(name: string, token: string, fresh: boolean): Promise<void> {
    this.name = name;
    this.token = token;
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(NAME_KEY, name);
    } catch {
      /* 무시 */
    }
    this.connect();
    this.renderBtn();
    void this.refreshMail();
    const c = this.ctx;
    const local = c.getState();
    let remote: G.GameState | null = null;
    if (!fresh) {
      try {
        const r = await this.api<{ save: string | null }>('/save');
        remote = r.save ? G.deserialize(r.save) : null;
      } catch {
        /* 무시 */
      }
    }
    if (!remote) {
      await this.upload();
      c.closeModal();
      c.toast(`${name}님, 환영해요! 이제 농장이 서버에도 저장돼요`, 'good', c.face, 3000);
      c.afterLogin();
      return;
    }
    const desc = (s: G.GameState) => `레벨 ${s.level} · ${s.day}일차 · ${c.fmt(s.coins)}코인`;
    c.openModal(
      `<img class="hero" src="${c.face}" alt="" /><h2>어느 농장으로 할까요?</h2>
       <p>서버에 저장된 농장이 있어요.</p>
       <div class="pick-save">
         <button class="btn green" data-use="remote"><b>서버 농장</b><span>${desc(remote)}</span></button>
         <button class="btn ghost" data-use="local"><b>이 기기 농장</b><span>${desc(local)}</span></button>
       </div>
       <p class="small">고르지 않은 쪽은 덮어써져요.</p>`,
      (card) => {
        card.querySelector('[data-use=remote]')?.addEventListener('click', () => {
          c.setState(remote as G.GameState);
          c.closeModal();
          c.toast('서버 농장을 불러왔어요', 'good', c.face);
          c.afterLogin();
        });
        card.querySelector('[data-use=local]')?.addEventListener('click', () => {
          void this.upload();
          c.closeModal();
          c.toast('이 기기 농장을 서버에 저장했어요', 'good', c.face);
          c.afterLogin();
        });
      },
    );
  }

  // ---------- 마을 광장 ----------
  async show(tab: Tab = this.tab): Promise<void> {
    if (!this.name) return this.showLogin();
    if (this.ctx.isModalOpen() && !this.open) return;
    this.tab = tab;
    const c = this.ctx;
    let body = '<p class="small">불러오는 중…</p>';
    try {
      if (tab === 'players') body = this.renderPlayers();
      if (tab === 'market') body = await this.renderMarket();
      if (tab === 'mail') body = await this.renderMail();
      if (tab === 'account') body = this.renderAccount();
    } catch (e) {
      body = `<p class="auth-err">${c.esc((e as Error).message)}</p>`;
    }
    if (!this.name) return;
    const tabs: [Tab, string][] = [
      ['players', `접속자 ${this.players.length}`],
      ['market', '거래소'],
      ['mail', `우편함${this.mailCount ? ` ${this.mailCount}` : ''}`],
      ['account', '내 계정'],
    ];
    c.openModal(
      `<h2>마을 광장</h2>
       <div class="otabs">${tabs.map(([k, n]) => `<button data-otab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
       <div class="obody">${body}</div>
       <div class="buttons"><button class="btn ghost" data-close>닫기</button></div>`,
      (card) => {
        this.open = true;
        card.querySelector('[data-close]')?.addEventListener('click', () => {
          this.open = false;
          c.closeModal();
        });
        card
          .querySelectorAll<HTMLElement>('[data-otab]')
          .forEach((b) => b.addEventListener('click', () => void this.show(b.dataset.otab as Tab)));
        this.bindTab(card);
      },
      true,
    );
  }

  /** 모달이 다른 이유로 닫혔을 때 main이 알려 준다. */
  closed(): void {
    this.open = false;
  }

  private renderPlayers(): string {
    const c = this.ctx;
    if (!this.players.length) return '<p class="small">지금은 아무도 없어요.</p>';
    return `<div class="plist">${this.players
      .map(
        (
          p,
        ) => `<div class="prow ${p.name === this.name ? 'me' : ''}"><span class="dot"></span><b>${c.esc(p.name)}</b>
          <span class="tag">Lv ${p.level}</span>${p.rank ? `<span class="tag">${c.esc(p.rank)}</span>` : ''}${p.place ? `<span class="where">${c.esc(p.place)}</span>` : ''}
          ${p.name === this.name ? '<em>나</em>' : `<button class="mini-btn" data-gift="${c.esc(p.name)}">선물</button>`}</div>`,
      )
      .join('')}</div>`;
  }

  private itemOptions(): string {
    const s = this.ctx.getState();
    return ITEM_ORDER.filter((k) => s.inv[k] > 0)
      .map((k) => `<option value="${k}">${ITEMS[k].name} (${s.inv[k]}개)</option>`)
      .join('');
  }

  private async renderMarket(): Promise<string> {
    const c = this.ctx;
    const s = c.getState();
    const r = await this.api<{ open: Trade[]; mine: Trade[] }>('/trades');
    const opts = this.itemOptions();
    const list = r.open.length
      ? r.open
          .map((t) => {
            const mine = t.seller === this.name;
            const unit = Math.round(t.price / t.qty);
            const market = G.price(s, t.item);
            const deal = unit < market ? '<span class="deal">싸요!</span>' : '';
            return `<div class="trow">${c.itemIco(t.item)}<div><b>${ITEMS[t.item].name} ×${t.qty}</b><span>${c.esc(t.seller)} · 개당 ${c.fmt(unit)} (시장 ${c.fmt(market)})${deal}</span></div>
              <button class="mini-btn ${mine ? '' : 'buy'}" data-${mine ? 'cancel' : 'buy'}="${t.id}" ${!mine && s.coins < t.price ? 'disabled' : ''}>${mine ? '내리기' : `${c.coinIco()}${c.fmt(t.price)}`}</button></div>`;
          })
          .join('')
      : '<p class="small">올라온 물건이 없어요. 첫 번째로 올려 보세요!</p>';
    const sold = r.mine.filter((t) => t.status === 'sold').slice(0, 5);
    return `<form class="sellform">
        <select name="item" ${opts ? '' : 'disabled'}>${opts || '<option>창고가 비었어요</option>'}</select>
        <input name="qty" type="number" min="1" value="1" aria-label="개수" />
        <input name="price" type="number" min="1" placeholder="전체 가격" aria-label="가격" />
        <button class="btn green small-btn" ${opts ? '' : 'disabled'}>올리기</button>
      </form>
      <p class="small">올린 물건은 창고에서 빠지고, 누가 사면 코인이 우편함으로 와요. 내리면 물건이 우편함으로 돌아와요.</p>
      <div class="tlist">${list}</div>
      ${sold.length ? `<p class="small">최근 팔린 내 물건: ${sold.map((t) => `${ITEMS[t.item].name}×${t.qty} → ${c.esc(t.buyer ?? '')}`).join(', ')}</p>` : ''}`;
  }

  private async renderMail(): Promise<string> {
    const c = this.ctx;
    const r = await this.api<{ mail: Mail[] }>('/mail');
    this.mailCount = r.mail.length;
    this.renderBtn();
    if (!r.mail.length) return '<p class="small">우편함이 비었어요.</p>';
    return `<div class="tlist">${r.mail
      .map(
        (m) =>
          `<div class="trow">${m.item ? c.itemIco(m.item) : `<span class="coinbig">${c.coinIco()}</span>`}<div><b>${m.item ? `${ITEMS[m.item].name} ×${m.qty}` : `${c.fmt(m.coins)}코인`}</b><span>${c.esc(m.sender)} · ${c.esc(m.note)}</span></div></div>`,
      )
      .join(
        '',
      )}</div><div class="buttons"><button class="btn orange" data-claim>모두 받기</button></div>`;
  }

  private renderAccount(): string {
    const c = this.ctx;
    return `<div class="plist"><div class="prow me"><span class="dot"></span><b>${c.esc(this.name ?? '')}</b><span class="tag">로그인 중</span></div></div>
      <p class="small">농장은 30초마다, 그리고 창을 닫을 때 서버에 자동 저장돼요. 다른 기기에서 같은 이름으로 로그인하면 이어서 할 수 있어요.</p>
      <div class="buttons"><button class="btn green" data-upload>지금 저장</button><button class="btn ghost" data-logout>로그아웃</button></div>`;
  }

  private bindTab(card: HTMLElement): void {
    const c = this.ctx;
    card
      .querySelectorAll<HTMLElement>('[data-gift]')
      .forEach((b) => b.addEventListener('click', () => this.showGift(b.dataset.gift as string)));
    const form = card.querySelector<HTMLFormElement>('.sellform');
    if (form) {
      const itemSel = form.elements.namedItem('item') as HTMLSelectElement;
      const qty = form.elements.namedItem('qty') as HTMLInputElement;
      const price = form.elements.namedItem('price') as HTMLInputElement;
      const suggest = () => {
        const k = itemSel.value as ItemId;
        if (!ITEMS[k]) return;
        qty.max = String(c.getState().inv[k]);
        price.placeholder = `추천 ${G.price(c.getState(), k) * Math.max(1, Number(qty.value) || 1)}`;
      };
      itemSel.addEventListener('change', suggest);
      qty.addEventListener('input', suggest);
      suggest();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const s = c.getState();
        const item = itemSel.value as ItemId;
        const n = Math.floor(Number(qty.value));
        const p = Math.floor(Number(price.value) || Number(price.placeholder.replace(/\D/g, '')));
        if (!ITEMS[item] || n < 1 || n > s.inv[item]) return c.toast('개수를 확인해 주세요', 'bad');
        if (p < 1) return c.toast('가격을 정해 주세요', 'bad');
        try {
          await this.api('/trades', { method: 'POST', body: { item, qty: n, price: p } });
          s.inv[item] -= n;
          c.refresh();
          void this.upload();
          c.toast(`${ITEMS[item].name} ${n}개를 ${c.fmt(p)}코인에 올렸어요`, 'good', undefined);
          void this.show('market');
        } catch (er) {
          c.toast((er as Error).message, 'bad');
        }
      });
    }
    card.querySelectorAll<HTMLElement>('[data-buy]').forEach((b) =>
      b.addEventListener('click', async () => {
        b.setAttribute('disabled', '');
        const s = c.getState();
        try {
          const t = await this.api<Trade>(`/trades/${b.dataset.buy}/buy`, { method: 'POST' });
          // 서버가 거래를 확정한 뒤에 내 농장에 반영한다
          s.coins -= t.price;
          s.inv[t.item] += t.qty;
          s.codex[t.item] = true;
          c.refresh();
          void this.upload();
          c.toast(`${ITEMS[t.item].name} ${t.qty}개를 샀어요!`, 'good');
        } catch (er) {
          c.toast((er as Error).message, 'bad');
        }
        void this.show('market');
      }),
    );
    card.querySelectorAll<HTMLElement>('[data-cancel]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await this.api(`/trades/${b.dataset.cancel}/cancel`, { method: 'POST' });
          c.toast('물건을 내렸어요. 우편함에서 돌려받아요', 'info');
        } catch (er) {
          c.toast((er as Error).message, 'bad');
        }
        void this.show('market');
      }),
    );
    card.querySelector('[data-claim]')?.addEventListener('click', async () => {
      try {
        const r = await this.api<{ mail: Mail[] }>('/mail/claim', { method: 'POST' });
        const s = c.getState();
        let coins = 0;
        let items = 0;
        for (const m of r.mail) {
          if (m.coins > 0) {
            s.coins += m.coins;
            s.stats.earned += m.coins;
            coins += m.coins;
          }
          if (m.item && ITEMS[m.item] && m.qty > 0) {
            s.inv[m.item] += m.qty;
            s.codex[m.item] = true;
            items += m.qty;
          }
        }
        this.mailCount = 0;
        c.refresh();
        void this.upload();
        c.toast(
          `우편을 받았어요${coins ? ` · ${c.fmt(coins)}코인` : ''}${items ? ` · 물건 ${items}개` : ''}`,
          'good',
        );
      } catch (er) {
        c.toast((er as Error).message, 'bad');
      }
      void this.show('mail');
    });
    card.querySelector('[data-upload]')?.addEventListener('click', async () => {
      await this.upload();
      c.toast('서버에 저장했어요', 'good');
    });
    card.querySelector('[data-logout]')?.addEventListener('click', async () => {
      await this.upload();
      try {
        await this.api('/logout', { method: 'POST' });
      } catch {
        /* 무시 */
      }
      this.forget();
      this.open = false;
      c.closeModal();
      c.toast('로그아웃했어요. 농장은 이 기기에서 계속할 수 있어요', 'info');
    });
  }

  private showGift(to: string): void {
    const c = this.ctx;
    const opts = this.itemOptions();
    c.openModal(
      `<img class="hero" src="${c.face}" alt="" /><h2>${c.esc(to)}님에게 선물</h2>
       <form class="sellform gift">
         <select name="item" ${opts ? '' : 'disabled'}>${opts || '<option>창고가 비었어요</option>'}</select>
         <input name="qty" type="number" min="1" value="1" aria-label="개수" />
         <input name="note" maxlength="40" placeholder="한마디 (선택)" />
       </form>
       <div class="buttons"><button class="btn ghost" data-back>돌아가기</button><button class="btn orange" data-send ${opts ? '' : 'disabled'}>보내기</button></div>`,
      (card) => {
        card
          .querySelector('[data-back]')
          ?.addEventListener('click', () => void this.show('players'));
        card.querySelector('[data-send]')?.addEventListener('click', async () => {
          const form = card.querySelector('form') as HTMLFormElement;
          const f = new FormData(form);
          const item = String(f.get('item')) as ItemId;
          const qty = Math.floor(Number(f.get('qty')));
          const s = c.getState();
          if (!ITEMS[item] || qty < 1 || qty > s.inv[item])
            return c.toast('개수를 확인해 주세요', 'bad');
          try {
            await this.api('/gift', {
              method: 'POST',
              body: { to, item, qty, note: String(f.get('note') ?? '') },
            });
            s.inv[item] -= qty;
            c.refresh();
            void this.upload();
            c.toast(`${to}님에게 ${ITEMS[item].name} ${qty}개를 보냈어요`, 'good');
            void this.show('players');
          } catch (er) {
            c.toast((er as Error).message, 'bad');
          }
        });
      },
    );
  }
}
