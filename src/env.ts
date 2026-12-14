// 섬 지형 · 셰이더 물 · 하늘 돔 · 풀숲.

import * as THREE from 'three';
import { GRID, TILE } from './data.ts';

export const SEA_LEVEL = -0.55;
const HALF = (GRID * TILE) / 2;

// ---------- 노이즈 ----------
function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, oct = 4): number {
  let f = 0;
  let amp = 0.5;
  let fr = 1;
  for (let i = 0; i < oct; i++) {
    f += vnoise(x * fr, y * fr) * amp;
    fr *= 2.03;
    amp *= 0.5;
  }
  return f;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** 농장 가장자리에서 떨어진 거리 (농장 안은 0). */
function farmDist(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - HALF - 1.2);
  const dz = Math.max(0, Math.abs(z) - HALF - 1.2);
  return Math.hypot(dx, dz);
}

export function coastRadius(x: number, z: number): number {
  const a = Math.atan2(z, x);
  return (
    36 +
    4 * Math.sin(a * 3 + 1) +
    2.5 * Math.cos(a * 5 + 0.3) +
    (fbm(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9) - 0.5) * 8
  );
}

/** 지형 높이. 농장 고원은 -0.22로 평평. */
export function heightAt(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const coast = coastRadius(x, z);
  const land = smooth(coast + 3, coast - 5, d); // 1 내륙, 0 바다
  const fd = farmDist(x, z);
  const rolling = (fbm(x * 0.06 + 3, z * 0.06 - 2) - 0.45) * 3.2;
  const northHill = smooth(-HALF + 2, -HALF - 16, z) * 3.4 * smooth(26, 4, Math.abs(x + 6));
  let h = 0.15 + Math.max(0, rolling) * smooth(1, 9, fd) + northHill * smooth(2, 10, fd);
  // 농장 고원
  h = THREE.MathUtils.lerp(-0.22, h, smooth(0, 3.5, fd));
  // 연못
  const pd = Math.hypot((x - HALF - 7) / 1.25, z - 7);
  h -= smooth(4.2, 1.2, pd) * 1.1;
  return h * land + (SEA_LEVEL - 2.4) * (1 - land) + land * (1 - land) * 0.4;
}

export const POND = { x: HALF + 7, z: 7, rx: 4.2 * 1.25, rz: 4.2 };

// ---------- 지형 메시 ----------
export function createTerrain(): THREE.Mesh {
  const size = 160;
  const seg = 240;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const grassA = new THREE.Color(0x7fbf4d);
  const grassB = new THREE.Color(0x5e9e3c);
  const grassC = new THREE.Color(0xa9c95a);
  const sand = new THREE.Color(0xecd8a0);
  const wetSand = new THREE.Color(0xc9b17a);
  const deep = new THREE.Color(0x7e8f72);
  const rock = new THREE.Color(0x8d8a80);
  const farmDirt = new THREE.Color(0x8fbd55);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const n = fbm(x * 0.12, z * 0.12);
    c.copy(grassA)
      .lerp(grassB, smooth(0.35, 0.7, n))
      .lerp(grassC, smooth(0.62, 0.8, fbm(x * 0.05 + 7, z * 0.05)) * 0.7);
    if (farmDist(x, z) < 0.5) c.lerp(farmDirt, 0.25);
    const slope = 1 - nor.getY(i);
    if (slope > 0.18) c.lerp(rock, smooth(0.18, 0.4, slope));
    const fdist = farmDist(x, z);
    if (y < 0.05 && fdist > 3.5) c.lerp(sand, smooth(0.05, -0.25, y) * smooth(3.5, 6, fdist));
    if (y < SEA_LEVEL + 0.15) c.lerp(wetSand, smooth(SEA_LEVEL + 0.15, SEA_LEVEL - 0.2, y));
    if (y < SEA_LEVEL - 0.6) c.lerp(deep, smooth(SEA_LEVEL - 0.6, SEA_LEVEL - 2.5, y));
    const j = (hash(x * 3.1, z * 2.7) - 0.5) * 0.04;
    col[i * 3] = c.r + j;
    col[i * 3 + 1] = c.g + j;
    col[i * 3 + 2] = c.b + j;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(
    geo,
    seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })),
  );
  m.receiveShadow = true;
  m.name = 'terrain';
  return m;
}

