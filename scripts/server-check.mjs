// 온라인 서버 점검: wrangler dev(로컬 workerd)를 띄우고 가입·로그인·저장·접속자·거래·선물·우편을 확인한다.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const external = !!process.env.SERVER_RUNNING;
const dev = external
  ? null
  : spawn(
      'npx',
      [
        'wrangler',
        'dev',
        '--port',
        String(PORT),
        '--ip',
        '127.0.0.1',
        '--persist-to',
        '/tmp/yf-wrangler',
      ],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
      },
    );
let log = '';
dev?.stdout.on('data', (d) => (log += d));
dev?.stderr.on('data', (d) => (log += d));
const stop = () => dev?.kill('SIGTERM');
const opened = (ws) =>
  new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = (e) => rej(new Error('WebSocket 연결 실패: ' + (e.message ?? '')));
    setTimeout(() => rej(new Error('WebSocket 시간 초과')), 10000);
  });

let pass = 0;
const ok = (name) => {
  pass++;
  console.log('✓', name);
};
try {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(BASE + '/api/health')).ok) break;
    } catch {
      /* 아직 */
    }
    if (i > 240) throw new Error('wrangler dev가 뜨지 않음\n' + log);
    await new Promise((r) => setTimeout(r, 500));
  }
  ok('서버 실행');
  const call = async (path, { token, method = 'GET', body } = {}) => {
    const r = await fetch(BASE + '/api' + path, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  };
  const html = await (await fetch(BASE + '/')).text();
  assert.match(html, /윤성이네 농장/);
  ok('게임 화면(정적 파일)');

  const tag = Date.now().toString(36).slice(-5);
  const A = `농부${tag}`.slice(0, 12);
  const B = `윤성${tag}`.slice(0, 12);
  assert.equal(
    (await call('/signup', { method: 'POST', body: { name: 'a', password: '1234' } })).status,
    400,
  );
  const sa = await call('/signup', { method: 'POST', body: { name: A, password: 'pass1' } });
  assert.equal(sa.status, 200, JSON.stringify(sa.data));
  assert.equal(
    (await call('/signup', { method: 'POST', body: { name: A, password: 'x1234' } })).status,
    409,
  );
  const sb = await call('/signup', { method: 'POST', body: { name: B, password: 'pass2' } });
  ok('회원가입 (이름 규칙·중복 확인)');
  assert.equal(
    (await call('/login', { method: 'POST', body: { name: A, password: 'nope' } })).status,
    401,
  );
  const la = await call('/login', { method: 'POST', body: { name: A, password: 'pass1' } });
  assert.equal(la.status, 200);
  const ta = la.data.token;
  const tb = sb.data.token;
  assert.equal((await call('/me', { token: ta })).data.name, A);
  assert.equal((await call('/me')).status, 401);
  ok('로그인 · 잘못된 비밀번호 거절');

  await call('/save', { token: ta, method: 'PUT', body: '{"version":2,"coins":123}' });
  assert.equal(JSON.parse((await call('/save', { token: ta })).data.save).coins, 123);
  ok('클라우드 저장·불러오기');

  const wsA = new WebSocket(`${BASE.replace('http', 'ws')}/api/ws?token=${ta}&level=7`);
  const msgsA = [];
  wsA.onmessage = (e) => msgsA.push(JSON.parse(e.data));
  await opened(wsA);
  const wsB = new WebSocket(`${BASE.replace('http', 'ws')}/api/ws?token=${tb}&level=3`);
  await opened(wsB);
  await new Promise((r) => setTimeout(r, 400));
  const online = (await call('/online')).data.players.map((p) => p.name);
  assert.ok(online.includes(A) && online.includes(B), online.join());
  assert.ok(msgsA.some((m) => m.type === 'online' && m.players.length >= 2));
  wsB.close();
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(!(await call('/online')).data.players.some((p) => p.name === B));
  ok('접속자 목록 (들어오고 나가기)');

  const post = await call('/trades', {
    token: ta,
    method: 'POST',
    body: { item: 'egg', qty: 5, price: 90 },
  });
  assert.equal(post.status, 200);
  assert.equal(
    (
      await call('/trades', {
        token: ta,
        method: 'POST',
        body: { item: 'gold?', qty: 1, price: 1 },
      })
    ).status,
    400,
  );
  const list = (await call('/trades', { token: tb })).data.open;
  assert.ok(list.some((t) => t.id === post.data.id && t.seller === A));
  assert.equal(
    (await call(`/trades/${post.data.id}/buy`, { token: ta, method: 'POST' })).status,
    400,
  );
  const buy = await call(`/trades/${post.data.id}/buy`, { token: tb, method: 'POST' });
  assert.deepEqual([buy.data.item, buy.data.qty, buy.data.price], ['egg', 5, 90]);
  assert.equal(
    (await call(`/trades/${post.data.id}/buy`, { token: tb, method: 'POST' })).status,
    409,
  );
  ok('거래소: 올리기 · 사기 · 두 번 사기 막기');

  const p2 = await call('/trades', {
    token: ta,
    method: 'POST',
    body: { item: 'bread', qty: 2, price: 50 },
  });
  assert.equal(
    (await call(`/trades/${p2.data.id}/cancel`, { token: tb, method: 'POST' })).status,
    409,
  );
  assert.equal(
    (await call(`/trades/${p2.data.id}/cancel`, { token: ta, method: 'POST' })).status,
    200,
  );
  ok('거래소: 내 물건 내리기');

  const g = await call('/gift', {
    token: tb,
    method: 'POST',
    body: { to: A, item: 'carrot', qty: 3, note: '안녕!' },
  });
  assert.equal(g.status, 200);
  assert.equal(
    (
      await call('/gift', {
        token: tb,
        method: 'POST',
        body: { to: '없는사람zz', item: 'carrot', qty: 1 },
      })
    ).status,
    404,
  );
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(msgsA.some((m) => m.type === 'mail'));
  const mail = (await call('/mail/claim', { token: ta, method: 'POST' })).data.mail;
  const coins = mail.reduce((n, m) => n + m.coins, 0);
  assert.equal(coins, 90);
  assert.ok(mail.some((m) => m.kind === 'return' && m.item === 'bread' && m.qty === 2));
  assert.ok(mail.some((m) => m.kind === 'gift' && m.item === 'carrot' && m.qty === 3));
  assert.equal((await call('/mail', { token: ta })).data.mail.length, 0);
  ok('우편함: 판매 대금 · 돌려받은 물건 · 선물 (한 번만 받기)');

  await call('/logout', { token: ta, method: 'POST' });
  assert.equal((await call('/me', { token: ta })).status, 401);
  ok('로그아웃');
  wsA.close();
  console.log(`\n${pass}/${pass} 통과`);
} catch (e) {
  console.error('✗', e.message);
  console.error(log.slice(-3000));
  process.exitCode = 1;
} finally {
  stop();
}
