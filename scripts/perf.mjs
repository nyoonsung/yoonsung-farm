// 성능 측정: 꽉 찬 농장에서 한 프레임의 드로우콜·삼각형 수와 평균 프레임 시간을 잰다.
// 헤드리스 소프트웨어 렌더링이라 절대 FPS는 실제 기기보다 훨씬 낮다. 변경 전후 비교용.
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const server = await preview({ preview: { port: 4340 }, logLevel: 'silent' });
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto(server.resolvedUrls.local[0] + '?qa=1');
await p.waitForTimeout(2500);
await p.click('#btn-new');
await p.evaluate((q) => {
  const f = window.__farm;
  const s = f.state;
  const G = f.G;
  s.level = 40;
  s.xp = 33000;
  s.coins = 1e7;
  s.storageCap = 5000;
  s.crowTimer = 1e9;
  // 땅 전부 사기
  for (let k = 0; k < 6; k++)
    for (let z = 0; z < 20; z += 2) for (let x = 0; x < 20; x += 2) G.buyPlot(s, x, z);
  const B = [
    'coop',
    'barn',
    'sheep',
    'windmill',
    'bakery',
    'dairy',
    'jam',
    'juicer',
    'beehive',
    'greenhouse',
    'scarecrow',
    'sprinkler',
    'compost',
    'oilpress',
    'sugarmill',
    'loom',
    'fountain',
    'flowerbed',
    'bench',
    'lamp',
    'arch',
    'statue',
    'picnic',
    'birdbath',
    'tree',
  ];
  let i = 0;
  for (let x = 0; x < 20; x++) G.build(s, x, 0, B[i++ % B.length]);
  for (let x = 0; x < 20; x++) G.build(s, x, 19, B[i++ % B.length]);
  const crops = [
    'carrot',
    'wheat',
    'potato',
    'strawberry',
    'radish',
    'corn',
    'tomato',
    'blueberry',
    'sunflower',
    'pumpkin',
    'cabbage',
    'grape',
    'sugarcane',
  ];
  let k = 0;
  for (let z = 1; z < 19; z++)
    for (let x = 0; x < 20; x++) {
      G.till(s, x, z);
      s.tiles[z * 20 + x].crop = {
        id: crops[k++ % crops.length],
        growth: (k % 4) / 3,
        watered: false,
        bug: false,
        withered: false,
      };
    }
  s.time = 150 * 0.45;
  s.weather = 'sunny';
  // 비교를 위해 최고 품질로 고정
  if (f.farm.setQuality) {
    f.farm.autoQuality = false;
    f.farm.setQuality(q);
  }
}, process.env.QUALITY ?? 'high');
await p.waitForTimeout(2500);
const r = await p.evaluate(
  () =>
    new Promise((resolve) => {
      const R = window.__farm.farm.renderer;
      R.info.autoReset = false;
      R.info.reset();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const calls = R.info.render.calls;
          const tris = R.info.render.triangles;
          R.info.autoReset = true;
          const t0 = performance.now();
          let n = 0;
          const loop = () => {
            n++;
            if (performance.now() - t0 < 5000) requestAnimationFrame(loop);
            else
              resolve({
                calls,
                tris,
                frames: n,
                ms: (performance.now() - t0) / n,
                objects: (() => {
                  let c = 0;
                  window.__farm.farm.scene.traverse(() => c++);
                  return c;
                })(),
                quality: window.__farm.farm.quality,
              });
          };
          requestAnimationFrame(loop);
        }),
      );
    }),
);
console.log(JSON.stringify(r));
if (process.env.BREAKDOWN)
  console.log(
    await p.evaluate(() => {
      const f = window.__farm.farm;
      const out = {};
      const add = (k) => (out[k] = (out[k] ?? 0) + 1);
      f.scene.traverseVisible((o) => {
        if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
        if (o.isInstancedMesh)
          add(`inst:${o.parent === f.scene ? 'pool' : 'other'}:${o.count > 0 ? 'live' : 'empty'}`);
        else if (o.isSprite) add('sprite');
        else add(`mesh:${o.castShadow ? 'shadow' : 'noshadow'}`);
      });
      const tris = {};
      const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
      f.scene.traverseVisible((o) => {
        if (!o.isMesh) return;
        let k = 'mesh';
        for (const n of ['basePool', 'cropPool', 'fencePool', 'decorPool', 'buildPool', 'signPool'])
          if (o.parent === f[n].group) k = n;
        if (o === f.grass) k = 'grass';
        if (o.parent === f.scene && !o.isInstancedMesh && !o.isBatchedMesh)
          k = 'sceneMesh:' + (o.name || o.geometry.type);
        let t = 0;
        if (o.isBatchedMesh) t = o._multiDrawCount ? 0 : 0;
        if (o.isBatchedMesh)
          for (let i = 0; i < o._instanceInfo.length; i++) {
            const ii = o._instanceInfo[i];
            if (ii.active) t += o._geometryInfo[ii.geometryIndex].vertexCount / 3;
          }
        else t = tri(o.geometry) * (o.isInstancedMesh ? o.count : 1);
        tris[k] = Math.round((tris[k] ?? 0) + t);
      });
      out.tris = tris;
      for (const k of ['basePool', 'cropPool', 'fencePool', 'decorPool', 'buildPool', 'signPool'])
        out[k] = f[k].drawCount;
      return JSON.stringify(out);
    }),
  );
await p.screenshot({ path: 'qa-output/perf.png' });
await b.close();
server.httpServer.close();
