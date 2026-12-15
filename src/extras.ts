// 확장 모델: 새 작물 9종 · 가공/동물/설비 건물 · 장식 · 새 물건 아이콘.
// models.ts와 서로 불러오므로 이 파일의 최상위에서는 models.ts 함수를 호출하지 않는다 (모두 함수 안에서만).

import * as THREE from 'three';
import { createMilitaryBuilding } from './army3d.ts';
import { dyn } from './batch.ts';
import type { BuildingId, CropId, ItemId } from './data.ts';
import { ITEMS } from './data.ts';
import {
  G,
  SPOTS4,
  at,
  createLamp,
  createTree,
  gable,
  glassMat,
  particleSet,
  leafMat,
  mat,
  mesh,
  rnd,
  roofPanels,
  type BuildingModel,
} from './models.ts';

const STAGE_SCALE = [0.38, 0.68, 0.9, 1];

// ==================== 작물 ====================
export function createCropExtra(id: CropId, stage: number, seed: number): THREE.Group | null {
  const g = new THREE.Group();
  const s = STAGE_SCALE[stage];
  const green = leafMat(0x5fb041, 0.12, true);
  const dark = leafMat(0x3f8a2e, 0.12, true);
  const leafy = (p: THREE.Object3D, n: number, r: number, y: number, size: number, m = green) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const l = mesh(
        new THREE.IcosahedronGeometry(size, 0),
        k % 2 ? m : dark,
        Math.cos(a) * r,
        y + (k % 2) * 0.05,
        Math.sin(a) * r,
      );
      l.scale.set(1, 0.55, 1);
      p.add(l);
    }
  };

  switch (id) {
    case 'potato':
      SPOTS4.forEach(([x, z], i) => {
        const p = new THREE.Group();
        leafy(p, 5, 0.14, 0.2, 0.14);
        p.add(mesh(new THREE.IcosahedronGeometry(0.14, 0), green, 0, 0.32, 0));
        if (stage === 2)
          for (let k = 0; k < 3; k++)
            p.add(
              mesh(G.petal, mat(0xd9c3f2), Math.cos(k * 2) * 0.12, 0.42, Math.sin(k * 2) * 0.12),
            );
        if (stage === 3)
          for (let k = 0; k < 3; k++) {
            const tb = mesh(
              new THREE.SphereGeometry(0.09, 7, 5),
              mat(0xb98a55),
              Math.cos(k * 2.1 + i) * 0.22,
              0.03,
              Math.sin(k * 2.1 + i) * 0.22,
            );
            tb.scale.set(1.2, 0.8, 1);
            p.add(tb);
          }
        p.position.set(x, 0, z);
        p.scale.setScalar(s);
        g.add(p);
      });
      return g;
    case 'radish':
      SPOTS4.forEach(([x, z], i) => {
        const p = new THREE.Group();
        for (let k = 0; k < 4 + stage; k++) {
          const pv = new THREE.Group();
          pv.rotation.y = (k / (4 + stage)) * Math.PI * 2 + rnd(seed, i);
          const f = mesh(G.frond, k % 2 ? green : dark);
          f.scale.set(1.8, 1, 1.6);
          f.rotation.x = 0.55;
          pv.add(f);
          p.add(pv);
        }
        if (stage >= 2) {
          p.add(
            mesh(
              new THREE.CylinderGeometry(0.11, 0.1, stage === 3 ? 0.22 : 0.1, 10),
              mat(0xf4f1e8, { flatShading: false }),
              0,
              0.04,
              0,
            ),
          );
          p.add(
            mesh(
              new THREE.CylinderGeometry(0.1, 0.11, 0.05, 10),
              mat(0x9cc44c),
              0,
              stage === 3 ? 0.16 : 0.1,
              0,
            ),
          );
        }
        p.position.set(x, 0, z);
        p.scale.setScalar(s);
        g.add(p);
      });
      return g;
    case 'tomato':
      for (const [x, z] of [
        [-0.45, 0],
        [0.45, 0],
      ]) {
        const p = new THREE.Group();
        p.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 5), mat(0xb08355), 0, 0.65, 0));
        const vine = mesh(G.stalk, leafMat(0x4f9a36, 0.08, true), 0.05, 0, 0);
        vine.scale.set(2, 1.15 * s, 2);
        p.add(vine);
        for (let k = 0; k < 6; k++) {
          const l = mesh(
            G.trefoil,
            k % 2 ? green : dark,
            Math.cos(k * 2.4) * 0.17,
            0.25 + k * 0.14 * s,
            Math.sin(k * 2.4) * 0.17,
          );
          l.scale.set(0.9, 0.45, 0.9);
          p.add(l);
        }
        if (stage >= 2)
          for (let k = 0; k < 5; k++) {
            const fr = mesh(
              new THREE.SphereGeometry(0.085, 10, 8),
              mat(stage === 3 ? 0xe2382c : 0x9ccc4c, { roughness: 0.35, flatShading: false }),
              Math.cos(k * 1.7) * 0.2,
              0.3 + (k % 3) * 0.22,
              Math.sin(k * 1.7) * 0.2,
            );
            fr.scale.set(1, 0.85, 1);
            p.add(fr);
          }
        p.position.set(x, 0, z);
        g.add(p);
      }
      return g;
    case 'corn':
      for (let i = 0; i < 6; i++) {
        const x = ((i % 3) - 1) * 0.55 + (rnd(seed, i) - 0.5) * 0.1;
        const z = (Math.floor(i / 3) - 0.5) * 0.8;
        const h = (0.5 + s * 1.5) * (0.9 + rnd(seed, i + 3) * 0.2);
        const st = mesh(G.stalk, leafMat(stage === 3 ? 0xa9b84a : 0x5fa83a, 0.07, true), x, 0, z);
        st.scale.set(2.2, h, 2.2);
        g.add(st);
        for (let k = 0; k < 3; k++) {
          const l = mesh(G.frond, k % 2 ? green : dark, x, h * (0.25 + k * 0.22), z);
          l.scale.set(1.2, 1.5, 1);
          l.rotation.set(0.9, k * 2.1 + i, 0);
          g.add(l);
        }
        if (stage >= 2) {
          const cob = mesh(
            new THREE.CapsuleGeometry(0.06, 0.18, 3, 8),
            mat(stage === 3 ? 0xf2c94c : 0xc9d48a, { flatShading: false }),
            x + 0.06,
            h * 0.55,
            z,
          );
          cob.rotation.z = -0.4;
          g.add(cob);
          const husk = mesh(
            new THREE.ConeGeometry(0.07, 0.24, 6),
            mat(0x8fbf5a),
            x + 0.05,
            h * 0.5,
            z,
          );
          husk.rotation.z = Math.PI - 0.4;
          g.add(husk);
        }
        if (stage >= 1)
          g.add(mesh(new THREE.ConeGeometry(0.05, 0.22, 4), mat(0xe0c47a), x, h + 0.08, z));
      }
      return g;
    case 'blueberry':
      for (const [x, z] of [
        [-0.45, -0.35],
        [0.45, -0.3],
        [0, 0.45],
      ]) {
        const p = new THREE.Group();
        for (let k = 0; k < 4; k++) {
          const b = mesh(
            new THREE.IcosahedronGeometry(0.24, 1),
            k % 2 ? leafMat(0x3f7a3a, 0.08, true) : leafMat(0x2f6a34, 0.08, true),
            Math.cos(k * 1.6) * 0.15,
            0.25 + (k % 2) * 0.15,
            Math.sin(k * 1.6) * 0.15,
          );
          p.add(b);
        }
        if (stage === 2)
          for (let k = 0; k < 5; k++)
            p.add(
              mesh(G.petal, mat(0xffffff), Math.cos(k * 1.3) * 0.3, 0.35, Math.sin(k * 1.3) * 0.3),
            );
        if (stage === 3)
          for (let k = 0; k < 12; k++) {
            const a = k * 2.4;
            p.add(
              mesh(
                new THREE.SphereGeometry(0.05, 6, 5),
                mat(0x3d4fb5, { roughness: 0.4 }),
                Math.cos(a) * 0.32,
                0.2 + (k % 4) * 0.08,
                Math.sin(a) * 0.32,
              ),
            );
          }
        p.position.set(x, 0, z);
        p.scale.setScalar(s);
        g.add(p);
      }
      return g;
    case 'cabbage':
      SPOTS4.forEach(([x, z], i) => {
        const p = new THREE.Group();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + rnd(seed, i);
          const l = mesh(
            new THREE.SphereGeometry(0.2, 8, 6),
            leafMat(0x6fb04a, 0.04, true),
            Math.cos(a) * 0.15,
            0.12,
            Math.sin(a) * 0.15,
          );
          l.scale.set(1, 0.45, 0.8);
          l.rotation.y = -a;
          p.add(l);
        }
        if (stage >= 1) {
          const head = mesh(
            new THREE.SphereGeometry(0.2, 12, 10),
            mat(stage === 3 ? 0xd9f0b0 : 0xb8dd8a, { flatShading: false }),
            0,
            0.22,
            0,
          );
          head.scale.set(1, 0.9 + stage * 0.15, 1);
          p.add(head);
        }
        p.position.set(x, 0, z);
        p.scale.setScalar(s * 1.2);
        g.add(p);
      });
      return g;
    case 'sunflower':
      SPOTS4.forEach(([x, z], i) => {
        const p = new THREE.Group();
        const h = 0.4 + s * 1.3;
        const st = mesh(G.stalk, leafMat(0x5a9a36, 0.06, true), 0, 0, 0);
        st.scale.set(2, h, 2);
        p.add(st);
        for (let k = 0; k < 2; k++) {
          const l = mesh(G.trefoil, green, (k ? -1 : 1) * 0.12, h * 0.45 + k * 0.15, 0);
          l.scale.set(1.2, 0.3, 0.8);
          p.add(l);
        }
        const head = new THREE.Group();
        head.position.y = h;
        head.rotation.x = 0.5;
        if (stage >= 2) {
          for (let k = 0; k < 12; k++) {
            const pe = mesh(
              new THREE.ConeGeometry(0.05, 0.16, 4),
              leafMat(0xffcc1e, 0.06, true),
              Math.cos((k / 12) * Math.PI * 2) * 0.16,
              0,
              Math.sin((k / 12) * Math.PI * 2) * 0.16,
            );
            pe.rotation.set(Math.PI / 2, 0, -(k / 12) * Math.PI * 2 + Math.PI / 2);
            pe.rotation.order = 'ZXY';
            head.add(pe);
          }
          head.add(
            mesh(
              new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12),
              leafMat(stage === 3 ? 0x5a3418 : 0x7a5a28, 0.06, true),
            ),
          );
        } else head.add(mesh(new THREE.SphereGeometry(0.07, 7, 5), green));
        p.add(head);
        p.position.set(x, 0, z);
        p.rotation.y = rnd(seed, i) * 0.6 - 0.3;
        g.add(p);
      });
      return g;
    case 'grape': {
      const wood = mat(0x8a5a32);
      for (const x of [-0.8, 0.8])
        g.add(mesh(new THREE.BoxGeometry(0.07, 1.2, 0.07), wood, x, 0.6, 0));
      g.add(mesh(new THREE.BoxGeometry(1.7, 0.05, 0.05), wood, 0, 1.15, 0));
      g.add(mesh(new THREE.BoxGeometry(1.7, 0.04, 0.04), wood, 0, 0.75, 0));
      const len = 0.4 + s * 1.2;
      for (let k = 0; k < Math.round(4 + s * 6); k++) {
        const l = mesh(
          G.trefoil,
          k % 2 ? green : dark,
          -len / 2 + (k / 9) * len * 1.2,
          1.05 + (k % 3) * 0.08,
          (rnd(seed, k) - 0.5) * 0.3,
        );
        l.scale.set(1, 0.6, 1);
        g.add(l);
      }
      if (stage >= 2)
        for (const cx of [-0.45, 0, 0.45]) {
          const cl = new THREE.Group();
          for (let k = 0; k < 9; k++) {
            const row = k < 4 ? 0 : k < 7 ? 1 : 2;
            cl.add(
              mesh(
                new THREE.SphereGeometry(0.055, 7, 5),
                mat(stage === 3 ? 0x6b2a7a : 0x9fc45a, { roughness: 0.35, flatShading: false }),
                ((k % 4) - 1.5) * 0.06 * (1 - row * 0.3),
                -row * 0.09,
                ((k * 7) % 3) * 0.03,
              ),
            );
          }
          cl.position.set(cx, 0.98, 0.05);
          g.add(cl);
        }
      return g;
    }
    case 'sugarcane':
      for (let i = 0; i < 9; i++) {
        const x = ((i % 3) - 1) * 0.5 + (rnd(seed, i) - 0.5) * 0.12;
        const z = (Math.floor(i / 3) - 1) * 0.5 + (rnd(seed, i + 9) - 0.5) * 0.12;
        const h = (0.4 + s * 1.4) * (0.9 + rnd(seed, i + 4) * 0.25);
        const col = stage === 3 ? 0xa8b85a : 0x6fae48;
        const st = mesh(G.stalk, leafMat(col, 0.06, true), x, 0, z);
        st.scale.set(2.6, h, 2.6);
        g.add(st);
        for (let k = 1; k < 4; k++)
          g.add(
            mesh(
              new THREE.TorusGeometry(0.045, 0.012, 4, 8).rotateX(Math.PI / 2),
              leafMat(0x55893a, 0.06, true),
              x,
              (h * k) / 4,
              z,
            ),
          );
        const top = mesh(G.frond, green, x, h, z);
        top.scale.set(1, 1.2, 1);
        g.add(top);
      }
      return g;
    default:
      return null;
  }
}