// ---------- 물 ----------
export function createWater(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  // 물가 거품을 위해 지형 높이를 텍스처로 굽는다
  const N = 256;
  const span = 160;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1) - 0.5) * span;
      const z = (j / (N - 1) - 0.5) * span;
      const depth = SEA_LEVEL - heightAt(x, z); // + 물속, - 땅
      const v = Math.min(255, Math.max(0, Math.round((depth + 1) * 64)));
      const k = (j * N + i) * 4;
      data[k] = v;
      data[k + 1] = v;
      data[k + 2] = v;
      data[k + 3] = 255;
    }
  }
  const depthTex = new THREE.DataTexture(data, N, N);
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uDepth: { value: null },
      uSpan: { value: span },
      uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uDeep: { value: new THREE.Color(0x1f7fae) },
      uShallow: { value: new THREE.Color(0x4fd1d9) },
      uDay: { value: 1 },
    },
  ]);
  uniforms.uDepth.value = depthTex;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p,1.0);
        wp.y += sin(wp.x*0.35 + uTime*1.1)*0.05 + cos(wp.z*0.28 + uTime*0.9)*0.05;
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D uDepth; uniform float uSpan;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uDeep; uniform vec3 uShallow; uniform float uDay;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
      void main(){
        vec2 uv = vWorld.xz / uSpan + 0.5;
        float depth = 10.0;
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) depth = texture2D(uDepth, uv).r * 255.0 / 64.0 - 1.0;
        float shallow = 1.0 - smoothstep(0.0, 1.6, depth);
        vec3 col = mix(uDeep, uShallow, shallow);
        // 잔물결 노멀
        vec2 q = vWorld.xz * 0.9;
        float e = 0.15;
        float w0 = n(q + uTime*0.35) + n(q*1.9 - uTime*0.27)*0.5;
        float wx = n(q + vec2(e,0) + uTime*0.35) + n((q+vec2(e,0))*1.9 - uTime*0.27)*0.5;
        float wz = n(q + vec2(0,e) + uTime*0.35) + n((q+vec2(0,e))*1.9 - uTime*0.27)*0.5;
        vec3 nrm = normalize(vec3((w0-wx)*1.6, 1.0, (w0-wz)*1.6));
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(nrm, H), 0.0), 160.0) * 2.2 * uDay;
        float fres = pow(1.0 - max(dot(nrm, V), 0.0), 3.0);
        col = mix(col, vec3(0.75,0.9,1.0), fres*0.35*uDay);
        col *= mix(0.35, 1.0, uDay);
        col += uSunColor * spec;
        // 물가 거품
        float band = sin(depth*18.0 - uTime*2.2 + n(vWorld.xz*0.6)*6.0)*0.5+0.5;
        float foam = smoothstep(0.32, 0.0, depth) + smoothstep(0.9, 1.0, band) * smoothstep(0.75, 0.15, depth) * 0.8;
        foam *= smoothstep(0.35, 0.65, n(vWorld.xz*1.4 + uTime*0.2) + 0.3);
        col = mix(col, vec3(1.0) * mix(0.45, 1.0, uDay), clamp(foam, 0.0, 1.0)*0.9);
        float alpha = mix(0.93, 0.62, shallow);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600, 120, 120).rotateX(-Math.PI / 2),
    mat,
  );
  mesh.position.y = SEA_LEVEL;
  mesh.name = 'sea';
  return { mesh, uniforms };
}

