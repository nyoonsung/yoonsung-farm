// 윤성이네 농장 온라인 서버 (Cloudflare Workers + Durable Object).
// - 회원가입 · 로그인 · 클라우드 저장
// - 지금 접속한 사람 (WebSocket)
// - 거래소(물건 올리기 · 사기 · 취소) · 선물 · 우편함
// 모든 데이터는 Durable Object 하나(Hub)의 SQLite에 들어 있다.

import { DurableObject } from 'cloudflare:workers';
import { ITEM_ORDER, ITEMS } from '../src/data.ts';

export interface Env {
  ASSETS: Fetcher;
  HUB: DurableObjectNamespace<Hub>;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      // 모든 요청을 하나의 Hub로 보낸다 (작은 게임이라 하나로 충분하다)
      const hub = env.HUB.get(env.HUB.idFromName('global'));
      return hub.fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;

// ---------- 공용 ----------
const ITEM_SET = new Set<string>(ITEM_ORDER);
const NAME_RE = /^[0-9A-Za-z가-힣_]{2,12}$/;
const SESSION_DAYS = 30;
const MAX_OPEN_TRADES = 8;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const err = (message: string, status = 400) => json({ error: message }, status);

function hex(buf: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}
async function hashPassword(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const salt = new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 },
    key,
    256,
  );
  return hex(bits);
}
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const intIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;

interface Presence {
  name: string;
  level: number;
  rank: string;
  place: string;
}

type Row = Record<string, SqlStorageValue>;