/** 계절이 지나 시든 작물. */
export function createWithered(seed: number): THREE.Group {
  const g = new THREE.Group();
  const brown = mat(0x8a6a3a);
  for (let i = 0; i < 6; i++) {
    const st = mesh(G.stalk, brown, (rnd(seed, i) - 0.5) * 1.3, 0, (rnd(seed, i + 5) - 0.5) * 1.3);
    st.scale.set(1.6, 0.35 + rnd(seed, i + 9) * 0.25, 1.6);
    st.rotation.set((rnd(seed, i + 2) - 0.5) * 1.6, 0, (rnd(seed, i + 3) - 0.5) * 1.6);
    g.add(st);
  }
  return g;
}

// ==================== 건물 ====================
interface ShopOpts {
  wall: number;
  roof: number;
  w?: number;
  d?: number;
  h?: number;
  chimney?: boolean;
  sign?: number;
}

function workshop(o: ShopOpts): {
  g: THREE.Group;
  win: THREE.Mesh;
  chimneyTop: THREE.Vector3 | null;
} {
  const g = new THREE.Group();
  const w = o.w ?? 1.45;
  const d = o.d ?? 1.15;
  const h = o.h ?? 0.9;
  g.add(mesh(new THREE.BoxGeometry(w + 0.2, 0.18, d + 0.25), mat(0x9d9a91), 0, 0.09, -0.05));
  g.add(mesh(new THREE.BoxGeometry(w, h, d), mat(o.wall), 0, 0.18 + h / 2, -0.1));
  const roof = roofPanels(w, d, 0.62, o.roof);
  roof.position.set(0, 0.18 + h, -0.1);
  g.add(roof);
  g.add(at(gable(w, d, 0.62, o.wall, 0), 0, 0.18 + h, -0.1));
  g.add(
    mesh(new THREE.BoxGeometry(0.34, 0.55, 0.05), mat(0x6b4a2f), -w * 0.22, 0.46, d / 2 - 0.08),
  );
  const win = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.05), glassMat(), w * 0.22, 0.65, d / 2 - 0.08);
  g.add(win);
  if (o.sign !== undefined) {
    const sg = mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14),
      mat(o.sign),
      w / 2 + 0.05,
      0.9,
      d / 2 - 0.15,
    );
    sg.rotation.z = Math.PI / 2;
    g.add(sg);
  }
  let chimneyTop: THREE.Vector3 | null = null;
  if (o.chimney) {
    g.add(
      mesh(new THREE.BoxGeometry(0.22, 0.6, 0.22), mat(0x8c5a48), w * 0.28, 0.18 + h + 0.45, -0.3),
    );
    chimneyTop = new THREE.Vector3(w * 0.28, 0.18 + h + 0.8, -0.3);
  }
  return { g, win, chimneyTop };
}

