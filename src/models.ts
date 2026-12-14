// 로우폴리 모델: 작물(단계별) · 건물 · 장식 · 아이콘용 물건 · 마을 주민.
// 좌표: Y-Up, 원점 = 바닥 중앙. 타일 한 칸 = TILE(2) 단위.

import * as THREE from 'three';
import { TILE, type BuildingId, type CropId, type ItemId } from './data.ts';
import { windy } from './env.ts';
import { createBuildingExtra, createCropExtra, createItemExtra } from './extras.ts';
import { dyn } from './batch.ts';

export { TILE };

// ---------- 재질 ----------
const cache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = `${color}:${JSON.stringify(opts)}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...opts });
    cache.set(key, m);
  }
  return m;
}
/** 바람에 흔들리는 재질 (잎·줄기). */
export function leafMat(color: number, amount = 0.12, world = false) {
  const key = `leaf:${color}:${amount}:${world}`;
  let m = cache.get(key);
  if (!m) {
    m = windy(
      new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true }),
      amount,
      world,
    );
    cache.set(key, m);
  }
  return m;
}

export function mesh(
  geo: THREE.BufferGeometry,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

export function rnd(seed: number, i: number): number {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

// ---------- 공유 지오메트리 ----------
export const G = {
  frond: (() => {
    // 납작한 깃털 잎
    const g = new THREE.ConeGeometry(0.075, 0.5, 4, 3);
    g.scale(1, 1, 0.35);
    g.translate(0, 0.25, 0);
    return g;
  })(),
  carrotTop: (() => {
    const g = new THREE.CylinderGeometry(0.1, 0.07, 0.16, 8);
    g.translate(0, 0.02, 0);
    return g;
  })(),
  carrotRoot: new THREE.ConeGeometry(0.1, 0.42, 8),
  stalk: (() => {
    const g = new THREE.CylinderGeometry(0.014, 0.02, 1, 4);
    g.translate(0, 0.5, 0);
    return g;
  })(),
  head: new THREE.SphereGeometry(0.05, 6, 5),
  trefoil: new THREE.SphereGeometry(0.13, 7, 5),
  petal: new THREE.SphereGeometry(0.035, 6, 4),
  berry: (() => {
    const g = new THREE.ConeGeometry(0.07, 0.13, 8);
    g.rotateX(Math.PI);
    return g;
  })(),
  vineLeaf: (() => {
    const g = new THREE.CircleGeometry(0.26, 7);
    g.rotateX(-Math.PI / 2);
    return g;
  })(),
  pumpkin: (() => {
    const g = new THREE.SphereGeometry(0.42, 24, 14);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.z, v.x);
      const rib = 1 + 0.08 * Math.cos(a * 9);
      v.x *= rib;
      v.z *= rib;
      v.y *= 0.72;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  })(),
  stem: (() => {
    const g = new THREE.CylinderGeometry(0.035, 0.05, 0.2, 6);
    g.translate(0, 0.1, 0);
    return g;
  })(),
};

export const SPOTS4: [number, number][] = [
  [-0.45, -0.45],
  [0.45, -0.45],
  [-0.45, 0.45],
  [0.45, 0.45],
];

// ---------- 작물 ----------
/** stage: 0 새싹 · 1 자람 · 2 거의 다 · 3 수확 가능. */
export function createCrop(id: CropId, stage: number, seed: number): THREE.Group {
  const extra = createCropExtra(id, stage, seed);
  if (extra) return extra;
  const g = new THREE.Group();
  const s = [0.38, 0.68, 0.9, 1][stage];
  const green = leafMat(0x5fb041, 0.12, true);
  const dark = leafMat(0x3f8a2e, 0.12, true);

  if (id === 'carrot') {
    SPOTS4.forEach(([x, z], i) => {
      const p = new THREE.Group();
      const leaves = 3 + stage;
      for (let k = 0; k < leaves; k++) {
        const pivot = new THREE.Group();
        pivot.rotation.y = (k / leaves) * Math.PI * 2 + rnd(seed, i);
        const f = mesh(G.frond, k % 2 ? green : dark);
        f.rotation.x = 0.35 + rnd(seed, i * 7 + k) * 0.3;
        pivot.add(f);
        p.add(pivot);
      }
      if (stage >= 2) {
        const top = mesh(
          G.carrotTop,
          mat(0xf07f1e, { roughness: 0.6 }),
          0,
          stage === 3 ? 0.06 : 0,
          0,
        );
        p.add(top);
      }
      p.position.set(x + (rnd(seed, i + 3) - 0.5) * 0.12, 0, z + (rnd(seed, i + 4) - 0.5) * 0.12);
      p.scale.setScalar(s * (0.9 + rnd(seed, i + 5) * 0.2));
      g.add(p);
    });
  } else if (id === 'wheat') {
    const stalkCol = stage === 3 ? 0xe5bb4f : stage === 2 ? 0xb9c552 : 0x6cb446;
    const headCol = stage === 3 ? 0xf2cd66 : 0xc8d264;
    for (let i = 0; i < 16; i++) {
      const x = ((i % 4) - 1.5) * 0.4 + (rnd(seed, i) - 0.5) * 0.15;
      const z = (Math.floor(i / 4) - 1.5) * 0.4 + (rnd(seed, i + 20) - 0.5) * 0.15;
      const h = (0.55 + rnd(seed, i + 40) * 0.3) * (0.35 + s * 0.85);
      const st = mesh(G.stalk, leafMat(stalkCol, 0.16, true), x, 0, z);
      st.scale.set(1, h, 1);
      g.add(st);
      if (stage >= 2) {
        const hd = mesh(G.head, leafMat(headCol, 0.16, true), x, 0, z);
        // 이삭은 줄기 끝에: 줄기와 같은 바람을 받도록 y로 올리고 길쭉하게
        hd.position.y = h + 0.07;
        hd.scale.set(0.85, 2.4, 0.85);
        g.add(hd);
      }
    }
  } else if (id === 'strawberry') {
    SPOTS4.forEach(([x, z], i) => {
      const p = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rnd(seed, i);
        const l = mesh(
          G.trefoil,
          k % 2 ? green : dark,
          Math.cos(a) * 0.14,
          0.12 + (k % 2) * 0.05,
          Math.sin(a) * 0.14,
        );
        l.scale.set(1, 0.4, 1);
        p.add(l);
      }
      if (stage === 2) {
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + rnd(seed, i);
          const fl = new THREE.Group();
          for (let q = 0; q < 5; q++) {
            const pe = mesh(
              G.petal,
              mat(0xffffff),
              Math.cos(q * 1.256) * 0.035,
              0,
              Math.sin(q * 1.256) * 0.035,
            );
            pe.scale.set(1, 0.4, 1);
            fl.add(pe);
          }
          fl.add(mesh(G.petal, mat(0xf2c84b), 0, 0.01, 0));
          fl.position.set(Math.cos(a) * 0.2, 0.24, Math.sin(a) * 0.2);
          p.add(fl);
        }
      }
      if (stage === 3) {
        for (let k = 0; k < 5; k++) {
          const a = k * 1.3 + rnd(seed, i);
          const be = mesh(
            G.berry,
            mat(0xe22b36, { roughness: 0.35 }),
            Math.cos(a) * 0.25,
            0.12 + (k % 2) * 0.08,
            Math.sin(a) * 0.25,
          );
          be.add(mesh(G.petal, mat(0x3f8a2e), 0, 0.07, 0));
          p.add(be);
        }
      }
      p.position.set(x, 0, z);
      p.scale.setScalar(s * 1.15);
      g.add(p);
    });
  } else {
    // 호박
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + rnd(seed, k);
      const l = mesh(
        G.vineLeaf,
        k % 2 ? leafMat(0x5fb041, 0.1, true) : leafMat(0x3f8a2e, 0.1, true),
        Math.cos(a) * 0.5,
        0.06 + (k % 3) * 0.04,
        Math.sin(a) * 0.5,
      );
      l.rotation.set((rnd(seed, k + 9) - 0.5) * 0.5, a, (rnd(seed, k + 11) - 0.5) * 0.4);
      g.add(l);
    }
    if (stage >= 1) {
      const size = [0, 0.38, 0.7, 1][stage];
      const color = stage === 3 ? 0xf28a1d : stage === 2 ? 0xe9b44a : 0x9cc44c;
      const pk = mesh(
        G.pumpkin,
        mat(color, { roughness: 0.55, flatShading: false }),
        0,
        0.3 * size,
        0,
      );
      pk.scale.setScalar(size);
      g.add(pk);
      const st = mesh(G.stem, mat(0x6b5a2a), 0, 0.3 * size * 2 - 0.02, 0);
      st.rotation.z = 0.35;
      st.scale.setScalar(Math.max(0.5, size));
      g.add(st);
    }
    g.scale.setScalar(0.65 + s * 0.4);
  }
  return g;
}

// ---------- 밭 ----------
const bedGeo = (() => {
  const g = new THREE.BoxGeometry(TILE * 0.94, 0.22, TILE * 0.94, 1, 1, 1);
  g.translate(0, -0.11, 0);
  return g;
})();
const ridgeGeo = (() => {
  const g = new THREE.CapsuleGeometry(0.17, TILE * 0.72, 3, 8);
  g.rotateZ(Math.PI / 2);
  g.scale(1, 0.55, 1);
  return g;
})();

/** 갈아 둔 밭 (이랑 3줄). */
export function createSoilBed(wet: boolean, fert = false): THREE.Group {
  const g = new THREE.Group();
  if (fert) {
    // 비료 알갱이
    for (let i = 0; i < 14; i++) {
      const gr = mesh(
        new THREE.OctahedronGeometry(0.045, 0),
        mat(i % 2 ? 0xdfe8a8 : 0x8fbf5a),
        (rnd(i, 1) - 0.5) * 1.6,
        0.1,
        (rnd(i, 2) - 0.5) * 1.6,
      );
      g.add(gr);
    }
  }
  const base = mesh(bedGeo, mat(wet ? 0x5d3a22 : 0x8a5a33, { flatShading: false }));
  g.add(base);
  for (const z of [-0.6, 0, 0.6]) {
    const r = mesh(ridgeGeo, mat(wet ? 0x4f311d : 0x9b6a3e, { flatShading: false }), 0, 0.02, z);
    g.add(r);
  }
  if (wet) {
    // 물웅덩이 반짝임
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x8fb6c9,
        roughness: 0.05,
        metalness: 0.2,
        transparent: true,
        opacity: 0.55,
      }),
    );
    puddle.position.set(0.5, 0.005, 0.3);
    g.add(puddle);
  }
  return g;
}

// ---------- 건물 ----------
export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

export function gable(w: number, d: number, h: number, color: number, over = 0.16): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - over, 0);
  shape.lineTo(w / 2 + over, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d + over * 2, bevelEnabled: false });
  geo.translate(0, 0, -(d + over * 2) / 2);
  return mesh(geo, mat(color));
}

/** 지붕: 두 장의 기울어진 판 (기와 느낌). */
export function roofPanels(w: number, d: number, h: number, color: number): THREE.Group {
  const g = new THREE.Group();
  const slope = Math.hypot(w / 2 + 0.18, h);
  const ang = Math.atan2(h, w / 2 + 0.18);
  for (const side of [-1, 1]) {
    const p = mesh(new THREE.BoxGeometry(slope, 0.08, d + 0.36), mat(color));
    p.position.set((side * (w / 2 + 0.18)) / 2, h / 2, 0);
    p.rotation.z = -side * ang;
    g.add(p);
    // 기와 줄
    for (let i = 1; i < 4; i++) {
      const strip = mesh(
        new THREE.BoxGeometry(0.04, 0.05, d + 0.36),
        mat(new THREE.Color(color).multiplyScalar(0.8).getHex()),
      );
      const t = i / 4;
      strip.position.set(side * (w / 2 + 0.18) * (1 - t) * 1, h * t + 0.05, 0);
      g.add(strip);
    }
  }
  const ridge = mesh(
    new THREE.BoxGeometry(0.14, 0.12, d + 0.4),
    mat(new THREE.Color(color).multiplyScalar(0.7).getHex()),
    0,
    h + 0.02,
    0,
  );
  g.add(ridge);
  return g;
}

export interface BuildingModel {
  group: THREE.Group;
  animate(t: number, dt: number, working: boolean, night: boolean): void;
}

/** 모든 창문이 함께 쓰는 유리 재질. 밤에 장면이 한꺼번에 불을 켠다. */
export const GLASS = new THREE.MeshStandardMaterial({
  color: 0x4f7088,
  emissive: 0xffb85c,
  emissiveIntensity: 0,
  roughness: 0.3,
});
export const glassMat = () => GLASS;
/** 모든 가로등 전구가 함께 쓰는 재질 (점광원 대신 발광 + 블룸). */
export const BULB = new THREE.MeshStandardMaterial({
  color: 0xfff1c4,
  emissive: 0xffbe5c,
  emissiveIntensity: 0,
});

/** 작은 반복 물체(물방울 등)를 InstancedMesh 하나로 그린다. */
export function particleSet(
  geo: THREE.BufferGeometry,
  m: THREE.Material,
  n: number,
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, m, n);
  im.frustumCulled = false;
  im.castShadow = false;
  return dyn(im);
}

export function createBuilding(type: BuildingId): BuildingModel {
  const extra = createBuildingExtra(type);
  if (extra) return extra;
  const g = new THREE.Group();
  let animate: BuildingModel['animate'];

  if (type === 'coop') {
    const wood = mat(0xc4473a);
    const trim = mat(0xf7efdf);
    g.add(mesh(new THREE.BoxGeometry(1.5, 0.14, 1.3), mat(0x8b6a4a), 0, 0.07, -0.15));
    g.add(mesh(new THREE.BoxGeometry(1.25, 0.75, 0.95), wood, 0, 0.5, -0.2));
    const r = roofPanels(1.25, 0.95, 0.5, 0x5b4636);
    r.position.set(0, 0.88, -0.2);
    g.add(r);
    g.add(at(gable(1.25, 0.95, 0.5, 0xc4473a, 0), 0, 0.875, -0.2));
    // 문 + X자 장식
    g.add(mesh(new THREE.BoxGeometry(0.38, 0.5, 0.04), trim, 0, 0.4, 0.29));
    g.add(mesh(new THREE.BoxGeometry(0.32, 0.44, 0.05), mat(0x9a3328), 0, 0.4, 0.3));
    for (const s of [-1, 1]) {
      const x = mesh(new THREE.BoxGeometry(0.05, 0.52, 0.03), trim, 0, 0.4, 0.33);
      x.rotation.z = s * 0.62;
      g.add(x);
    }
    g.add(mesh(new THREE.BoxGeometry(0.22, 0.18, 0.04), glassMat(), 0, 1.0, 0.28));
    // 울타리 마당
    const post = new THREE.BoxGeometry(0.06, 0.32, 0.06);
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI;
      g.add(mesh(post, mat(0xd9c19a), Math.cos(a) * 0.85, 0.16, 0.3 + Math.sin(a) * 0.55));
    }
    const rail = mesh(
      new THREE.TorusGeometry(0.85, 0.02, 4, 16, Math.PI),
      mat(0xd9c19a),
      0,
      0.26,
      0.3,
    );
    rail.rotation.x = Math.PI / 2;
    rail.scale.set(1, 0.65, 1);
    g.add(rail);
    g.add(mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.22, 10), mat(0xe3c36a), 0.62, 0.11, -0.72));
    const chickens: THREE.Group[] = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Group();
      const col = i === 2 ? 0xc98a4b : 0xffffff;
      c.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(col), 0, 0.13, 0));
      c.add(mesh(new THREE.SphereGeometry(0.075, 7, 5), mat(col), 0, 0.26, 0.08));
      c.add(mesh(new THREE.BoxGeometry(0.03, 0.06, 0.07), mat(0xe03a2a), 0, 0.35, 0.08));
      const beak = mesh(new THREE.ConeGeometry(0.025, 0.06, 4), mat(0xf2a52b), 0, 0.26, 0.16);
      beak.rotation.x = Math.PI / 2;
      c.add(beak);
      const tail = mesh(new THREE.ConeGeometry(0.06, 0.12, 4), mat(col), 0, 0.2, -0.12);
      tail.rotation.x = -0.9;
      c.add(tail);
      chickens.push(c);
      g.add(dyn(c));
    }
    animate = (t) => {
      chickens.forEach((c, i) => {
        const a = t * (0.4 + i * 0.13) + i * 2.1;
        const r = 0.45 + Math.sin(t * 0.3 + i) * 0.15;
        c.position.set(Math.cos(a) * r, 0, 0.35 + Math.sin(a) * r * 0.55);
        c.rotation.y = -a + Math.PI;
        const peck = Math.max(0, Math.sin(t * 3 + i * 4));
        c.children[1].position.y = 0.26 - peck * 0.08;
      });
    };
  } else if (type === 'sprinkler') {
    g.add(mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.12, 10), mat(0x8d8a80), 0, 0.06, 0));
    g.add(
      mesh(
        new THREE.CylinderGeometry(0.05, 0.06, 0.7, 8),
        mat(0xb08d3a, { metalness: 0.6, roughness: 0.35 }),
        0,
        0.4,
        0,
      ),
    );
    const head = new THREE.Group();
    head.position.y = 0.78;
    head.add(
      mesh(
        new THREE.SphereGeometry(0.09, 10, 8),
        mat(0xd4a93f, { metalness: 0.7, roughness: 0.3 }),
      ),
    );
    for (let k = 0; k < 3; k++) {
      const arm = mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 0.36, 6),
        mat(0xd4a93f, { metalness: 0.7, roughness: 0.3 }),
      );
      arm.rotation.z = Math.PI / 2;
      const pv = new THREE.Group();
      pv.rotation.y = (k / 3) * Math.PI * 2;
      arm.position.x = 0.18;
      pv.add(arm);
      head.add(pv);
    }
    g.add(dyn(head));
    const wet = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 20).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x3e6a7a,
        transparent: true,
        opacity: 0.18,
        roughness: 0.1,
      }),
    );
    wet.position.y = 0.01;
    g.add(wet);
    const dropGeo = new THREE.SphereGeometry(0.04, 5, 4);
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xbfe8ff,
      transparent: true,
      opacity: 0.85,
      roughness: 0.05,
      emissive: 0x335566,
    });
    const drops = particleSet(dropGeo, dropMat, 36);
    g.add(drops);
    const tmp = new THREE.Object3D();
    animate = (t, dt) => {
      head.rotation.y += dt * 2.6;
      for (let i = 0; i < 36; i++) {
        const p = (t * 0.8 + ((i * 0.618) % 1)) % 1;
        const a = head.rotation.y + ((i % 3) / 3) * Math.PI * 2 - p * 0.6;
        const r = 0.2 + p * 2.4;
        tmp.position.set(Math.cos(a) * r, 0.8 + p * 1.1 - p * p * 1.85, -Math.sin(a) * r);
        tmp.scale.setScalar(1 - p * 0.5);
        tmp.updateMatrix();
        drops.setMatrixAt(i, tmp.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    };
  } else if (type === 'windmill') {
    const stone = mat(0x9d9a91);
    g.add(mesh(new THREE.CylinderGeometry(0.78, 0.85, 0.5, 10), stone, 0, 0.25, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.46, 0.66, 1.9, 8), mat(0xf3ede0), 0, 1.45, 0));
    for (const y of [0.9, 1.6])
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.62 - (y - 0.9) * 0.2, 0.63 - (y - 0.9) * 0.2, 0.06, 8),
          mat(0x8a5a32),
          0,
          y,
          0,
        ),
      );
    g.add(mesh(new THREE.ConeGeometry(0.62, 0.75, 8), mat(0x8c3b2e), 0, 2.75, 0));
    g.add(mesh(new THREE.BoxGeometry(0.34, 0.5, 0.06), mat(0x6b4a2f), 0, 0.68, 0.64));
    const win = mesh(new THREE.BoxGeometry(0.2, 0.24, 0.05), glassMat(), 0, 1.75, 0.52);
    g.add(win);
    for (const [x, z] of [
      [0.7, 0.55],
      [0.95, 0.2],
    ]) {
      const sack = mesh(new THREE.SphereGeometry(0.17, 8, 6), mat(0xead9b5), x, 0.17, z);
      sack.scale.set(1, 1.2, 1);
      g.add(sack);
    }
    const hub = new THREE.Group();
    hub.position.set(0, 2.35, 0.62);
    hub.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), mat(0x5a3b22)));
    for (let k = 0; k < 4; k++) {
      const blade = new THREE.Group();
      blade.rotation.z = (k * Math.PI) / 2;
      blade.add(mesh(new THREE.BoxGeometry(0.06, 1.45, 0.04), mat(0x7b5534), 0, 0.72, 0));
      const sail = mesh(
        new THREE.BoxGeometry(0.3, 1.0, 0.015),
        mat(0xfaf4e2, { side: THREE.DoubleSide }),
        0.17,
        0.86,
        0,
      );
      blade.add(sail);
      for (let q = 0; q < 4; q++)
        blade.add(
          mesh(new THREE.BoxGeometry(0.32, 0.02, 0.03), mat(0x7b5534), 0.17, 0.42 + q * 0.29, 0.01),
        );
      hub.add(blade);
    }
    g.add(dyn(hub));
    let speed = 0.4;
    animate = (_t, dt, working, night) => {
      speed += ((working ? 3.2 : 0.45) - speed) * Math.min(1, dt * 1.5);
      hub.rotation.z -= speed * dt;
      void win;
      void night;
    };
  } else {
    // 빵집
    g.add(mesh(new THREE.BoxGeometry(1.7, 0.2, 1.5), mat(0x9d9a91), 0, 0.1, -0.05));
    g.add(mesh(new THREE.BoxGeometry(1.5, 0.95, 1.2), mat(0xf6e3bd), 0, 0.67, -0.1));
    // 목조 골조
    for (const x of [-0.74, 0.74])
      g.add(mesh(new THREE.BoxGeometry(0.08, 0.95, 0.08), mat(0x6b4a2f), x, 0.67, 0.5));
    g.add(mesh(new THREE.BoxGeometry(1.56, 0.08, 0.08), mat(0x6b4a2f), 0, 1.12, 0.5));
    const r = roofPanels(1.5, 1.2, 0.72, 0xa0482d);
    r.position.set(0, 1.14, -0.1);
    g.add(r);
    g.add(at(gable(1.5, 1.2, 0.72, 0xf6e3bd, 0), 0, 1.14, -0.1));
    g.add(mesh(new THREE.BoxGeometry(0.24, 0.6, 0.24), mat(0x8c5a48), 0.45, 1.7, -0.3));
    g.add(mesh(new THREE.BoxGeometry(0.3, 0.07, 0.3), mat(0x6e4538), 0.45, 2.02, -0.3));
    g.add(mesh(new THREE.BoxGeometry(0.36, 0.56, 0.05), mat(0x6b4a2f), -0.35, 0.48, 0.51));
    const w1 = mesh(new THREE.BoxGeometry(0.46, 0.34, 0.05), glassMat(), 0.3, 0.72, 0.51);
    g.add(w1);
    // 줄무늬 차양
    for (let i = 0; i < 8; i++) {
      const st = mesh(
        new THREE.BoxGeometry(0.2, 0.04, 0.42),
        mat(i % 2 ? 0xffffff : 0xd8434a),
        -0.7 + i * 0.2,
        1.06,
        0.7,
      );
      st.rotation.x = 0.38;
      g.add(st);
    }
    // 화분 상자
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.1, 0.12), mat(0x7b5534), 0.3, 0.52, 0.58));
    for (let i = 0; i < 4; i++)
      g.add(
        mesh(
          new THREE.SphereGeometry(0.05, 6, 4),
          mat([0xf25c7a, 0xffd34d, 0xffffff, 0xf25c7a][i]),
          0.12 + i * 0.12,
          0.6,
          0.58,
        ),
      );
    const sign = mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.04, 14),
      mat(0xf6c75a, { metalness: 0.3 }),
      0.78,
      0.95,
      0.62,
    );
    sign.rotation.z = Math.PI / 2;
    g.add(sign);
    const loaf = mesh(new THREE.CapsuleGeometry(0.06, 0.1, 3, 8), mat(0xc9853b), 0.8, 0.95, 0.62);
    loaf.rotation.z = Math.PI / 2;
    g.add(loaf);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xf0f0f0,
      transparent: true,
      opacity: 0.6,
      flatShading: true,
    });
    const puffs = Array.from({ length: 6 }, (_, i) => {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), smokeMat.clone());
      p.userData.phase = i / 6;
      g.add(dyn(p));
      return p;
    });
    animate = (t, _dt, working, night) => {
      for (const p of puffs) {
        const k = (t * 0.32 + p.userData.phase) % 1;
        p.visible = working;
        p.position.set(
          0.45 + Math.sin(k * 6 + p.userData.phase * 9) * 0.12,
          2.1 + k * 1.4,
          -0.3 - k * 0.35,
        );
        p.scale.setScalar(0.6 + k * 1.8);
        (p.material as THREE.MeshStandardMaterial).opacity = 0.55 * (1 - k);
      }
      void w1;
      void night;
    };
  }
  return { group: g, animate };
}

// ---------- 장식 ----------
export function createTree(variant: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const bark = mat(0x7a5232);
  if (variant % 4 === 0) {
    g.add(mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.0, 6), bark, 0, 0.5, 0));
    const tiers = [
      [0.95, 1.3, 1.3],
      [0.75, 1.1, 1.95],
      [0.5, 0.9, 2.55],
    ];
    tiers.forEach(([r, h, y], i) =>
      g.add(
        mesh(new THREE.ConeGeometry(r, h, 7), leafMat(i % 2 ? 0x3e7d3b : 0x346b35, 0.04), 0, y, 0),
      ),
    );
  } else if (variant % 4 === 3) {
    // 자작나무 느낌
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.13, 1.8, 6), mat(0xeeeae0), 0, 0.9, 0));
    for (let i = 0; i < 4; i++)
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.04, 0.2), mat(0x3d3a36), 0, 0.3 + i * 0.4, 0));
    g.add(mesh(new THREE.IcosahedronGeometry(0.7, 1), leafMat(0xa5c94f, 0.05), 0, 2.1, 0));
  } else {
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.2, 1.1, 6), bark, 0, 0.55, 0));
    const c = variant % 4 === 1 ? 0x5c9a3e : 0x6aa845;
    g.add(mesh(new THREE.IcosahedronGeometry(0.85, 1), leafMat(c, 0.04), 0, 1.7, 0));
    g.add(mesh(new THREE.IcosahedronGeometry(0.55, 1), leafMat(c, 0.05), 0.48, 1.4, 0.2));
    g.add(mesh(new THREE.IcosahedronGeometry(0.5, 1), leafMat(c, 0.05), -0.4, 1.5, -0.25));
    if (variant % 4 === 2) {
      for (let i = 0; i < 6; i++) {
        const a = i * 1.1;
        g.add(
          mesh(
            new THREE.SphereGeometry(0.08, 6, 5),
            mat(0xe0402f, { roughness: 0.4 }),
            Math.cos(a) * 0.78,
            1.45 + (i % 2) * 0.35,
            Math.sin(a) * 0.78,
          ),
        );
      }
    }
  }
  g.scale.setScalar(scale);
  return g;
}

export function createBush(variant: number): THREE.Group {
  const g = new THREE.Group();
  const c = variant % 2 ? 0x4f9a3c : 0x3d8233;
  for (const [x, y, z, r] of [
    [0, 0.3, 0, 0.42],
    [0.35, 0.22, 0.1, 0.3],
    [-0.32, 0.22, -0.1, 0.32],
  ]) {
    g.add(mesh(new THREE.IcosahedronGeometry(r, 1), leafMat(c, 0.06), x, y, z));
  }
  if (variant % 3 === 0) {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      g.add(
        mesh(
          new THREE.SphereGeometry(0.05, 6, 4),
          mat([0xf25c7a, 0xffffff, 0xffd34d][i % 3]),
          Math.cos(a) * 0.38,
          0.32 + (i % 2) * 0.15,
          Math.sin(a) * 0.38,
        ),
      );
    }
  }
  return g;
}

export function createRock(scale = 1, seed = 1): THREE.Mesh {
  const geo = new THREE.DodecahedronGeometry(0.5, 1);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + (rnd(seed, Math.round(v.x * 50 + v.y * 70 + v.z * 30)) - 0.5) * 0.3);
    if (v.y < 0) v.y *= 0.4;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const m = mesh(geo, mat(0x9a978d));
  m.scale.set(scale * 1.3, scale * 0.8, scale);
  return m;
}

export function createFarmhouse(): {
  group: THREE.Group;
  windows: THREE.MeshStandardMaterial;
  chimney: THREE.Vector3;
} {
  const g = new THREE.Group();
  const win = glassMat();
  g.add(mesh(new THREE.BoxGeometry(4.6, 0.3, 3.6), mat(0x9d9a91), 0, 0.15, 0));
  g.add(mesh(new THREE.BoxGeometry(4.2, 2.1, 3.2), mat(0xf7ead0), 0, 1.35, 0));
  const roof = roofPanels(4.2, 3.2, 1.6, 0x3f6fa5);
  roof.position.y = 2.4;
  g.add(roof);
  g.add(at(gable(4.2, 3.2, 1.6, 0xf7ead0, 0), 0, 2.4, 0));
  // 현관
  g.add(mesh(new THREE.BoxGeometry(0.9, 1.4, 0.08), mat(0x7b4a2c), 0, 1.0, 1.62));
  g.add(
    mesh(new THREE.SphereGeometry(0.05, 6, 4), mat(0xf6c75a, { metalness: 0.6 }), 0.3, 1.0, 1.68),
  );
  g.add(mesh(new THREE.BoxGeometry(4.6, 0.12, 1.3), mat(0x9a6b3e), 0, 0.36, 2.25));
  for (const x of [-2.1, -0.6, 0.6, 2.1])
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), mat(0xf7f2e8), x, 1.2, 2.8));
  const porchRoof = mesh(new THREE.BoxGeometry(4.8, 0.1, 1.5), mat(0x3f6fa5), 0, 2.05, 2.3);
  porchRoof.rotation.x = 0.22;
  g.add(porchRoof);
  for (const x of [-1.35, 1.35]) {
    g.add(mesh(new THREE.BoxGeometry(0.8, 0.7, 0.08), win, x, 1.45, 1.62));
    g.add(mesh(new THREE.BoxGeometry(0.95, 0.08, 0.14), mat(0xf7f2e8), x, 1.06, 1.66));
    for (let i = 0; i < 3; i++)
      g.add(
        mesh(
          new THREE.SphereGeometry(0.07, 6, 4),
          mat([0xf25c7a, 0xffd34d, 0xff8fb1][i]),
          x - 0.25 + i * 0.25,
          1.15,
          1.7,
        ),
      );
  }
  g.add(mesh(new THREE.BoxGeometry(0.5, 1.2, 0.5), mat(0x9a5a48), 1.3, 3.5, -0.6));
  // 우체통
  const mail = new THREE.Group();
  mail.add(mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), mat(0x7b5534), 0, 0.45, 0));
  mail.add(
    mesh(
      new THREE.CapsuleGeometry(0.14, 0.25, 4, 8).rotateX(Math.PI / 2),
      mat(0x3f6fa5),
      0,
      0.95,
      0,
    ),
  );
  mail.add(mesh(new THREE.BoxGeometry(0.03, 0.18, 0.1), mat(0xd8434a), 0.15, 1.05, 0));
  mail.position.set(3.0, 0, 3.6);
  g.add(mail);
  return { group: g, windows: win, chimney: new THREE.Vector3(1.3, 4.2, -0.6) };
}

export function createFence(len: number): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0xc39a6b);
  const posts = Math.max(2, Math.round(len / 0.9) + 1);
  for (let i = 0; i < posts; i++) {
    const p = mesh(
      new THREE.BoxGeometry(0.11, 0.62, 0.11),
      wood,
      -len / 2 + (i * len) / (posts - 1),
      0.31,
      0,
    );
    g.add(p);
    g.add(
      mesh(new THREE.ConeGeometry(0.08, 0.1, 4).rotateY(Math.PI / 4), wood, p.position.x, 0.67, 0),
    );
  }
  for (const y of [0.22, 0.46]) g.add(mesh(new THREE.BoxGeometry(len, 0.07, 0.05), wood, 0, y, 0));
  return g;
}

export function createLamp(): { group: THREE.Group } {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.08, 2, 6), mat(0x3d3a36), 0, 1, 0));
  g.add(mesh(new THREE.BoxGeometry(0.3, 0.05, 0.3), mat(0x3d3a36), 0, 1.86, 0));
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.3, 0.22), BULB, 0, 2.03, 0));
  g.add(mesh(new THREE.ConeGeometry(0.24, 0.2, 4).rotateY(Math.PI / 4), mat(0x3d3a36), 0, 2.28, 0));
  return { group: g };
}

export function createWell(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    mesh(
      new THREE.CylinderGeometry(0.6, 0.65, 0.6, 12, 1, true),
      mat(0x9d9a91, { side: THREE.DoubleSide }),
      0,
      0.3,
      0,
    ),
  );
  g.add(
    mesh(
      new THREE.CircleGeometry(0.58, 12).rotateX(-Math.PI / 2),
      mat(0x2f5f7a, { roughness: 0.1 }),
      0,
      0.2,
      0,
    ),
  );
  for (const x of [-0.55, 0.55])
    g.add(mesh(new THREE.BoxGeometry(0.08, 1.2, 0.08), mat(0x7b5534), x, 0.9, 0));
  const r = roofPanels(1.0, 0.8, 0.4, 0xa0482d);
  r.position.y = 1.45;
  g.add(r);
  g.add(
    mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6).rotateZ(Math.PI / 2),
      mat(0x7b5534),
      0,
      1.15,
      0,
    ),
  );
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.15, 8), mat(0x8a6a4a), 0.1, 0.85, 0));
  return g;
}

export function createHay(): THREE.Mesh {
  const m = mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.7, 14).rotateZ(Math.PI / 2),
    mat(0xe2bd5e),
  );
  m.position.y = 0.42;
  return m;
}

// ---------- 아이콘용 물건 ----------
export function createItemModel(id: ItemId): THREE.Group {
  const extra = createItemExtra(id);
  if (extra) return extra;
  const g = new THREE.Group();
  if (id === 'carrot') {
    const r = mesh(G.carrotRoot, mat(0xf07f1e, { roughness: 0.6 }));
    r.rotation.x = Math.PI;
    r.scale.setScalar(1.6);
    g.add(r);
    for (let k = 0; k < 4; k++) {
      const f = mesh(G.frond, mat(k % 2 ? 0x5fb041 : 0x3f8a2e), 0, 0.3, 0);
      f.rotation.set(0, (k / 4) * Math.PI * 2, 0.35);
      f.scale.setScalar(1.3);
      g.add(f);
    }
    g.rotation.z = -0.6;
  } else if (id === 'wheat') {
    for (let i = 0; i < 7; i++) {
      const st = mesh(G.stalk, mat(0xe0b44a), 0, -0.5, 0);
      st.rotation.z = (i - 3) * 0.09;
      st.rotation.x = ((i % 3) - 1) * 0.08;
      g.add(st);
      const hd = mesh(
        G.head,
        mat(0xf2cd66),
        Math.sin(st.rotation.z) * -0.6,
        0.12,
        Math.sin(st.rotation.x) * 0.6,
      );
      hd.scale.set(1.4, 3.6, 1.4);
      g.add(hd);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 10), mat(0xc0392b), 0, -0.25, 0));
  } else if (id === 'strawberry') {
    const b = mesh(G.berry, mat(0xe22b36, { roughness: 0.35, flatShading: false }));
    b.scale.setScalar(4.2);
    g.add(b);
    for (let k = 0; k < 5; k++) {
      const l = mesh(G.frond, mat(0x3f8a2e), 0, 0.26, 0);
      l.rotation.set(0, (k / 5) * Math.PI * 2, 1.25);
      l.scale.setScalar(0.6);
      g.add(l);
    }
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4;
      const y = -0.05 - (k % 3) * 0.08;
      const r = 0.25 + y * 0.6;
      const seedM = mesh(G.petal, mat(0xffe27a), Math.cos(a) * r, y, Math.sin(a) * r);
      seedM.scale.setScalar(0.4);
      g.add(seedM);
    }
  } else if (id === 'pumpkin') {
    const p = mesh(G.pumpkin, mat(0xf28a1d, { roughness: 0.5, flatShading: false }));
    g.add(p);
    const st = mesh(G.stem, mat(0x6b5a2a), 0, 0.27, 0);
    st.rotation.z = 0.3;
    g.add(st);
  } else if (id === 'egg') {
    const e = mesh(
      new THREE.SphereGeometry(0.3, 20, 14),
      mat(0xf6ead8, { flatShading: false, roughness: 0.45 }),
    );
    e.scale.set(0.85, 1.12, 0.85);
    g.add(e);
  } else if (id === 'flour') {
    const pts = [
      [0.0, -0.4],
      [0.34, -0.38],
      [0.4, -0.2],
      [0.38, 0.12],
      [0.24, 0.3],
      [0.12, 0.36],
      [0.16, 0.48],
      [0.0, 0.5],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    g.add(mesh(new THREE.LatheGeometry(pts, 14), mat(0xf1e6cc, { flatShading: false })));
    g.add(
      mesh(
        new THREE.TorusGeometry(0.13, 0.025, 6, 14).rotateX(Math.PI / 2),
        mat(0xc0392b),
        0,
        0.34,
        0,
      ),
    );
    g.add(
      mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.02, 14).rotateX(Math.PI / 2),
        mat(0x4f8fc0),
        0,
        0.0,
        0.4,
      ),
    );
  } else {
    const l = mesh(
      new THREE.CapsuleGeometry(0.22, 0.42, 6, 14).rotateZ(Math.PI / 2),
      mat(0xc9853b, { flatShading: false, roughness: 0.6 }),
    );
    l.scale.set(1, 0.8, 0.9);
    g.add(l);
    for (let i = 0; i < 3; i++) {
      const c = mesh(
        new THREE.BoxGeometry(0.04, 0.02, 0.22),
        mat(0xf1d9a8),
        -0.18 + i * 0.18,
        0.17,
        0,
      );
      c.rotation.y = 0.5;
      g.add(c);
    }
  }
  return g;
}

export type ToolKind = 'hand' | 'till' | 'plant' | 'water' | 'fert' | 'build' | 'remove';

export function createToolModel(id: ToolKind): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0xa8743f);
  const metal = mat(0xb8bcc2, { metalness: 0.6, roughness: 0.35 });
  if (id === 'hand') {
    // 수확 바구니
    const b = mesh(
      new THREE.CylinderGeometry(0.42, 0.32, 0.36, 14, 1, true),
      mat(0xc8964f, { side: THREE.DoubleSide }),
    );
    g.add(b);
    g.add(
      mesh(new THREE.CircleGeometry(0.32, 14).rotateX(-Math.PI / 2), mat(0xa8743f), 0, -0.17, 0),
    );
    const h = mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 20, Math.PI), mat(0xa8743f), 0, 0.15, 0);
    g.add(h);
    g.add(mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(0xe22b36), -0.12, 0.17, 0.05));
    const c = mesh(G.carrotRoot, mat(0xf07f1e), 0.14, 0.2, 0.02);
    c.rotation.z = 2.2;
    g.add(c);
    g.rotation.x = 0.35;
  } else if (id === 'till') {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 8), wood));
    const blade = mesh(new THREE.BoxGeometry(0.42, 0.24, 0.04), metal, 0.12, 0.6, 0.1);
    blade.rotation.x = 1.2;
    g.add(blade);
    g.rotation.z = -0.7;
    g.scale.setScalar(0.9);
  } else if (id === 'plant') {
    const bag = mesh(new THREE.BoxGeometry(0.5, 0.6, 0.2), mat(0xd9b77c), 0, 0, 0);
    g.add(bag);
    g.add(mesh(new THREE.BoxGeometry(0.52, 0.08, 0.22), mat(0xb58e57), 0, 0.3, 0));
    g.add(mesh(new THREE.CircleGeometry(0.15, 12), mat(0x5fb041), 0, 0.0, 0.11));
    for (let i = 0; i < 4; i++)
      g.add(
        mesh(
          new THREE.SphereGeometry(0.04, 6, 4),
          mat(0x6b4a2f),
          -0.1 + i * 0.07,
          0.42 + (i % 2) * 0.05,
          0,
        ),
      );
    g.rotation.y = -0.4;
  } else if (id === 'water') {
    const body = mesh(
      new THREE.CylinderGeometry(0.3, 0.33, 0.45, 16),
      mat(0x4f9fd0, { metalness: 0.3, roughness: 0.4 }),
    );
    g.add(body);
    const spout = mesh(
      new THREE.CylinderGeometry(0.035, 0.05, 0.6, 8),
      mat(0x4f9fd0, { metalness: 0.3 }),
      0.38,
      0.15,
      0,
    );
    spout.rotation.z = -0.9;
    g.add(spout);
    g.add(
      mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.06, 10), mat(0x3a7fa8), 0.62, 0.34, 0).rotateZ(
        -0.9,
      ),
    );
    const h = mesh(
      new THREE.TorusGeometry(0.2, 0.03, 6, 14, Math.PI),
      mat(0x3a7fa8),
      -0.05,
      0.22,
      0,
    );
    g.add(h);
    g.rotation.y = 0.5;
  } else if (id === 'fert') {
    const pts = [
      [0, -0.4],
      [0.36, -0.38],
      [0.4, -0.1],
      [0.36, 0.24],
      [0.2, 0.38],
      [0, 0.42],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    g.add(mesh(new THREE.LatheGeometry(pts, 14), mat(0x8fbf5a, { flatShading: false })));
    const leaf = mesh(new THREE.CircleGeometry(0.14, 3), mat(0x3f8a2e), 0, 0, 0.4);
    leaf.scale.set(0.8, 1.4, 1);
    g.add(leaf);
    for (let i = 0; i < 5; i++)
      g.add(
        mesh(
          new THREE.SphereGeometry(0.05, 5, 4),
          mat(0x5a3b22),
          -0.12 + i * 0.06,
          0.44 + (i % 2) * 0.04,
          0,
        ),
      );
    g.rotation.y = -0.3;
  } else if (id === 'build') {
    const h = mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.0, 8), wood);
    g.add(h);
    g.add(mesh(new THREE.BoxGeometry(0.46, 0.18, 0.18), metal, 0, 0.5, 0));
    g.rotation.z = -0.6;
  } else {
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8), wood, 0, 0.25, 0));
    const brush = mesh(new THREE.ConeGeometry(0.28, 0.45, 10), mat(0xe2bd5e), 0, -0.45, 0);
    g.add(brush);
    g.add(
      mesh(
        new THREE.TorusGeometry(0.1, 0.025, 6, 12).rotateX(Math.PI / 2),
        mat(0xc0392b),
        0,
        -0.25,
        0,
      ),
    );
    g.rotation.z = 0.6;
  }
  return g;
}

export function createCoinModel(): THREE.Group {
  const g = new THREE.Group();
  const c = mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.1, 28),
    mat(0xf5c542, { metalness: 0.55, roughness: 0.3, flatShading: false }),
  );
  c.rotation.x = Math.PI / 2;
  g.add(c);
  const rim = mesh(
    new THREE.TorusGeometry(0.4, 0.04, 8, 28),
    mat(0xe0a82e, { metalness: 0.8, roughness: 0.25 }),
  );
  g.add(rim);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.08 : 0.2;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const s = mesh(
    new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: false }),
    mat(0xffe08a, { metalness: 0.6, roughness: 0.3 }),
    0,
    0,
    0.05,
  );
  g.add(s);
  g.rotation.y = -0.35;
  return g;
}

const VILLAGER_STYLE = [
  { skin: 0xf2c9a5, hair: 0xd9d9d9, top: 0x9b6bb3, hat: null, bun: true },
  { skin: 0xe8b48f, hair: 0x3a2a1f, top: 0x3f6fa5, hat: 0x2f4f7f, bun: false },
  { skin: 0xf6d2b5, hair: 0x5a3a22, top: 0xffffff, hat: 0xffffff, bun: false },
  { skin: 0xf2c9a5, hair: 0x2a1f18, top: 0xf2a33a, hat: null, bun: false },
  { skin: 0xd9a07a, hair: 0x4a3626, top: 0x5f8f3e, hat: 0xd9b25e, bun: false },
  { skin: 0xf6d2b5, hair: 0x8a4b2a, top: 0xd8434a, hat: null, bun: true },
];

export function createVillagerBust(i: number): THREE.Group {
  const st = VILLAGER_STYLE[i % VILLAGER_STYLE.length];
  const g = new THREE.Group();
  g.add(
    mesh(
      new THREE.SphereGeometry(0.5, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      mat(st.top, { flatShading: false }),
      0,
      -0.55,
      0,
    ),
  );
  g.add(
    mesh(new THREE.SphereGeometry(0.36, 20, 16), mat(st.skin, { flatShading: false }), 0, 0.05, 0),
  );
  g.add(
    mesh(
      new THREE.SphereGeometry(0.38, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      mat(st.hair, { flatShading: false }),
      0,
      0.09,
      -0.03,
    ),
  );
  if (st.bun)
    g.add(
      mesh(
        new THREE.SphereGeometry(0.15, 12, 10),
        mat(st.hair, { flatShading: false }),
        0,
        0.45,
        -0.12,
      ),
    );
  for (const x of [-0.12, 0.12])
    g.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), mat(0x2a1f18), x, 0.07, 0.33));
  for (const x of [-0.2, 0.2])
    g.add(
      mesh(
        new THREE.SphereGeometry(0.055, 8, 6),
        mat(0xf29a9a, { flatShading: false }),
        x,
        -0.04,
        0.29,
      ),
    );
  const smile = mesh(
    new THREE.TorusGeometry(0.07, 0.015, 6, 12, Math.PI),
    mat(0x7a3a2a),
    0,
    -0.04,
    0.34,
  );
  smile.rotation.z = Math.PI;
  g.add(smile);
  if (st.hat !== null) {
    g.add(mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.06, 18), mat(st.hat), 0, 0.33, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.22, 18), mat(st.hat), 0, 0.45, 0));
  }
  return g;
}