// ---------- Hub ----------
export class Hub extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (
        name TEXT PRIMARY KEY COLLATE NOCASE,
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        created INTEGER NOT NULL,
        save TEXT,
        saved_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS trades (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        seller TEXT NOT NULL,
        item TEXT NOT NULL,
        qty INTEGER NOT NULL,
        price INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        buyer TEXT,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mail (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        owner TEXT NOT NULL,
        sender TEXT NOT NULL,
        kind TEXT NOT NULL,
        item TEXT,
        qty INTEGER NOT NULL DEFAULT 0,
        coins INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        created INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS trades_open ON trades(status, created);
      CREATE INDEX IF NOT EXISTS mail_owner ON mail(owner);
    `);
  }

  private one(query: string, ...args: SqlStorageValue[]): Row | null {
    const rows = this.sql.exec<Row>(query, ...args).toArray();
    return rows[0] ?? null;
  }

  /** 첫 번째로 가입한 계정 (자동 농사 로봇을 받는다). */
  private ownerName(): string | null {
    return (
      (this.one('SELECT name FROM users ORDER BY created, rowid LIMIT 1')?.name as string) ?? null
    );
  }
  private perks(name: string) {
    return { robot: this.ownerName()?.toLowerCase() === name.toLowerCase() };
  }

  private userFromToken(token: string | null): string | null {
    if (!token) return null;
    const row = this.one('SELECT name, expires FROM sessions WHERE token = ?', token);
    if (!row || (row.expires as number) < Date.now()) return null;
    return row.name as string;
  }

  private newSession(name: string): string {
    const token = randomHex(32);
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.sql.exec(
      'INSERT INTO sessions (token, name, expires) VALUES (?, ?, ?)',
      token,
      name,
      Date.now() + SESSION_DAYS * 86_400_000,
    );
    return token;
  }

  private mail(
    owner: string,
    sender: string,
    kind: string,
    item: string | null,
    qty: number,
    coins: number,
    note: string,
  ) {
    this.sql.exec(
      'INSERT INTO mail (owner, sender, kind, item, qty, coins, note, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      owner,
      sender,
      kind,
      item,
      qty,
      coins,
      note,
      Date.now(),
    );
    this.notify(owner, { type: 'mail' });
  }

  // ---------- 접속자 ----------
  private online(): Presence[] {
    const seen = new Map<string, Presence>();
    for (const ws of this.ctx.getWebSockets()) {
      const p = ws.deserializeAttachment() as Presence | null;
      if (p) seen.set(p.name.toLowerCase(), p);
    }
    return [...seen.values()].sort((a, b) => b.level - a.level);
  }
  private broadcast(msg: unknown): void {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data);
      } catch {
        /* 끊긴 연결 */
      }
    }
  }
  private notify(name: string, msg: unknown): void {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets(name.toLowerCase())) {
      try {
        ws.send(data);
      } catch {
        /* 끊긴 연결 */
      }
    }
  }
  private presenceChanged(): void {
    this.broadcast({ type: 'online', players: this.online() });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 500) return;
    let msg: { type?: string; level?: unknown; rank?: unknown; place?: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === 'status') {
      const p = ws.deserializeAttachment() as Presence;
      const level = intIn(msg.level, 1, 999) ?? p.level;
      const rank = typeof msg.rank === 'string' ? msg.rank.slice(0, 10) : p.rank;
      const place = typeof msg.place === 'string' ? msg.place.slice(0, 10) : p.place;
      if (level !== p.level || rank !== p.rank || place !== p.place) {
        ws.serializeAttachment({ ...p, level, rank, place });
        this.presenceChanged();
      }
    } else if (msg.type === 'ping') ws.send('{"type":"pong"}');
  }
  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      /* 이미 닫힘 */
    }
    this.presenceChanged();
  }
  async webSocketError(): Promise<void> {
    this.presenceChanged();
  }

  // ---------- HTTP ----------
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api/, '');
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : url.searchParams.get('token');
    try {
      if (path === '/health') return json({ ok: true });
      if (path === '/signup' && req.method === 'POST') return await this.signup(req);
      if (path === '/login' && req.method === 'POST') return await this.login(req);

      const me = this.userFromToken(token);
      if (path === '/ws') {
        if (req.headers.get('upgrade') !== 'websocket') return err('WebSocket이 필요해요', 426);
        if (!me) return err('로그인이 필요해요', 401);
        const pair = new WebSocketPair();
        this.ctx.acceptWebSocket(pair[1], [me.toLowerCase()]);
        pair[1].serializeAttachment({
          name: me,
          level: intIn(Number(url.searchParams.get('level')), 1, 999) ?? 1,
          rank: '',
          place: '',
        } satisfies Presence);
        this.presenceChanged();
        return new Response(null, { status: 101, webSocket: pair[0] });
      }
      if (path === '/online') return json({ players: this.online() });
      if (!me) return err('로그인이 필요해요', 401);

      if (path === '/me') return json({ name: me, ...this.perks(me) });
      if (path === '/logout' && req.method === 'POST') {
        this.sql.exec('DELETE FROM sessions WHERE token = ?', token);
        return json({ ok: true });
      }
      if (path === '/save' && req.method === 'GET') {
        const row = this.one('SELECT save, saved_at FROM users WHERE name = ?', me);
        return json({ save: row?.save ?? null, savedAt: row?.saved_at ?? null });
      }
      if (path === '/save' && req.method === 'PUT') {
        const text = await req.text();
        if (text.length > 400_000) return err('저장 데이터가 너무 커요', 413);
        const now = Date.now();
        this.sql.exec('UPDATE users SET save = ?, saved_at = ? WHERE name = ?', text, now, me);
        return json({ savedAt: now });
      }
      if (path === '/trades' && req.method === 'GET') return this.listTrades(me);
      if (path === '/trades' && req.method === 'POST') return await this.postTrade(req, me);
      const m = path.match(/^\/trades\/(\d+)\/(buy|cancel)$/);
      if (m && req.method === 'POST')
        return m[2] === 'buy' ? this.buy(Number(m[1]), me) : this.cancel(Number(m[1]), me);
      if (path === '/gift' && req.method === 'POST') return await this.gift(req, me);
      if (path === '/mail' && req.method === 'GET') return this.listMail(me);
      if (path === '/mail/claim' && req.method === 'POST') return this.claimMail(me);
      return err('없는 주소예요', 404);
    } catch (e) {
      console.error(e);
      return err('서버 오류가 났어요', 500);
    }
  }

  private async body(req: Request): Promise<Record<string, unknown>> {
    try {
      const b = await req.json();
      return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  private async signup(req: Request): Promise<Response> {
    const b = await this.body(req);
    const name = String(b.name ?? '').trim();
    const password = String(b.password ?? '');
    if (!NAME_RE.test(name)) return err('이름은 한글·영어·숫자 2~12자로 지어 주세요');
    if (password.length < 4 || password.length > 64) return err('비밀번호는 4~64자로 정해 주세요');
    if (this.one('SELECT name FROM users WHERE name = ?', name))
      return err('이미 있는 이름이에요', 409);
    const salt = randomHex(16);
    const hash = await hashPassword(password, salt);
    this.sql.exec(
      'INSERT INTO users (name, salt, hash, created) VALUES (?, ?, ?, ?)',
      name,
      salt,
      hash,
      Date.now(),
    );
    return json({ name, token: this.newSession(name), ...this.perks(name) });
  }

  private async login(req: Request): Promise<Response> {
    const b = await this.body(req);
    const row = this.one(
      'SELECT name, salt, hash FROM users WHERE name = ?',
      String(b.name ?? '').trim(),
    );
    const hash = row ? await hashPassword(String(b.password ?? ''), row.salt as string) : '';
    if (!row || !safeEqual(hash, row.hash as string))
      return err('이름이나 비밀번호가 맞지 않아요', 401);
    const name = row.name as string;
    return json({ name, token: this.newSession(name), ...this.perks(name) });
  }

  private listTrades(me: string): Response {
    const open = this.sql
      .exec<Row>(
        "SELECT id, seller, item, qty, price, created FROM trades WHERE status = 'open' ORDER BY created DESC LIMIT 60",
      )
      .toArray();
    const mine = this.sql
      .exec<Row>(
        'SELECT id, seller, item, qty, price, status, buyer, created FROM trades WHERE seller = ? ORDER BY created DESC LIMIT 20',
        me,
      )
      .toArray();
    return json({ open, mine });
  }

  private async postTrade(req: Request, me: string): Promise<Response> {
    const b = await this.body(req);
    const item = String(b.item ?? '');
    const qty = intIn(b.qty, 1, 999);
    const price = intIn(b.price, 1, 10_000_000);
    if (!ITEM_SET.has(item) || !qty || !price) return err('물건·개수·가격을 확인해 주세요');
    const n = this.one("SELECT COUNT(*) AS n FROM trades WHERE seller = ? AND status = 'open'", me)
      ?.n as number;
    if (n >= MAX_OPEN_TRADES) return err(`한 번에 ${MAX_OPEN_TRADES}개까지만 올릴 수 있어요`);
    this.sql.exec(
      'INSERT INTO trades (seller, item, qty, price, created) VALUES (?, ?, ?, ?, ?)',
      me,
      item,
      qty,
      price,
      Date.now(),
    );
    const id = this.one('SELECT last_insert_rowid() AS id')?.id;
    this.broadcast({ type: 'trades' });
    return json({ id });
  }

  private buy(id: number, me: string): Response {
    const t = this.one("SELECT * FROM trades WHERE id = ? AND status = 'open'", id);
    if (!t) return err('이미 팔렸거나 내려간 물건이에요', 409);
    if ((t.seller as string).toLowerCase() === me.toLowerCase())
      return err('내 물건은 살 수 없어요');
    this.sql.exec("UPDATE trades SET status = 'sold', buyer = ? WHERE id = ?", me, id);
    const itemName = ITEMS[t.item as keyof typeof ITEMS]?.name ?? t.item;
    this.mail(
      t.seller as string,
      me,
      'sale',
      null,
      0,
      t.price as number,
      `${itemName} ${t.qty}개 판매 대금`,
    );
    this.broadcast({ type: 'trades' });
    return json({ item: t.item, qty: t.qty, price: t.price, seller: t.seller });
  }

  private cancel(id: number, me: string): Response {
    const t = this.one(
      "SELECT * FROM trades WHERE id = ? AND status = 'open' AND seller = ?",
      id,
      me,
    );
    if (!t) return err('내릴 수 없는 물건이에요', 409);
    this.sql.exec("UPDATE trades SET status = 'cancelled' WHERE id = ?", id);
    this.mail(me, '거래소', 'return', t.item as string, t.qty as number, 0, '거래소에서 내린 물건');
    this.broadcast({ type: 'trades' });
    return json({ ok: true });
  }

  private async gift(req: Request, me: string): Promise<Response> {
    const b = await this.body(req);
    const to = String(b.to ?? '').trim();
    const item = String(b.item ?? '');
    const qty = intIn(b.qty, 1, 999);
    if (!ITEM_SET.has(item) || !qty) return err('물건·개수를 확인해 주세요');
    const target = this.one('SELECT name FROM users WHERE name = ?', to);
    if (!target) return err('그런 이름의 농부가 없어요', 404);
    if ((target.name as string).toLowerCase() === me.toLowerCase())
      return err('나에게는 보낼 수 없어요');
    const note = String(b.note ?? '').slice(0, 40);
    this.mail(target.name as string, me, 'gift', item, qty, 0, note || '선물이에요!');
    return json({ ok: true, to: target.name });
  }

  private listMail(me: string): Response {
    const rows = this.sql
      .exec<Row>(
        'SELECT id, sender, kind, item, qty, coins, note, created FROM mail WHERE owner = ? ORDER BY id',
        me,
      )
      .toArray();
    return json({ mail: rows });
  }

  private claimMail(me: string): Response {
    const rows = this.sql
      .exec<Row>(
        'SELECT id, sender, kind, item, qty, coins, note FROM mail WHERE owner = ? ORDER BY id',
        me,
      )
      .toArray();
    this.sql.exec('DELETE FROM mail WHERE owner = ?', me);
    return json({ mail: rows });
  }
}