function smokePuffs(
  g: THREE.Group,
  from: THREE.Vector3,
  color = 0xf0f0f0,
): (t: number, on: boolean) => void {
  const m = new THREE.MeshStandardMaterial({
    color,
    transparent: true,
    opacity: 0.55,
    flatShading: true,
  });
  const puffs = Array.from({ length: 5 }, (_, i) => {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), m.clone());
    p.userData.phase = i / 5;
    g.add(dyn(p));
    return p;
  });
  return (t, on) => {
    for (const p of puffs) {
      const k = (t * 0.32 + p.userData.phase) % 1;
      p.visible = on;
      p.position.set(
        from.x + Math.sin(k * 6 + p.userData.phase * 9) * 0.1,
        from.y + k * 1.3,
        from.z - k * 0.3,
      );
      p.scale.setScalar(0.6 + k * 1.8);
      (p.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - k);
    }
  };
}

function animal(kind: 'cow' | 'sheep'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'cow') {
    const body = mesh(
      new THREE.CapsuleGeometry(0.22, 0.45, 4, 10).rotateX(Math.PI / 2),
      mat(0xffffff, { flatShading: false }),
      0,
      0.42,
      0,
    );
    g.add(body);
    for (const [x, y, z] of [
      [0.15, 0.5, 0.1],
      [-0.12, 0.45, -0.15],
      [0.05, 0.58, -0.05],
    ])
      g.add(
        mesh(new THREE.SphereGeometry(0.1, 7, 5), mat(0x2a2522), x, y, z).translateX(
          Math.sign(x) * 0.12,
        ),
      );
    const head = mesh(new THREE.BoxGeometry(0.2, 0.2, 0.26), mat(0xffffff), 0, 0.52, 0.42);
    g.add(head);
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1), mat(0xf2b8b0), 0, 0.46, 0.56));
    for (const x of [-0.1, 0.1])
      g.add(mesh(new THREE.ConeGeometry(0.025, 0.08, 4), mat(0xe8dcc0), x, 0.66, 0.4));
    for (const [x, z] of [
      [-0.13, 0.22],
      [0.13, 0.22],
      [-0.13, -0.22],
      [0.13, -0.22],
    ])
      g.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 6), mat(0xffffff), x, 0.15, z));
  } else {
    const wool = mesh(new THREE.IcosahedronGeometry(0.3, 1), mat(0xf6f2e8), 0, 0.42, 0);
    wool.scale.set(1, 0.85, 1.25);
    g.add(wool);
    g.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(0x2a2522), 0, 0.5, 0.38));
    for (const [x, z] of [
      [-0.12, 0.2],
      [0.12, 0.2],
      [-0.12, -0.2],
      [0.12, -0.2],
    ])
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 6), mat(0x2a2522), x, 0.13, z));
  }
  return g;
}