// ---------- 하늘 ----------
export function createSky(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const uniforms = {
    uTop: { value: new THREE.Color(0x5aa9e6) },
    uHorizon: { value: new THREE.Color(0xcfeefc) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uNight: { value: 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight; uniform float uTime;
      varying vec3 vDir;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float t = clamp(d.y*1.4 + 0.1, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(t, 0.7));
        vec3 s = normalize(uSunDir);
        float sd = max(dot(d, s), 0.0);
        col += uSunColor * (pow(sd, 900.0)*6.0 + pow(sd, 12.0)*0.35);
        // 달
        float md = max(dot(d, -s), 0.0);
        col += vec3(0.85,0.9,1.0) * (smoothstep(0.9993, 0.9996, md)*1.6 + pow(md, 60.0)*0.15) * uNight;
        // 별
        vec3 g = floor(d * 220.0);
        float st = step(0.996, h(g)) * (0.6 + 0.4*sin(uTime*2.0 + h(g+1.0)*30.0));
        col += vec3(st) * uNight * smoothstep(0.0, 0.25, d.y);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// ---------- 바람 셰이더 (풀·작물·나뭇잎 공용) ----------
export const wind = { uTime: { value: 0 }, uStrength: { value: 1 } };

// ---------- 계절 색 (단풍·눈) ----------
export const FOLIAGE = { uTint: { value: new THREE.Color(1, 1, 1) }, uSnow: { value: 0 } };
export const GROUND = { uTint: { value: new THREE.Color(1, 1, 1) }, uSnow: { value: 0 } };

function seasonalChunk(
  sh: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string; vertexShader: string },
  u: typeof FOLIAGE,
): void {
  sh.uniforms.uTint = u.uTint;
  sh.uniforms.uSnow = u.uSnow;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vUpN;')
    .replace(
      '#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nvUpN = normalize(mat3(modelMatrix) * objectNormal).y;',
    );
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nuniform vec3 uTint; uniform float uSnow; varying float vUpN;',
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb *= uTint;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), uSnow * smoothstep(0.15, 0.6, vUpN));`,
    );
}

/** 땅·풀 재질에 계절 색을 입힌다. */
export function seasonal(
  m: THREE.MeshStandardMaterial,
  u: typeof FOLIAGE = GROUND,
): THREE.MeshStandardMaterial {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    seasonalChunk(sh, u);
  };
  const key = m.customProgramCacheKey?.() ?? '';
  m.customProgramCacheKey = () => `${key}seasonal${u === FOLIAGE ? 'f' : 'g'}`;
  return m;
}

/**
 * MeshStandardMaterial을 바람에 흔들리게 만든다.
 * world=false: 메시 로컬 높이 기준(나무·풀). world=true: 월드 높이 기준(작물 — 줄기와 이삭이 같이 흔들림).
 */
export function windy(
  m: THREE.MeshStandardMaterial,
  amount = 0.08,
  world = false,
): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime;
    sh.uniforms.uWind = wind.uStrength;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 wpos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #elif defined(USE_BATCHING)
          vec4 wpos = modelMatrix * batchingMatrix * vec4(transformed, 1.0);
        #else
          vec4 wpos = modelMatrix * vec4(transformed, 1.0);
        #endif
        float wh = ${world ? 'max(wpos.y, 0.0)' : 'max(transformed.y, 0.0)'};
        float wk = wh * ${amount.toFixed(3)} * uWind;
        float wph = uTime*1.7 + wpos.x*0.3 + wpos.z*0.22;
        transformed.x += (sin(wph) + sin(wph*2.3)*0.35) * wk;
        transformed.z += cos(wph*0.8) * wk * 0.6;`,
      );
    if (!world) seasonalChunk(sh, FOLIAGE);
  };
  m.customProgramCacheKey = () => `windy${amount}${world}`;
  return m;
}

// ---------- 풀숲 (인스턴싱) ----------
export function createGrass(
  count: number,
  place: (i: number) => [number, number] | null,
  tall = 1,
): THREE.InstancedMesh {
  const blade = new THREE.ConeGeometry(0.06, 0.42 * tall, 3, 1);
  blade.translate(0, 0.21 * tall, 0);
  const mat = windy(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: false }),
    0.5,
  );
  const mesh = new THREE.InstancedMesh(blade, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < count * 3 && n < count; i++) {
    const at = place(i);
    if (!at) continue;
    const [x, z] = at;
    const y = heightAt(x, z);
    if (y < 0.02) continue;
    q.setFromEuler(
      new THREE.Euler((hash(i, 1) - 0.5) * 0.5, hash(i, 2) * 6.28, (hash(i, 3) - 0.5) * 0.5),
    );
    s.set(1, 0.6 + hash(i, 4) * 0.9, 1);
    m.compose(p.set(x, y, z), q, s);
    mesh.setMatrixAt(n, m);
    c.setHSL(0.24 + hash(i, 5) * 0.06, 0.55, 0.32 + hash(i, 6) * 0.14);
    mesh.setColorAt(n, c);
    n++;
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  return mesh;
}
