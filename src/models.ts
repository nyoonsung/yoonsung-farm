// 로우폴리 모델 모음: 작물 단계별 모델, 건물, 장식.

import * as THREE from 'three';
import type { BuildingId, CropId } from './data.ts';

export const TILE = 2;

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = `${color}:${JSON.stringify(opts)}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...opts });
    cache.set(key, m);
  }
  return m;
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

// 공유 지오메트리
const G = {
  leaf: new THREE.ConeGeometry(0.07, 0.45, 4),
  carrotRoot: new THREE.ConeGeometry(0.11, 0.3, 6),
  stalk: new THREE.CylinderGeometry(0.018, 0.022, 1, 4),
  head: new THREE.SphereGeometry(0.06, 5, 4),
  bush: new THREE.IcosahedronGeometry(0.28, 0),
  berry: new THREE.SphereGeometry(0.06, 6, 5),
  flower: new THREE.SphereGeometry(0.045, 5, 4),
  vineLeaf: new THREE.SphereGeometry(0.22, 6, 4),
  pumpkin: new THREE.SphereGeometry(0.42, 10, 8),
  stem: new THREE.CylinderGeometry(0.03, 0.04, 0.16, 5),
};

const SPOTS4: [number, number][] = [
  [-0.42, -0.42],
  [0.42, -0.42],
  [-0.42, 0.42],
  [0.42, 0.42],
];

/** stage: 0 새싹 · 1 자람 · 2 거의 다 · 3 수확 가능. */
export function createCrop(id: CropId, stage: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const rnd = (i: number) => {
    const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const s = [0.35, 0.65, 0.9, 1][stage];
  const green = mat(0x5aa33a);
  const darkGreen = mat(0x3f7f2c);

  if (id === 'carrot') {
    SPOTS4.forEach(([x, z], i) => {
      const p = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const pivot = new THREE.Group();
        pivot.rotation.y = (k / 4) * Math.PI * 2 + rnd(i);
        const leaf = mesh(G.leaf, k % 2 ? green : darkGreen, 0.06, 0.2, 0);
        leaf.rotation.z = -0.35;
        pivot.add(leaf);
        p.add(pivot);
      }
      if (stage >= 2) {
        const root = mesh(G.carrotRoot, mat(0xf08a24), 0, stage === 3 ? 0.08 : 0.02, 0);
        root.rotation.x = Math.PI;
        p.add(root);
      }
      p.position.set(x, 0, z);
      p.scale.setScalar(s * (0.9 + rnd(i + 5) * 0.2));
      g.add(p);
    });
  } else if (id === 'wheat') {
    const col = stage === 3 ? mat(0xe2b84a) : stage === 2 ? mat(0xb7c24c) : green;
    for (let i = 0; i < 12; i++) {
      const x = ((i % 4) - 1.5) * 0.36 + (rnd(i) - 0.5) * 0.12;
      const z = (Math.floor(i / 4) - 1) * 0.46 + (rnd(i + 20) - 0.5) * 0.12;
      const h = (0.6 + rnd(i + 40) * 0.3) * (0.4 + s);
      const st = mesh(G.stalk, col, x, h / 2, z);
      st.scale.y = h;
      st.rotation.z = (rnd(i + 60) - 0.5) * 0.2;
      g.add(st);
      if (stage >= 2) {
        const hd = mesh(G.head, stage === 3 ? mat(0xf0c75a) : mat(0xc4cf5a), x, h + 0.06, z);
        hd.scale.set(0.9, 2.2, 0.9);
        g.add(hd);
      }
    }
  } else if (id === 'strawberry') {
    SPOTS4.forEach(([x, z], i) => {
      const p = new THREE.Group();
      const b = mesh(G.bush, darkGreen, 0, 0.18, 0);
      b.scale.set(1, 0.65, 1);
      p.add(b);
      if (stage === 2) {
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + rnd(i);
          p.add(mesh(G.flower, mat(0xffffff), Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2));
        }
      }
      if (stage === 3) {
        for (let k = 0; k < 4; k++) {
          const a = k * 1.6 + rnd(i);
          const be = mesh(
            G.berry,
            mat(0xe0302f, { roughness: 0.5 }),
            Math.cos(a) * 0.24,
            0.2 + (k % 2) * 0.1,
            Math.sin(a) * 0.24,
          );
          be.scale.set(1, 1.25, 1);
          p.add(be);
        }
      }
      p.position.set(x, 0, z);
      p.scale.setScalar(s);
      g.add(p);
    });
  } else {
    // 호박
    for (let k = 0; k < 5; k++) {
      const a = k * 1.25;
      const l = mesh(
        G.vineLeaf,
        k % 2 ? green : darkGreen,
        Math.cos(a) * 0.45,
        0.1,
        Math.sin(a) * 0.45,
      );
      l.scale.set(1, 0.35, 1);
      g.add(l);
    }
    if (stage >= 1) {
      const size = [0, 0.35, 0.65, 1][stage];
      const color = stage === 3 ? 0xf08a24 : stage === 2 ? 0xe3b04a : 0x9cbf4a;
      const pk = mesh(G.pumpkin, mat(color, { roughness: 0.6 }), 0, 0.3 * size, 0);
      pk.scale.set(size, size * 0.72, size);
      g.add(pk);
      if (stage >= 2) g.add(mesh(G.stem, mat(0x6b4a2f), 0, 0.3 * size + 0.3 * size, 0));
    }
    g.scale.setScalar(0.6 + s * 0.4);
  }
  return g;
}

// ---------------- 건물 ----------------

function gable(w: number, d: number, h: number, color: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - 0.12, 0);
  shape.lineTo(w / 2 + 0.12, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d + 0.2, bevelEnabled: false });
  geo.translate(0, 0, -(d + 0.2) / 2);
  return mesh(geo, mat(color));
}

export interface BuildingModel {
  group: THREE.Group;
  /** 매 프레임 애니메이션 (working = 생산 중). */
  animate(t: number, dt: number, working: boolean, night: boolean): void;
}

const windowMat = () =>
  new THREE.MeshStandardMaterial({
    color: 0x5b7f9a,
    emissive: 0xffc46b,
    emissiveIntensity: 0,
    roughness: 0.4,
  });

export function createBuilding(type: BuildingId): BuildingModel {
  const g = new THREE.Group();
  let animate: BuildingModel['animate'];

  if (type === 'coop') {
    const body = mesh(new THREE.BoxGeometry(1.3, 0.8, 1.1), mat(0xc94b3a), 0, 0.5, 0);
    const base = mesh(new THREE.BoxGeometry(1.4, 0.12, 1.2), mat(0x7b5534), 0, 0.06, 0);
    const r = gable(1.3, 1.1, 0.55, 0xf3ead8);
    r.position.y = 0.9;
    const door = mesh(new THREE.BoxGeometry(0.34, 0.45, 0.05), mat(0x5a3b22), 0, 0.38, 0.56);
    const ramp = mesh(new THREE.BoxGeometry(0.3, 0.04, 0.5), mat(0x9a6b3e), 0, 0.12, 0.8);
    ramp.rotation.x = 0.35;
    g.add(body, base, r, door, ramp);
    const chickens: THREE.Group[] = [];
    for (let i = 0; i < 2; i++) {
      const c = new THREE.Group();
      c.add(mesh(new THREE.SphereGeometry(0.13, 7, 5), mat(0xffffff), 0, 0.13, 0));
      c.add(mesh(new THREE.SphereGeometry(0.08, 6, 5), mat(0xffffff), 0, 0.27, 0.08));
      c.add(mesh(new THREE.BoxGeometry(0.03, 0.06, 0.06), mat(0xe03a2a), 0, 0.36, 0.08));
      c.add(
        mesh(new THREE.ConeGeometry(0.025, 0.06, 4), mat(0xf2a52b), 0, 0.27, 0.17).rotateX(
          Math.PI / 2,
        ),
      );
      chickens.push(c);
      g.add(c);
    }
    animate = (t) => {
      chickens.forEach((c, i) => {
        const a = t * 0.6 + i * Math.PI;
        c.position.set(
          Math.cos(a) * 0.7,
          Math.abs(Math.sin(t * 8 + i)) * 0.04,
          0.55 + Math.sin(a) * 0.25,
        );
        c.rotation.y = -a + (i ? 0 : Math.PI);
      });
    };
  } else if (type === 'sprinkler') {
    g.add(
      mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6),
        mat(0x8a8f96, { metalness: 0.4 }),
        0,
        0.35,
        0,
      ),
    );
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.1, 8), mat(0x6f757c), 0, 0.05, 0));
    const head = new THREE.Group();
    head.position.y = 0.72;
    head.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), mat(0x3a86c8, { metalness: 0.3 })));
    for (let k = 0; k < 2; k++) {
      const arm = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), mat(0x3a86c8), 0, 0, 0);
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = k * Math.PI;
      arm.position.x = k ? -0.25 : 0.25;
      head.add(arm);
    }
    g.add(head);
    const dropGeo = new THREE.SphereGeometry(0.045, 4, 3);
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0x8fd3ff,
      transparent: true,
      opacity: 0.8,
      roughness: 0.1,
    });
    const drops = Array.from({ length: 24 }, (_, i) => {
      const d = new THREE.Mesh(dropGeo, dropMat);
      d.userData.phase = i / 24;
      d.userData.angle = (i / 24) * Math.PI * 2 * 3;
      g.add(d);
      return d;
    });
    animate = (t, dt) => {
      head.rotation.y += dt * 3;
      for (const d of drops) {
        const p = (t * 0.7 + d.userData.phase) % 1;
        const a = d.userData.angle + head.rotation.y;
        const r = p * 2.6;
        d.position.set(Math.cos(a) * r, 0.75 + p * 1.2 - p * p * 1.9, Math.sin(a) * r);
      }
    };
  } else if (type === 'windmill') {
    g.add(mesh(new THREE.BoxGeometry(1.4, 0.15, 1.4), mat(0x8a7f70), 0, 0.075, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.62, 2.2, 8), mat(0xf1ece0), 0, 1.15, 0));
    const cap = mesh(new THREE.ConeGeometry(0.55, 0.6, 8), mat(0x8c3b2e), 0, 2.55, 0);
    g.add(cap);
    g.add(mesh(new THREE.BoxGeometry(0.32, 0.5, 0.05), mat(0x6b4a2f), 0, 0.4, 0.6));
    const win = mesh(new THREE.BoxGeometry(0.2, 0.25, 0.05), windowMat(), 0, 1.5, 0.48);
    g.add(win);
    const hub = new THREE.Group();
    hub.position.set(0, 2.2, 0.55);
    hub.add(mesh(new THREE.SphereGeometry(0.09, 6, 5), mat(0x5a3b22)));
    for (let k = 0; k < 4; k++) {
      const blade = new THREE.Group();
      blade.rotation.z = (k * Math.PI) / 2;
      blade.add(mesh(new THREE.BoxGeometry(0.06, 1.3, 0.04), mat(0x7b5534), 0, 0.65, 0));
      blade.add(mesh(new THREE.BoxGeometry(0.28, 0.95, 0.02), mat(0xf6f0dc), 0.16, 0.78, 0));
      hub.add(blade);
    }
    g.add(hub);
    let speed = 0.4;
    animate = (_t, dt, working, night) => {
      speed += ((working ? 3.2 : 0.4) - speed) * Math.min(1, dt * 1.5);
      hub.rotation.z -= speed * dt;
      (win.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 1.2 : 0;
    };
  } else {
    // 빵집
    g.add(mesh(new THREE.BoxGeometry(1.6, 0.12, 1.4), mat(0x8a7f70), 0, 0.06, 0));
    g.add(mesh(new THREE.BoxGeometry(1.45, 1.0, 1.2), mat(0xf2dcb1), 0, 0.62, 0));
    const r = gable(1.45, 1.2, 0.7, 0x9a4a2f);
    r.position.y = 1.12;
    g.add(r);
    const chimney = mesh(new THREE.BoxGeometry(0.22, 0.5, 0.22), mat(0x8c5a48), 0.42, 1.6, -0.2);
    g.add(chimney);
    g.add(mesh(new THREE.BoxGeometry(0.36, 0.55, 0.05), mat(0x6b4a2f), -0.3, 0.42, 0.61));
    const w1 = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.05), windowMat(), 0.32, 0.72, 0.61);
    g.add(w1);
    const awning = mesh(new THREE.BoxGeometry(1.5, 0.06, 0.35), mat(0xd8574a), 0, 1.07, 0.72);
    awning.rotation.x = 0.35;
    g.add(awning);
    const sign = mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.04, 12),
      mat(0xf6c75a),
      0.32,
      1.32,
      0.63,
    );
    sign.rotation.x = Math.PI / 2;
    g.add(sign);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xeeeeee,
      transparent: true,
      opacity: 0.6,
      flatShading: true,
    });
    const puffs = Array.from({ length: 5 }, (_, i) => {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), smokeMat.clone());
      p.userData.phase = i / 5;
      g.add(p);
      return p;
    });
    animate = (t, _dt, working, night) => {
      for (const p of puffs) {
        const k = (t * 0.35 + p.userData.phase) % 1;
        p.visible = working;
        p.position.set(
          0.42 + Math.sin(k * 6 + p.userData.phase * 9) * 0.1,
          1.9 + k * 1.3,
          -0.2 - k * 0.3,
        );
        p.scale.setScalar(0.6 + k * 1.6);
        (p.material as THREE.MeshStandardMaterial).opacity = 0.6 * (1 - k);
      }
      (w1.material as THREE.MeshStandardMaterial).emissiveIntensity = working || night ? 1.1 : 0;
    };
  }
  return { group: g, animate };
}

// ---------------- 장식 ----------------

export function createTree(variant: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 6), mat(0x7a5232), 0, 0.55, 0));
  if (variant % 3 === 0) {
    g.add(mesh(new THREE.ConeGeometry(0.9, 1.4, 7), mat(0x3f7d3a), 0, 1.45, 0));
    g.add(mesh(new THREE.ConeGeometry(0.65, 1.1, 7), mat(0x4b8c40), 0, 2.1, 0));
  } else {
    const c = variant % 3 === 1 ? 0x5c9a3e : 0x6aa845;
    g.add(mesh(new THREE.IcosahedronGeometry(0.85, 0), mat(c), 0, 1.65, 0));
    g.add(mesh(new THREE.IcosahedronGeometry(0.55, 0), mat(c), 0.45, 1.35, 0.2));
    if (variant % 3 === 2) {
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7;
        g.add(
          mesh(
            new THREE.SphereGeometry(0.08, 5, 4),
            mat(0xe0402f),
            Math.cos(a) * 0.72,
            1.5 + (i % 2) * 0.3,
            Math.sin(a) * 0.72,
          ),
        );
      }
    }
  }
  g.scale.setScalar(scale);
  return g;
}

export function createFarmhouse(): { group: THREE.Group; windows: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const win = windowMat();
  g.add(mesh(new THREE.BoxGeometry(4.2, 2.2, 3.2), mat(0xf4e6c8), 0, 1.1, 0));
  const r = gable(4.2, 3.2, 1.6, 0x4d7aa8);
  r.position.y = 2.2;
  g.add(r);
  g.add(mesh(new THREE.BoxGeometry(0.8, 1.4, 0.08), mat(0x7b5534), 0, 0.7, 1.62));
  for (const x of [-1.3, 1.3]) {
    g.add(mesh(new THREE.BoxGeometry(0.7, 0.6, 0.08), win, x, 1.3, 1.62));
  }
  g.add(mesh(new THREE.BoxGeometry(4.6, 0.12, 1.2), mat(0x9a6b3e), 0, 0.06, 2.1));
  g.add(mesh(new THREE.BoxGeometry(0.4, 1.0, 0.4), mat(0x9a5a48), 1.3, 3.2, -0.6));
  return { group: g, windows: win };
}

export function createFenceSegment(len: number): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0xb08355);
  const posts = Math.max(2, Math.round(len / 1) + 1);
  for (let i = 0; i < posts; i++) {
    g.add(
      mesh(
        new THREE.BoxGeometry(0.12, 0.6, 0.12),
        wood,
        -len / 2 + (i * len) / (posts - 1),
        0.3,
        0,
      ),
    );
  }
  for (const y of [0.22, 0.45]) g.add(mesh(new THREE.BoxGeometry(len, 0.07, 0.05), wood, 0, y, 0));
  return g;
}

export function createLamp(): {
  group: THREE.Group;
  light: THREE.PointLight;
  bulb: THREE.MeshStandardMaterial;
} {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 2, 6), mat(0x3d3a36), 0, 1, 0));
  const bulb = new THREE.MeshStandardMaterial({
    color: 0xfff1c4,
    emissive: 0xffc76b,
    emissiveIntensity: 0,
  });
  g.add(mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), bulb, 0, 2.05, 0));
  g.add(mesh(new THREE.ConeGeometry(0.26, 0.18, 4), mat(0x3d3a36), 0, 2.3, 0).rotateY(Math.PI / 4));
  const light = new THREE.PointLight(0xffc76b, 0, 9, 1.6);
  light.position.y = 2;
  g.add(light);
  return { group: g, light, bulb };
}

/** 캔버스 텍스처 스프라이트 (이모지 말풍선). */
export function emojiSprite(text: string, bg = 'rgba(255,255,255,0.95)'): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(64, 58, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(50, 100);
    ctx.lineTo(78, 100);
    ctx.lineTo(64, 122);
    ctx.fill();
    ctx.font = '58px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 62);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.renderOrder = 10;
  s.scale.set(0.9, 0.9, 1);
  return s;
}