export function createBuildingExtra(type: BuildingId): BuildingModel | null {
  const g = new THREE.Group();
  let animate: BuildingModel['animate'] = () => undefined;

  switch (type) {
    case 'scarecrow': {
      const wood = mat(0x8a5a32);
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6), wood, 0, 0.85, 0));
      const body = new THREE.Group();
      body.position.y = 1.15;
      const arm = mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6), wood);
      arm.rotation.z = Math.PI / 2;
      body.add(arm);
      body.add(mesh(new THREE.BoxGeometry(0.42, 0.5, 0.22), mat(0x3f6fa5), 0, -0.12, 0));
      body.add(mesh(new THREE.BoxGeometry(0.44, 0.1, 0.24), mat(0xd8434a), 0, 0.12, 0));
      body.add(mesh(new THREE.SphereGeometry(0.17, 10, 8), mat(0xe8d6a8), 0, 0.38, 0));
      body.add(mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.04, 14), mat(0xe2bd5e), 0, 0.5, 0));
      body.add(mesh(new THREE.ConeGeometry(0.17, 0.22, 10), mat(0xe2bd5e), 0, 0.61, 0));
      for (const x of [-0.06, 0.06])
        body.add(mesh(new THREE.BoxGeometry(0.04, 0.04, 0.02), mat(0x2a1f18), x, 0.42, 0.16));
      for (const x of [-0.55, 0.55])
        body.add(mesh(new THREE.ConeGeometry(0.06, 0.14, 5), mat(0xe2bd5e), x, -0.05, 0));
      g.add(dyn(body));
      animate = (t) => {
        body.rotation.z = Math.sin(t * 1.3) * 0.05;
      };
      break;
    }
    case 'compost': {
      const wood = mat(0x8a5a32);
      for (let i = 0; i < 4; i++)
        for (const side of [-1, 1]) {
          g.add(mesh(new THREE.BoxGeometry(1.2, 0.1, 0.06), wood, 0, 0.12 + i * 0.14, side * 0.55));
          g.add(mesh(new THREE.BoxGeometry(0.06, 0.1, 1.1), wood, side * 0.58, 0.12 + i * 0.14, 0));
        }
      g.add(mesh(new THREE.BoxGeometry(1.1, 0.5, 1.0), mat(0x4a3220), 0, 0.3, 0));
      for (let i = 0; i < 6; i++)
        g.add(
          mesh(
            new THREE.IcosahedronGeometry(0.1, 0),
            mat([0x5fb041, 0xf07f1e, 0xb98a55][i % 3]),
            (i - 2.5) * 0.15,
            0.58,
            ((i * 3) % 5) * 0.12 - 0.24,
          ),
        );
      const puff = smokePuffs(g, new THREE.Vector3(0, 0.6, 0), 0xd8d8d0);
      animate = (t, _dt, working) => puff(t, working);
      break;
    }
    case 'greenhouse': {
      const frame = mat(0xf2f2ee);
      const glass = new THREE.MeshStandardMaterial({
        color: 0xcfeefa,
        transparent: true,
        opacity: 0.35,
        roughness: 0.05,
        metalness: 0.1,
        depthWrite: false,
      });
      g.add(mesh(new THREE.BoxGeometry(1.8, 0.12, 1.8), mat(0x9d9a91), 0, 0.06, 0));
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 1.7), glass);
      box.position.y = 0.62;
      g.add(box);
      const roofG = new THREE.Mesh(
        new THREE.CylinderGeometry(0.001, 1.2, 0.6, 4, 1).rotateY(Math.PI / 4),
        glass,
      );
      roofG.position.y = 1.42;
      roofG.scale.set(1, 1, 1);
      g.add(roofG);
      for (const x of [-0.85, 0, 0.85])
        for (const z of [-0.85, 0.85])
          g.add(mesh(new THREE.BoxGeometry(0.05, 1.0, 0.05), frame, x, 0.62, z));
      for (const z of [-0.85, 0, 0.85])
        for (const x of [-0.85, 0.85])
          g.add(mesh(new THREE.BoxGeometry(0.05, 1.0, 0.05), frame, x, 0.62, z));
      for (const y of [0.12, 1.12]) {
        g.add(mesh(new THREE.BoxGeometry(1.75, 0.05, 0.05), frame, 0, y, 0.85));
        g.add(mesh(new THREE.BoxGeometry(1.75, 0.05, 0.05), frame, 0, y, -0.85));
        g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 1.75), frame, 0.85, y, 0));
        g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 1.75), frame, -0.85, y, 0));
      }
      for (let i = 0; i < 6; i++)
        g.add(
          mesh(
            new THREE.IcosahedronGeometry(0.2, 0),
            leafMat(0x4f9a3c, 0.04),
            ((i % 3) - 1) * 0.5,
            0.35,
            (Math.floor(i / 3) - 0.5) * 0.7,
          ),
        );
      for (let i = 0; i < 3; i++)
        g.add(
          mesh(
            new THREE.SphereGeometry(0.07, 6, 5),
            mat(0xe2382c),
            ((i % 3) - 1) * 0.5 + 0.1,
            0.5,
            0.2,
          ),
        );
      break;
    }
    case 'beehive': {
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.12, 0.6), mat(0x8a5a32), 0, 0.3, 0));
      for (const x of [-0.25, 0.25])
        for (const z of [-0.2, 0.2])
          g.add(mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), mat(0x8a5a32), x, 0.15, z));
      for (let i = 0; i < 3; i++)
        g.add(
          mesh(
            new THREE.BoxGeometry(0.62 - i * 0.02, 0.24, 0.52),
            mat(i % 2 ? 0xf2c94c : 0xfaf4e2),
            0,
            0.48 + i * 0.25,
            0,
          ),
        );
      g.add(mesh(new THREE.BoxGeometry(0.72, 0.06, 0.62), mat(0xc0392b), 0, 1.22, 0));
      g.add(mesh(new THREE.BoxGeometry(0.16, 0.04, 0.02), mat(0x2a1f18), 0, 0.42, 0.27));
      const bees = Array.from({ length: 6 }, () => {
        const b = new THREE.Group();
        b.add(mesh(new THREE.SphereGeometry(0.045, 6, 5), mat(0xf2c11e)));
        b.add(
          mesh(
            new THREE.BoxGeometry(0.1, 0.01, 0.04),
            mat(0xffffff, { transparent: true, opacity: 0.7 }),
            0,
            0.04,
            0,
          ),
        );
        g.add(dyn(b));
        return b;
      });
      animate = (t) => {
        bees.forEach((b, i) => {
          const a = t * (1.5 + i * 0.2) + i;
          b.position.set(
            Math.cos(a) * (0.6 + (i % 3) * 0.25),
            0.9 + Math.sin(t * 3 + i) * 0.3,
            Math.sin(a * 1.3) * (0.6 + (i % 2) * 0.3),
          );
        });
      };
      break;
    }
    case 'barn': {
      const red = mat(0xb83a2e);
      const white = mat(0xf6efe0);
      g.add(mesh(new THREE.BoxGeometry(1.75, 0.14, 1.45), mat(0x8b6a4a), 0, 0.07, -0.2));
      g.add(mesh(new THREE.BoxGeometry(1.5, 1.0, 1.2), red, 0, 0.62, -0.25));
      // 맞배 이단 지붕
      const shape = new THREE.Shape();
      shape.moveTo(-0.85, 0);
      shape.lineTo(-0.62, 0.42);
      shape.lineTo(0, 0.72);
      shape.lineTo(0.62, 0.42);
      shape.lineTo(0.85, 0);
      shape.closePath();
      const roof = mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false }),
        mat(0x5b4636),
      );
      roof.position.set(0, 1.12, -0.95);
      g.add(roof);
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.7, 0.05), white, 0, 0.47, 0.36));
      g.add(mesh(new THREE.BoxGeometry(0.52, 0.62, 0.06), red, 0, 0.47, 0.37));
      for (const s2 of [-1, 1]) {
        const x = mesh(new THREE.BoxGeometry(0.05, 0.75, 0.03), white, 0, 0.47, 0.41);
        x.rotation.z = s2 * 0.7;
        g.add(x);
      }
      g.add(mesh(new THREE.BoxGeometry(0.3, 0.24, 0.05), glassMat(), 0, 1.25, 0.36));
      const cow = animal('cow');
      g.add(dyn(cow));
      animate = (t) => {
        const a = t * 0.25;
        cow.position.set(Math.cos(a) * 0.55, 0, 0.62 + Math.sin(a) * 0.15);
        cow.rotation.y = -a + Math.PI;
        cow.children[4].position.y = 0.52 - Math.max(0, Math.sin(t * 0.8)) * 0.18;
      };
      break;
    }
    case 'sheep': {
      const post = new THREE.BoxGeometry(0.07, 0.45, 0.07);
      const wood = mat(0xd9c19a);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.add(mesh(post, wood, Math.cos(a) * 0.88, 0.22, Math.sin(a) * 0.88));
      }
      const rail = mesh(new THREE.TorusGeometry(0.88, 0.025, 4, 24), wood, 0, 0.36, 0);
      rail.rotation.x = Math.PI / 2;
      g.add(rail);
      g.add(
        mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10), mat(0x8a5a32), -0.45, 0.08, -0.45),
      );
      const sheep = [animal('sheep'), animal('sheep')];
      sheep.forEach((s2) => {
        s2.scale.setScalar(0.85);
        g.add(dyn(s2));
      });
      animate = (t) => {
        sheep.forEach((s2, i) => {
          const a = t * 0.3 + i * Math.PI;
          s2.position.set(
            Math.cos(a) * 0.45,
            Math.abs(Math.sin(t * 4 + i)) * 0.02,
            Math.sin(a) * 0.45,
          );
          s2.rotation.y = -a;
        });
      };
      break;
    }
    case 'dairy':
    case 'juicer':
    case 'jam':
    case 'oilpress':
    case 'sugarmill':
    case 'loom': {
      const look: Record<string, ShopOpts> = {
        dairy: { wall: 0xe8f1fa, roof: 0x3f6fa5, sign: 0xffffff },
        juicer: { wall: 0xffe2b8, roof: 0xe07a2a, sign: 0xf28a1d },
        jam: { wall: 0xffd6de, roof: 0xb8434f, sign: 0xd8283a },
        oilpress: { wall: 0xf8e7a8, roof: 0x8a6a2a, sign: 0xf2c11e },
        sugarmill: { wall: 0xf6f3ee, roof: 0x6b7a8a, sign: 0xffffff, chimney: true, h: 1.1 },
        loom: { wall: 0xe6d8f2, roof: 0x6b4a8a, sign: 0x7fb6e0 },
      };
      const shop = workshop(look[type]);
      g.add(shop.g);
      let anim: ((t: number, dt: number, working: boolean) => void) | null = null;
      if (type === 'dairy') {
        for (const [x, z] of [
          [0.85, 0.35],
          [0.95, 0.05],
        ]) {
          g.add(
            mesh(
              new THREE.CylinderGeometry(0.13, 0.15, 0.34, 10),
              mat(0xc8cdd2, { metalness: 0.5, roughness: 0.35 }),
              x,
              0.17,
              z,
            ),
          );
          g.add(
            mesh(
              new THREE.CylinderGeometry(0.07, 0.1, 0.08, 10),
              mat(0xc8cdd2, { metalness: 0.5 }),
              x,
              0.38,
              z,
            ),
          );
        }
      } else if (type === 'juicer') {
        g.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.4, 12), mat(0x8a5a32), 0.85, 0.2, 0.3));
        const orange = mesh(
          new THREE.SphereGeometry(0.22, 12, 10),
          mat(0xf28a1d, { flatShading: false }),
          0,
          1.75,
          0.1,
        );
        g.add(dyn(orange));
        anim = (_t, dt, w) => {
          orange.rotation.y += (w ? 3 : 0.3) * dt;
        };
      } else if (type === 'jam') {
        g.add(mesh(new THREE.BoxGeometry(0.5, 0.05, 0.4), mat(0x8a5a32), 0.85, 0.5, 0.25));
        for (let i = 0; i < 4; i++)
          g.add(
            mesh(
              new THREE.BoxGeometry(0.035, 0.5, 0.035),
              mat(0x8a5a32),
              0.65 + (i % 2) * 0.4,
              0.25,
              0.1 + Math.floor(i / 2) * 0.3,
            ),
          );
        for (const [x, c] of [
          [0.72, 0xd8283a],
          [0.85, 0x3b3f9e],
          [0.98, 0x6b2a7a],
        ] as const) {
          g.add(
            mesh(
              new THREE.CylinderGeometry(0.05, 0.05, 0.1, 10),
              mat(c, { flatShading: false }),
              x,
              0.58,
              0.25,
            ),
          );
          g.add(
            mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10), mat(0xf6efe0), x, 0.64, 0.25),
          );
        }
      } else if (type === 'oilpress') {
        const wheel = mesh(
          new THREE.CylinderGeometry(0.35, 0.35, 0.14, 16),
          mat(0x9d9a91),
          0.88,
          0.36,
          0.25,
        );
        wheel.rotation.z = Math.PI / 2;
        g.add(dyn(wheel));
        g.add(
          mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.1, 16), mat(0x7f7c74), 0.88, 0.05, 0.25),
        );
        anim = (_t, dt, w) => {
          wheel.rotation.x += (w ? 2 : 0.2) * dt;
        };
      } else if (type === 'loom') {
        for (const [x, c] of [
          [0.78, 0xf6f2e8],
          [0.95, 0x7fb6e0],
          [0.86, 0xd8574a],
        ] as const)
          g.add(
            mesh(
              new THREE.TorusGeometry(0.09, 0.05, 6, 12),
              mat(c, { flatShading: false }),
              x,
              0.1,
              0.25 + (x - 0.8),
            ),
          );
      }
      const puff = shop.chimneyTop ? smokePuffs(g, shop.chimneyTop) : null;
      animate = (t, dt, working) => {
        anim?.(t, dt, working);
        puff?.(t, working);
      };
      break;
    }
    // ---------- 장식 ----------
    case 'path': {
      // 납작한 디딤돌 여러 개 (칸 가득, 아주 낮게)
      g.add(mesh(new THREE.BoxGeometry(1.98, 0.04, 1.98), mat(0xcfc6b0), 0, 0.02, 0));
      const stone = [mat(0xe2dccb), mat(0xd3ccb8), mat(0xc4bca6)];
      const spots = [
        [-0.5, -0.5],
        [0.45, -0.55],
        [-0.55, 0.45],
        [0.5, 0.5],
        [0, 0],
      ];
      spots.forEach(([x, z], i) => {
        const r = 0.36 + (i % 2) * 0.06;
        const st = mesh(new THREE.CylinderGeometry(r, r + 0.03, 0.06, 7), stone[i % 3], x, 0.05, z);
        st.rotation.y = i;
        st.castShadow = false;
        g.add(st);
      });
      break;
    }
    case 'flowerbed': {
      const wood = mat(0x8a5a32);
      for (const s2 of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(1.6, 0.18, 0.08), wood, 0, 0.09, s2 * 0.75));
        g.add(mesh(new THREE.BoxGeometry(0.08, 0.18, 1.6), wood, s2 * 0.78, 0.09, 0));
      }
      g.add(mesh(new THREE.BoxGeometry(1.5, 0.14, 1.45), mat(0x5a3b22), 0, 0.07, 0));
      const cols = [0xf25c7a, 0xffd34d, 0xffffff, 0xb08cff, 0xff9f43];
      for (let i = 0; i < 20; i++) {
        const x = ((i % 5) - 2) * 0.28;
        const z = (Math.floor(i / 5) - 1.5) * 0.32;
        const st = mesh(G.stalk, leafMat(0x4f9a36, 0.25), x, 0.12, z);
        st.scale.set(1, 0.3, 1);
        g.add(st);
        const f = mesh(
          new THREE.IcosahedronGeometry(0.08, 0),
          leafMat(cols[i % 5], 0.25),
          x,
          0.12,
          z,
        );
        f.geometry = f.geometry.clone().translate(0, 0.3, 0);
        g.add(f);
      }
      break;
    }
    case 'tree': {
      const t = createTree(2, 1.05);
      g.add(t);
      break;
    }
    case 'bench': {
      const wood = mat(0xb07a45);
      const iron = mat(0x3d3a36);
      for (let i = 0; i < 3; i++)
        g.add(mesh(new THREE.BoxGeometry(1.3, 0.05, 0.12), wood, 0, 0.42, -0.12 + i * 0.13));
      for (let i = 0; i < 2; i++)
        g.add(mesh(new THREE.BoxGeometry(1.3, 0.12, 0.04), wood, 0, 0.62 + i * 0.16, -0.24));
      for (const x of [-0.55, 0.55]) {
        g.add(mesh(new THREE.BoxGeometry(0.06, 0.42, 0.4), iron, x, 0.21, 0));
        g.add(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), iron, x, 0.65, -0.25));
      }
      break;
    }
    case 'lamp': {
      // 전구는 공용 재질 — 밤이 되면 장면이 한꺼번에 켠다
      g.add(createLamp().group);
      break;
    }
    case 'birdbath': {
      const stone = mat(0xc9c2b0);
      g.add(mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.12, 12), stone, 0, 0.06, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.6, 10), stone, 0, 0.42, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.5, 0.3, 0.16, 16), stone, 0, 0.78, 0));
      g.add(
        mesh(
          new THREE.CircleGeometry(0.44, 16).rotateX(-Math.PI / 2),
          mat(0x6fc3e0, { roughness: 0.05 }),
          0,
          0.865,
          0,
        ),
      );
      const bird = new THREE.Group();
      bird.add(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(0x4f8fc0), 0, 0.08, 0));
      bird.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x4f8fc0), 0, 0.15, 0.06));
      bird.add(
        mesh(
          new THREE.ConeGeometry(0.02, 0.05, 4).rotateX(Math.PI / 2),
          mat(0xf2a52b),
          0,
          0.15,
          0.12,
        ),
      );
      bird.position.set(0.42, 0.86, 0);
      g.add(dyn(bird));
      animate = (t) => {
        bird.rotation.y = Math.sin(t * 0.7) * 1.2;
        bird.children[1].position.y = 0.15 - Math.max(0, Math.sin(t * 2.3)) * 0.05;
      };
      break;
    }
    case 'picnic': {
      const wood = mat(0xb07a45);
      g.add(mesh(new THREE.BoxGeometry(1.2, 0.06, 0.7), wood, 0, 0.62, 0));
      const cloth = new THREE.CanvasTexture(
        (() => {
          const c = document.createElement('canvas');
          c.width = c.height = 64;
          const x = c.getContext('2d');
          if (x)
            for (let i = 0; i < 8; i++)
              for (let j = 0; j < 8; j++) {
                x.fillStyle = (i + j) % 2 ? '#ffffff' : '#e2574c';
                x.fillRect(i * 8, j * 8, 8, 8);
              }
          return c;
        })(),
      );
      cloth.colorSpace = THREE.SRGBColorSpace;
      cloth.magFilter = THREE.NearestFilter;
      g.add(
        mesh(
          new THREE.BoxGeometry(1.0, 0.02, 0.6),
          new THREE.MeshStandardMaterial({ map: cloth }),
          0,
          0.66,
          0,
        ),
      );
      for (const z of [-0.6, 0.6])
        g.add(mesh(new THREE.BoxGeometry(1.2, 0.05, 0.22), wood, 0, 0.38, z));
      for (const x of [-0.45, 0.45]) {
        const leg = mesh(new THREE.BoxGeometry(0.06, 0.05, 1.5), wood, x, 0.3, 0);
        g.add(leg);
        for (const s2 of [-1, 1]) {
          const l = mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), wood, x, 0.33, s2 * 0.3);
          l.rotation.x = s2 * 0.4;
          g.add(l);
        }
      }
      g.add(mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.12, 10), mat(0xc8964f), 0.25, 0.73, 0));
      g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(0xe22b36), 0.22, 0.8, 0.02));
      break;
    }
    case 'fountain': {
      const stone = mat(0xd9d2c0, { flatShading: false });
      g.add(mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.35, 20), stone, 0, 0.17, 0));
      g.add(
        mesh(
          new THREE.CircleGeometry(0.85, 20).rotateX(-Math.PI / 2),
          mat(0x5fb8dc, { roughness: 0.05, flatShading: false }),
          0,
          0.3,
          0,
        ),
      );
      g.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 10), stone, 0, 0.6, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.45, 0.2, 0.14, 16), stone, 0, 1.05, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.35, 8), stone, 0, 1.25, 0));
      const dropMat = new THREE.MeshStandardMaterial({
        color: 0xbfe8ff,
        transparent: true,
        opacity: 0.8,
        emissive: 0x335566,
      });
      const drops = particleSet(new THREE.SphereGeometry(0.035, 5, 4), dropMat, 28);
      g.add(drops);
      const tmp = new THREE.Object3D();
      animate = (t) => {
        for (let i = 0; i < 28; i++) {
          const k = (t * 0.9 + ((i * 0.37) % 1)) % 1;
          const r = 0.05 + k * 0.55;
          const ang = (i / 28) * Math.PI * 2;
          tmp.position.set(Math.cos(ang) * r, 1.42 + k * 0.4 - k * k * 1.3, Math.sin(ang) * r);
          tmp.updateMatrix();
          drops.setMatrixAt(i, tmp.matrix);
        }
        drops.instanceMatrix.needsUpdate = true;
      };
      break;
    }
    case 'arch': {
      const wood = mat(0xf2efe6);
      for (const x of [-0.75, 0.75])
        g.add(mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), wood, x, 0.75, 0));
      const arc = mesh(new THREE.TorusGeometry(0.75, 0.05, 6, 20, Math.PI), wood, 0, 1.5, 0);
      g.add(arc);
      const cols = [0xf25c7a, 0xffffff, 0xff9fb8, 0xffd34d];
      for (let i = 0; i < 26; i++) {
        const a = (i / 25) * Math.PI;
        const leaf = mesh(
          new THREE.IcosahedronGeometry(0.1, 0),
          leafMat(0x4f9a36, 0.05),
          Math.cos(a) * 0.75,
          1.5 + Math.sin(a) * 0.75,
          (i % 2) * 0.06 - 0.03,
        );
        g.add(leaf);
        if (i % 2 === 0)
          g.add(
            mesh(
              new THREE.SphereGeometry(0.07, 6, 5),
              mat(cols[i % 4]),
              Math.cos(a) * 0.78,
              1.52 + Math.sin(a) * 0.78,
              0.06,
            ),
          );
      }
      for (const x of [-0.75, 0.75])
        for (let i = 0; i < 6; i++)
          g.add(
            mesh(
              new THREE.IcosahedronGeometry(0.09, 0),
              leafMat(0x4f9a36, 0.05),
              x + (i % 2 ? 0.06 : -0.06),
              0.2 + i * 0.22,
              0.05,
            ),
          );
      break;
    }
    case 'statue': {
      const gold = mat(0xf5c542, { metalness: 0.55, roughness: 0.3, flatShading: false });
      g.add(mesh(new THREE.BoxGeometry(1.0, 0.25, 1.0), mat(0xd9d2c0), 0, 0.12, 0));
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), mat(0xe8e2d2), 0, 0.55, 0));
      const fig = new THREE.Group();
      fig.position.y = 0.85;
      fig.add(mesh(new THREE.CapsuleGeometry(0.18, 0.45, 4, 10), gold, 0, 0.45, 0));
      fig.add(mesh(new THREE.SphereGeometry(0.16, 12, 10), gold, 0, 0.95, 0));
      fig.add(mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.04, 16), gold, 0, 1.08, 0));
      fig.add(mesh(new THREE.ConeGeometry(0.16, 0.18, 12), gold, 0, 1.18, 0));
      const arm = mesh(new THREE.CapsuleGeometry(0.06, 0.4, 3, 8), gold, 0.25, 0.75, 0);
      arm.rotation.z = -2.4;
      fig.add(arm);
      fig.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6), gold, 0.45, 0.95, 0));
      g.add(dyn(fig));
      animate = (t) => {
        fig.rotation.y = Math.sin(t * 0.2) * 0.2;
      };
      break;
    }
    default:
      return createMilitaryBuilding(type);
  }
  return { group: g, animate };
}

// ==================== 물건 아이콘 ====================
function bottle(color: number, tall = 1): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    [0, -0.42],
    [0.2, -0.42],
    [0.22, -0.38],
    [0.22, 0.1 * tall],
    [0.1, 0.25 * tall],
    [0.08, 0.38 * tall],
    [0, 0.38 * tall],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(
    mesh(
      new THREE.LatheGeometry(pts, 16),
      new THREE.MeshStandardMaterial({
        color: 0xe8f4f8,
        transparent: true,
        opacity: 0.45,
        roughness: 0.05,
      }),
    ),
  );
  const liquid = mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.5, 16),
    mat(color, { flatShading: false, roughness: 0.3 }),
    0,
    -0.15,
    0,
  );
  g.add(liquid);
  g.add(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10), mat(0xd8434a), 0, 0.41 * tall, 0));
  g.add(
    mesh(
      new THREE.CylinderGeometry(0.225, 0.225, 0.16, 16, 1, true),
      mat(0xfff6e0, { side: THREE.DoubleSide }),
      0,
      -0.12,
      0,
    ),
  );
  return g;
}

function jar(color: number): THREE.Group {
  const g = new THREE.Group();
  g.add(
    mesh(
      new THREE.CylinderGeometry(0.27, 0.27, 0.55, 18),
      new THREE.MeshStandardMaterial({
        color: 0xe8f4f8,
        transparent: true,
        opacity: 0.4,
        roughness: 0.05,
      }),
    ),
  );
  g.add(
    mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 0.45, 18),
      mat(color, { flatShading: false, roughness: 0.25 }),
      0,
      -0.04,
      0,
    ),
  );
  const lid = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 18), mat(0xffffff), 0, 0.32, 0);
  g.add(lid);
  const cloth = mesh(new THREE.CylinderGeometry(0.33, 0.36, 0.06, 8), mat(0xe2574c), 0, 0.36, 0);
  g.add(cloth);
  g.add(
    mesh(
      new THREE.CylinderGeometry(0.275, 0.275, 0.16, 18, 1, true),
      mat(0xfff6e0, { side: THREE.DoubleSide }),
      0,
      -0.02,
      0,
    ),
  );
  return g;
}

function sack(color: number, band = 0xc0392b): THREE.Group {
  const g = new THREE.Group();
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
  g.add(mesh(new THREE.LatheGeometry(pts, 14), mat(color, { flatShading: false })));
  g.add(
    mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 14).rotateX(Math.PI / 2), mat(band), 0, 0.34, 0),
  );
  return g;
}

export function createItemExtra(id: ItemId): THREE.Group | null {
  const g = new THREE.Group();
  const it = ITEMS[id];
  switch (id) {
    case 'potato': {
      for (const [x, y, sc] of [
        [-0.15, 0, 1],
        [0.2, 0.05, 0.85],
      ]) {
        const p = mesh(
          new THREE.SphereGeometry(0.28, 12, 10),
          mat(0xc49a5e, { flatShading: false }),
          x,
          y,
          0,
        );
        p.scale.set(1.25 * sc, 0.9 * sc, 1 * sc);
        g.add(p);
      }
      return g;
    }
    case 'radish': {
      const r = mesh(
        new THREE.ConeGeometry(0.2, 0.7, 12),
        mat(0xf4f1e8, { flatShading: false }),
        0,
        -0.1,
        0,
      );
      r.rotation.x = Math.PI;
      g.add(r);
      g.add(
        mesh(
          new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
          mat(0x9cc44c),
          0,
          0.25,
          0,
        ),
      );
      for (let k = 0; k < 4; k++) {
        const f = mesh(G.frond, mat(0x3f8a2e), 0, 0.3, 0);
        f.rotation.set(0, (k / 4) * Math.PI * 2, 0.3);
        f.scale.set(2, 1.2, 1.5);
        g.add(f);
      }
      g.rotation.z = -0.5;
      return g;
    }
    case 'tomato': {
      const t = mesh(
        new THREE.SphereGeometry(0.36, 18, 14),
        mat(0xe2382c, { flatShading: false, roughness: 0.3 }),
      );
      t.scale.set(1, 0.85, 1);
      g.add(t);
      for (let k = 0; k < 5; k++) {
        const l = mesh(
          new THREE.ConeGeometry(0.04, 0.2, 4),
          mat(0x3f8a2e),
          Math.cos(k * 1.256) * 0.08,
          0.3,
          Math.sin(k * 1.256) * 0.08,
        );
        l.rotation.set(Math.sin(k * 1.256) * 1.3, 0, -Math.cos(k * 1.256) * 1.3);
        g.add(l);
      }
      return g;
    }
    case 'corn': {
      g.add(
        mesh(new THREE.CapsuleGeometry(0.17, 0.55, 4, 12), mat(0xf2c94c, { flatShading: false })),
      );
      for (const s2 of [-1, 1]) {
        const h = mesh(new THREE.ConeGeometry(0.16, 0.8, 6), mat(0x8fbf5a), s2 * 0.12, -0.1, 0.05);
        h.rotation.z = Math.PI + s2 * 0.25;
        g.add(h);
      }
      g.rotation.z = -0.6;
      return g;
    }
    case 'blueberry': {
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9;
        const r = k === 0 ? 0 : 0.22;
        g.add(
          mesh(
            new THREE.SphereGeometry(0.15, 12, 10),
            mat(0x3d4fb5, { flatShading: false, roughness: 0.35 }),
            Math.cos(a) * r,
            (k % 2) * 0.05 + (k === 0 ? 0.12 : 0),
            Math.sin(a) * r,
          ),
        );
      }
      return g;
    }
    case 'cabbage': {
      g.add(mesh(new THREE.SphereGeometry(0.33, 16, 12), mat(0xd9f0b0, { flatShading: false })));
      for (let k = 0; k < 5; k++) {
        const l = mesh(
          new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI),
          mat(0x7fbf55, { flatShading: false, side: THREE.DoubleSide }),
          0,
          -0.05,
          0,
        );
        l.rotation.set(0.3, (k / 5) * Math.PI * 2, 0);
        l.scale.set(1.1, 1, 0.5);
        g.add(l);
      }
      return g;
    }
    case 'sunflower': {
      for (let k = 0; k < 14; k++) {
        const pe = mesh(
          new THREE.ConeGeometry(0.08, 0.3, 4),
          mat(0xffcc1e),
          Math.cos((k / 14) * Math.PI * 2) * 0.32,
          Math.sin((k / 14) * Math.PI * 2) * 0.32,
          0,
        );
        pe.rotation.z = (k / 14) * Math.PI * 2 - Math.PI / 2;
        g.add(pe);
      }
      g.add(
        mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 18).rotateX(Math.PI / 2), mat(0x5a3418)),
      );
      return g;
    }
    case 'grape': {
      for (let k = 0; k < 13; k++) {
        const row = k < 5 ? 0 : k < 9 ? 1 : k < 12 ? 2 : 3;
        const n = [5, 4, 3, 1][row];
        const i = k - [0, 5, 9, 12][row];
        g.add(
          mesh(
            new THREE.SphereGeometry(0.1, 10, 8),
            mat(0x6b2a7a, { flatShading: false, roughness: 0.3 }),
            (i - (n - 1) / 2) * 0.17,
            0.25 - row * 0.16,
            (row % 2) * 0.05,
          ),
        );
      }
      g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 5), mat(0x6b4a2f), 0, 0.42, 0));
      const leaf = mesh(
        new THREE.CircleGeometry(0.16, 5),
        mat(0x4f9a36, { side: THREE.DoubleSide }),
        0.15,
        0.42,
        0,
      );
      g.add(leaf);
      return g;
    }
    case 'sugarcane': {
      for (let k = 0; k < 3; k++) {
        const st = mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 1.0, 8),
          mat(0x9cbf55),
          (k - 1) * 0.14,
          0,
          0,
        );
        st.rotation.z = (k - 1) * 0.15;
        g.add(st);
        for (let r = -1; r <= 1; r++)
          g.add(
            mesh(
              new THREE.TorusGeometry(0.06, 0.015, 4, 10).rotateX(Math.PI / 2),
              mat(0x6f8f3a),
              (k - 1) * 0.14 + Math.sin((k - 1) * 0.15) * r * -0.3,
              r * 0.3,
              0,
            ),
          );
      }
      g.rotation.z = -0.5;
      return g;
    }
    case 'milk':
      return bottle(0xffffff, 1.05);
    case 'juice_carrot':
    case 'juice_tomato':
    case 'juice_grape':
    case 'oil':
      return bottle(it.color ?? 0xffffff, id === 'oil' ? 1.2 : 1);
    case 'honey':
    case 'jam_strawberry':
    case 'jam_blueberry':
    case 'jam_grape':
      return jar(it.color ?? 0xffffff);
    case 'cornmeal':
      return sack(0xf2d27a, 0xe0a82e);
    case 'sugar': {
      g.add(sack(0xffffff, 0x5aaee8));
      for (const [x, z] of [
        [0.38, 0.25],
        [0.25, 0.4],
      ])
        g.add(mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mat(0xffffff), x, -0.32, z));
      return g;
    }
    case 'fertilizer':
      return sack(0x8fbf5a, 0x5a3b22);
    case 'wool': {
      for (let k = 0; k < 6; k++)
        g.add(
          mesh(
            new THREE.IcosahedronGeometry(0.22, 1),
            mat(0xf6f2e8, { flatShading: false }),
            Math.cos(k) * 0.18,
            Math.sin(k * 2) * 0.1,
            Math.sin(k) * 0.18,
          ),
        );
      return g;
    }
    case 'pie': {
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.45, 0.38, 0.2, 20),
          mat(0xd9964a, { flatShading: false }),
        ),
      );
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.4, 0.4, 0.03, 20),
          mat(0xe8873a, { flatShading: false }),
          0,
          0.1,
          0,
        ),
      );
      g.add(
        mesh(
          new THREE.TorusGeometry(0.42, 0.06, 6, 20).rotateX(Math.PI / 2),
          mat(0xe8b46a, { flatShading: false }),
          0,
          0.1,
          0,
        ),
      );
      for (let k = 0; k < 4; k++) {
        const lat = mesh(
          new THREE.BoxGeometry(0.75, 0.025, 0.06),
          mat(0xf0c47a),
          0,
          0.13,
          (k - 1.5) * 0.18,
        );
        g.add(lat);
      }
      g.rotation.x = 0.5;
      return g;
    }
    case 'cornbread': {
      const c = mesh(new THREE.BoxGeometry(0.7, 0.3, 0.5), mat(0xf2c94c, { flatShading: false }));
      g.add(c);
      g.add(mesh(new THREE.BoxGeometry(0.72, 0.04, 0.52), mat(0xd99a3a), 0, 0.16, 0));
      g.rotation.set(0.4, -0.4, 0);
      return g;
    }
    case 'cake': {
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.42, 0.42, 0.42, 24),
          mat(0xfff2e0, { flatShading: false }),
        ),
      );
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.43, 0.43, 0.07, 24),
          mat(0xf29ab8, { flatShading: false }),
          0,
          0.0,
          0,
        ),
      );
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.44, 0.44, 0.06, 24),
          mat(0xffffff, { flatShading: false }),
          0,
          0.22,
          0,
        ),
      );
      for (let k = 0; k < 6; k++)
        g.add(
          mesh(
            new THREE.SphereGeometry(0.06, 8, 6),
            mat(0xe22b36),
            Math.cos(k) * 0.28,
            0.28,
            Math.sin(k) * 0.28,
          ),
        );
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), mat(0x5aaee8), 0, 0.38, 0));
      g.add(
        mesh(
          new THREE.SphereGeometry(0.035, 6, 5),
          mat(0xffd34d, { emissive: 0xffaa00 }),
          0,
          0.5,
          0,
        ),
      );
      return g;
    }
    case 'cheese': {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(0.8, -0.25);
      shape.lineTo(0.8, 0.25);
      shape.closePath();
      const w = mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false }),
        mat(0xf6cf4a),
        -0.4,
        0,
        -0.2,
      );
      w.rotation.x = -Math.PI / 2;
      w.rotation.z = 0;
      g.add(w);
      for (const [x, z] of [
        [0.1, 0.05],
        [0.3, -0.1],
      ])
        g.add(mesh(new THREE.SphereGeometry(0.05, 6, 5), mat(0xd9a92a), x, 0.2, z));
      g.rotation.set(0.5, 0.4, 0);
      return g;
    }
    case 'butter': {
      g.add(mesh(new THREE.BoxGeometry(0.75, 0.3, 0.4), mat(0xfbe39a, { flatShading: false })));
      g.add(mesh(new THREE.BoxGeometry(0.85, 0.05, 0.5), mat(0xffffff), 0, -0.17, 0));
      g.rotation.set(0.45, -0.5, 0);
      return g;
    }
    case 'icecream': {
      const cone = mesh(new THREE.ConeGeometry(0.22, 0.6, 14), mat(0xd9a05a), 0, -0.2, 0);
      cone.rotation.x = Math.PI;
      g.add(cone);
      g.add(
        mesh(
          new THREE.SphereGeometry(0.24, 14, 10),
          mat(0xf7b6c8, { flatShading: false }),
          0,
          0.17,
          0,
        ),
      );
      g.add(
        mesh(
          new THREE.SphereGeometry(0.2, 14, 10),
          mat(0xfff4e0, { flatShading: false }),
          0,
          0.42,
          0,
        ),
      );
      g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(0xe22b36), 0, 0.62, 0));
      return g;
    }
    case 'cloth': {
      const roll = mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.8, 18),
        mat(0x7fb6e0, { flatShading: false }),
      );
      roll.rotation.z = Math.PI / 2;
      g.add(roll);
      for (const x of [-0.2, 0.2])
        g.add(
          mesh(
            new THREE.CylinderGeometry(0.225, 0.225, 0.05, 18).rotateZ(Math.PI / 2),
            mat(0xffffff),
            x,
            0,
            0,
          ),
        );
      const flap = mesh(new THREE.BoxGeometry(0.78, 0.02, 0.4), mat(0x7fb6e0), 0, -0.2, 0.2);
      flap.rotation.x = 0.4;
      g.add(flap);
      g.rotation.y = 0.4;
      return g;
    }
    case 'sweater': {
      const red = mat(0xd8574a, { flatShading: false });
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.6, 0.14), red));
      for (const s2 of [-1, 1]) {
        const sl = mesh(new THREE.BoxGeometry(0.2, 0.55, 0.13), red, s2 * 0.4, 0.0, 0);
        sl.rotation.z = s2 * 0.5;
        g.add(sl);
      }
      g.add(mesh(new THREE.BoxGeometry(0.62, 0.08, 0.15), mat(0xffffff), 0, 0.05, 0.01));
      g.add(mesh(new THREE.TorusGeometry(0.1, 0.04, 6, 12), mat(0xb8433a), 0, 0.3, 0.02));
      return g;
    }
    case 'golden': {
      const gold = mat(0xffcf3d, {
        metalness: 0.6,
        roughness: 0.25,
        emissive: 0x6a4a00,
        flatShading: false,
      });
      const r = mesh(G.carrotRoot, gold);
      r.rotation.x = Math.PI;
      r.scale.setScalar(1.7);
      g.add(r);
      for (let k = 0; k < 4; k++) {
        const f = mesh(G.frond, gold, 0, 0.3, 0);
        f.rotation.set(0, (k / 4) * Math.PI * 2, 0.35);
        f.scale.setScalar(1.3);
        g.add(f);
      }
      for (let k = 0; k < 4; k++)
        g.add(
          mesh(
            new THREE.OctahedronGeometry(0.06, 0),
            mat(0xffffff, { emissive: 0xfff2a0 }),
            Math.cos(k * 1.6) * 0.4,
            0.1 + k * 0.1,
            Math.sin(k * 1.6) * 0.3,
          ),
        );
      g.rotation.z = -0.6;
      return g;
    }
    default:
      return null;
  }
}

/** 까마귀 모델. */
export function createCrow(): { group: THREE.Group; wings: THREE.Mesh[] } {
  const g = new THREE.Group();
  const black = mat(0x24232a);
  const body = mesh(new THREE.SphereGeometry(0.16, 10, 8), black, 0, 0.2, 0);
  body.scale.set(0.9, 0.85, 1.3);
  g.add(body);
  g.add(mesh(new THREE.SphereGeometry(0.1, 10, 8), black, 0, 0.32, 0.17));
  const beak = mesh(new THREE.ConeGeometry(0.035, 0.12, 5), mat(0x4a4038), 0, 0.31, 0.3);
  beak.rotation.x = Math.PI / 2;
  g.add(beak);
  for (const x of [-0.05, 0.05])
    g.add(mesh(new THREE.SphereGeometry(0.018, 6, 4), mat(0xffffff), x, 0.35, 0.25));
  const tail = mesh(new THREE.BoxGeometry(0.14, 0.03, 0.2), black, 0, 0.22, -0.24);
  tail.rotation.x = -0.3;
  g.add(tail);
  const wingGeo = new THREE.BoxGeometry(0.3, 0.03, 0.2);
  wingGeo.translate(0.15, 0, 0);
  const wings = [1, -1].map((s2) => {
    const w = mesh(wingGeo, black, s2 * 0.1, 0.26, 0);
    w.scale.x = s2;
    g.add(w);
    return w;
  });
  return { group: g, wings };
}

/** 벌레 (애벌레). */
export function createBug(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++)
    g.add(
      mesh(
        new THREE.SphereGeometry(0.07 - i * 0.006, 8, 6),
        mat(i === 0 ? 0x8fd14f : 0x6fbf3f, { flatShading: false }),
        0,
        0.07,
        -i * 0.09,
      ),
    );
  for (const x of [-0.03, 0.03])
    g.add(mesh(new THREE.SphereGeometry(0.015, 6, 4), mat(0x1b1b1b), x, 0.11, 0.05));
  return g;
}
