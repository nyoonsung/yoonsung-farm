// 성·군사 건물, 사람(주인공·해적·병사·마을 사람), 해적선, 시장 노점 모델.

import * as THREE from 'three';
import { dyn } from './batch.ts';
import type { BuildingId } from './data.ts';
import { GLASS, mat, mesh, type BuildingModel } from './models.ts';

const STONE = 0xbdb7aa;
const STONE_D = 0x9c968a;
const WOOD = 0x8a5a32;
const WOOD_D = 0x6b4426;

function merlons(g: THREE.Group, w: number, d: number, y: number, color = STONE): void {
  const m = mat(color);
  const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  const n = Math.max(2, Math.round(w / 0.45));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.11 + (i * (w - 0.22)) / (n - 1);
    if (i % 2 === 0) {
      g.add(mesh(geo, m, x, y, -d / 2 + 0.11));
      g.add(mesh(geo, m, x, y, d / 2 - 0.11));
    }
  }
  const nz = Math.max(2, Math.round(d / 0.45));
  for (let i = 1; i < nz - 1; i++) {
    const z = -d / 2 + 0.11 + (i * (d - 0.22)) / (nz - 1);
    if (i % 2 === 0) {
      g.add(mesh(geo, m, -w / 2 + 0.11, y, z));
      g.add(mesh(geo, m, w / 2 - 0.11, y, z));
    }
  }
}

function turret(r: number, h: number, roof: number): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(r, r * 1.08, h, 10), mat(STONE), 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.12, 10), mat(STONE_D), 0, h, 0));
  g.add(mesh(new THREE.ConeGeometry(r * 1.25, r * 2.2, 10), mat(roof), 0, h + r * 1.1, 0));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.22, 0.04), GLASS, 0, h * 0.62, r));
  return g;
}

function flag(color: number, pole = 0.9): { g: THREE.Group; cloth: THREE.Mesh } {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, pole, 6), mat(0x4a3a2a), 0, pole / 2, 0));
  const geo = new THREE.PlaneGeometry(0.5, 0.3, 4, 1);
  geo.translate(0.25, 0, 0);
  const cloth = mesh(geo, mat(color, { side: THREE.DoubleSide }), 0, pole - 0.17, 0);
  cloth.castShadow = false;
  g.add(dyn(cloth));
  return { g, cloth };
}

export function createMilitaryBuilding(type: BuildingId): BuildingModel | null {
  const g = new THREE.Group();
  let animate: BuildingModel['animate'] = () => undefined;
  switch (type) {
    case 'castle': {
      g.add(mesh(new THREE.BoxGeometry(1.9, 0.2, 1.9), mat(STONE_D), 0, 0.1, 0));
      g.add(mesh(new THREE.BoxGeometry(1.35, 1.5, 1.35), mat(STONE), 0, 0.95, 0));
      merlons(g, 1.35, 1.35, 1.81);
      // 정문
      g.add(mesh(new THREE.BoxGeometry(0.42, 0.6, 0.06), mat(WOOD_D), 0, 0.5, 0.68));
      g.add(
        mesh(
          new THREE.CylinderGeometry(0.21, 0.21, 0.06, 12, 1, false, 0, Math.PI),
          mat(WOOD_D),
          0,
          0.8,
          0.68,
        )
          .rotateX(Math.PI / 2)
          .rotateY(Math.PI / 2),
      );
      for (const [x, z] of [
        [-0.72, -0.72],
        [0.72, -0.72],
        [-0.72, 0.72],
        [0.72, 0.72],
      ]) {
        const t = turret(0.28, 1.9, 0x3f6fb5);
        t.position.set(x, 0.2, z);
        g.add(t);
      }
      const keep = turret(0.38, 1.2, 0xd8434a);
      keep.position.y = 1.7;
      g.add(keep);
      for (const x of [-0.3, 0.3])
        g.add(mesh(new THREE.BoxGeometry(0.14, 0.26, 0.04), GLASS, x, 1.15, 0.68));
      const f = flag(0xffd34d, 0.8);
      f.g.position.y = 3.72;
      g.add(f.g);
      animate = (t) => {
        f.cloth.rotation.y = Math.sin(t * 3) * 0.35;
        f.cloth.scale.x = 1 + Math.sin(t * 5) * 0.06;
      };
      break;
    }
    case 'wall': {
      g.add(mesh(new THREE.BoxGeometry(1.98, 0.95, 1.98), mat(STONE), 0, 0.475, 0));
      for (const [y, c] of [
        [0.3, STONE_D],
        [0.65, STONE_D],
      ] as const)
        g.add(mesh(new THREE.BoxGeometry(2.0, 0.03, 2.0), mat(c), 0, y, 0));
      merlons(g, 1.98, 1.98, 1.06);
      break;
    }
    case 'tower': {
      const wood = mat(WOOD);
      for (const [x, z] of [
        [-0.45, -0.45],
        [0.45, -0.45],
        [-0.45, 0.45],
        [0.45, 0.45],
      ]) {
        const leg = mesh(
          new THREE.CylinderGeometry(0.07, 0.09, 2.3, 6),
          wood,
          x * 0.9,
          1.15,
          z * 0.9,
        );
        leg.rotation.z = -x * 0.08;
        leg.rotation.x = z * 0.08;
        g.add(leg);
      }
      const brace = mesh(new THREE.BoxGeometry(1.1, 0.06, 0.06), mat(WOOD_D), 0, 1.0, 0.42);
      brace.rotation.z = 0.7;
      g.add(brace, mesh(brace.geometry, mat(WOOD_D), 0, 1.0, -0.42).rotateZ(-0.7));
      g.add(mesh(new THREE.BoxGeometry(1.25, 0.12, 1.25), mat(WOOD_D), 0, 2.3, 0));
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(1.25, 0.35, 0.06), wood, 0, 2.53, s * 0.6));
        g.add(mesh(new THREE.BoxGeometry(0.06, 0.35, 1.25), wood, s * 0.6, 2.53, 0));
      }
      for (const [x, z] of [
        [-0.58, -0.58],
        [0.58, -0.58],
        [-0.58, 0.58],
        [0.58, 0.58],
      ])
        g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5), wood, x, 2.8, z));
      g.add(
        mesh(new THREE.ConeGeometry(1.0, 0.55, 4), mat(0x9b3b2e), 0, 3.45, 0).rotateY(Math.PI / 4),
      );
      const archer = createCharacter('soldier', 1).group;
      archer.scale.setScalar(0.55);
      archer.position.y = 2.36;
      g.add(dyn(archer));
      animate = (t) => {
        archer.rotation.y = Math.sin(t * 0.5) * 1.4;
      };
      break;
    }
    case 'barracks': {
      g.add(mesh(new THREE.BoxGeometry(1.8, 0.12, 1.4), mat(STONE_D), 0, 0.06, 0));
      g.add(mesh(new THREE.BoxGeometry(1.6, 0.9, 1.0), mat(0xe9dcc0), 0, 0.57, -0.15));
      for (const x of [-0.8, 0.8])
        g.add(mesh(new THREE.BoxGeometry(0.1, 0.9, 1.04), mat(WOOD_D), x, 0.57, -0.15));
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.8, 3, 1), mat(0x3f6fb5));
      roof.rotation.z = Math.PI / 2;
      roof.rotation.x = Math.PI / 2 + Math.PI / 6;
      roof.position.set(0, 1.25, -0.15);
      roof.scale.set(1, 1, 0.6);
      roof.castShadow = true;
      g.add(roof);
      g.add(mesh(new THREE.BoxGeometry(0.35, 0.55, 0.05), mat(WOOD_D), 0, 0.4, 0.36));
      for (const x of [-0.5, 0.5])
        g.add(mesh(new THREE.BoxGeometry(0.22, 0.2, 0.04), GLASS, x, 0.65, 0.36));
      // 무기 걸이 + 허수아비 과녁
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), mat(WOOD_D), -0.5, 0.45, 0.55));
      for (const x of [-0.65, -0.5, -0.35])
        g.add(
          mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4),
            mat(0x9aa3ab, { metalness: 0.5 }),
            x,
            0.45,
            0.58,
          ),
        );
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 5), mat(WOOD), 0.55, 0.3, 0.55));
      g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(0xd9b25e), 0.55, 0.65, 0.55));
      const f = flag(0x3f6fb5, 0.7);
      f.g.position.set(0.7, 1.0, -0.15);
      g.add(f.g);
      animate = (t) => {
        f.cloth.rotation.y = Math.sin(t * 3.2) * 0.35;
      };
      break;
    }
    case 'cannon': {
      g.add(mesh(new THREE.CylinderGeometry(0.9, 0.98, 0.35, 12), mat(STONE), 0, 0.17, 0));
      merlons(g, 1.5, 1.5, 0.46, STONE_D);
      const gun = new THREE.Group();
      gun.position.y = 0.55;
      const iron = mat(0x3a3d42, { metalness: 0.6, roughness: 0.4, flatShading: false });
      for (const s of [-1, 1]) {
        const w = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 12), mat(WOOD_D), s * 0.25, 0, 0);
        w.rotation.z = Math.PI / 2;
        gun.add(w);
      }
      gun.add(mesh(new THREE.BoxGeometry(0.4, 0.14, 0.6), mat(WOOD), 0, 0.08, 0));
      const barrel = mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.95, 12), iron, 0, 0.25, 0.2);
      barrel.rotation.x = Math.PI / 2 - 0.3;
      gun.add(barrel);
      gun.add(mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 12), iron, 0, 0.39, 0.63));
      g.add(dyn(gun));
      for (const [x, z] of [
        [-0.5, -0.45],
        [-0.38, -0.5],
        [-0.45, -0.33],
      ])
        g.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), iron, x, 0.43, z));
      animate = (t) => {
        gun.rotation.y = Math.sin(t * 0.3) * 0.8;
      };
      break;
    }
    default:
      return null;
  }
  return { group: g, animate };
}

// ==================== 사람 ====================
export type CharacterKind = 'hero' | 'pirate' | 'captain' | 'soldier' | 'villager';
export interface Character {
  group: THREE.Group;
  /** 걷는 속도(0~1)와 시간으로 팔다리를 흔든다. swing: 0~1 공격 동작. */
  animate(t: number, walk: number, swing?: number): void;
}

const STYLES = [
  { skin: 0xf2c9a5, hair: 0xd9d9d9, top: 0x9b6bb3, pants: 0x5a4a6a, hat: null as number | null },
  { skin: 0xe8b48f, hair: 0x3a2a1f, top: 0x3f6fa5, pants: 0x2f3f5f, hat: 0x2f4f7f },
  { skin: 0xf6d2b5, hair: 0x5a3a22, top: 0xffffff, pants: 0x4a4a4a, hat: 0xffffff },
  { skin: 0xf2c9a5, hair: 0x2a1f18, top: 0xf2a33a, pants: 0x3f5f8f, hat: null },
  { skin: 0xd9a07a, hair: 0x4a3626, top: 0x5f8f3e, pants: 0x6b4a2a, hat: 0xd9b25e },
  { skin: 0xf6d2b5, hair: 0x8a4b2a, top: 0xd8434a, pants: 0x4a3a5a, hat: null },
];

export function createCharacter(kindIn: CharacterKind, style = 4): Character {
  const captain = kindIn === 'captain';
  const kind: CharacterKind = captain ? 'pirate' : kindIn;
  const st = { ...STYLES[style % STYLES.length] };
  if (kind === 'pirate')
    Object.assign(st, {
      skin: 0xe0a882,
      hair: 0x1f1a17,
      top: captain ? 0x9b1f2a : 0xf3efe6,
      pants: 0x2a2f45,
      hat: null,
    });
  if (kind === 'soldier') Object.assign(st, { top: 0x3f6fb5, pants: 0x3a3a46, hat: null });
  const soft = { flatShading: false };
  const g = new THREE.Group();
  const legs: THREE.Group[] = [];
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.13, 0.5, 0);
    leg.add(mesh(new THREE.CapsuleGeometry(0.09, 0.32, 3, 8), mat(st.pants, soft), 0, -0.24, 0));
    leg.add(mesh(new THREE.BoxGeometry(0.16, 0.08, 0.24), mat(0x3a2a1f), 0, -0.47, 0.04));
    legs.push(leg);
    g.add(leg);
  }
  const torso = new THREE.Group();
  torso.position.y = 0.5;
  torso.add(mesh(new THREE.CapsuleGeometry(0.24, 0.3, 4, 12), mat(st.top, soft), 0, 0.3, 0));
  if (kind === 'pirate' && !captain)
    for (const y of [0.18, 0.32, 0.46])
      torso.add(
        mesh(new THREE.TorusGeometry(0.245, 0.03, 4, 16), mat(0x2a3f7a), 0, y, 0).rotateX(
          Math.PI / 2,
        ),
      );
  torso.add(
    mesh(
      new THREE.TorusGeometry(0.24, 0.04, 4, 16),
      mat(kind === 'soldier' ? 0x8a6a3a : 0x5a3a22),
      0,
      0.12,
      0,
    ).rotateX(Math.PI / 2),
  );
  g.add(torso);
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.32, 0.92, 0);
    arm.add(mesh(new THREE.CapsuleGeometry(0.07, 0.28, 3, 8), mat(st.top, soft), 0, -0.2, 0));
    arm.add(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(st.skin, soft), 0, -0.4, 0));
    arms.push(arm);
    g.add(arm);
  }
  // 손에 든 것
  const hand = arms[1];
  if (kind === 'pirate') {
    const blade = mesh(
      new THREE.BoxGeometry(0.04, 0.55, 0.1),
      mat(0xc9d2da, { metalness: 0.6, roughness: 0.3 }),
      0,
      -0.68,
      0.12,
    );
    blade.rotation.x = 0.4;
    hand.add(blade, mesh(new THREE.BoxGeometry(0.16, 0.04, 0.06), mat(0xc9a23a), 0, -0.44, 0.04));
  } else if (kind === 'soldier') {
    hand.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 5), mat(WOOD), 0, -0.3, 0.1));
    hand.add(
      mesh(new THREE.ConeGeometry(0.05, 0.16, 6), mat(0xc9d2da, { metalness: 0.6 }), 0, 0.42, 0.1),
    );
    const shield = mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14),
      mat(0xd8434a),
      0,
      -0.3,
      0.12,
    );
    shield.rotation.x = Math.PI / 2;
    arms[0].add(shield, mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0xffd34d), 0, -0.3, 0.16));
  } else if (kind === 'hero') {
    const blade = mesh(
      new THREE.BoxGeometry(0.05, 0.6, 0.09),
      mat(0xdfe6ec, { metalness: 0.6, roughness: 0.25 }),
      0,
      -0.72,
      0.12,
    );
    blade.rotation.x = 0.35;
    hand.add(blade, mesh(new THREE.BoxGeometry(0.2, 0.05, 0.07), mat(0xffd34d), 0, -0.45, 0.04));
  }
  // 머리
  const head = new THREE.Group();
  head.position.y = 1.33;
  head.add(mesh(new THREE.SphereGeometry(0.3, 20, 16), mat(st.skin, soft)));
  head.add(
    mesh(
      new THREE.SphereGeometry(0.315, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      mat(st.hair, soft),
      0,
      0.03,
      -0.03,
    ),
  );
  for (const x of [-0.1, 0.1])
    head.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), mat(0x2a1f18), x, 0.02, 0.28));
  for (const x of [-0.17, 0.17])
    head.add(mesh(new THREE.SphereGeometry(0.045, 8, 6), mat(0xf29a9a, soft), x, -0.07, 0.24));
  head.add(
    mesh(
      new THREE.TorusGeometry(0.06, 0.013, 6, 12, Math.PI),
      mat(0x7a3a2a),
      0,
      -0.08,
      0.285,
    ).rotateZ(Math.PI),
  );
  if (captain) {
    // 선장: 금테 두른 삼각 모자 + 덥수룩한 수염 + 금 띠
    const hat = new THREE.Group();
    hat.position.y = 0.26;
    hat.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 3), mat(0x1c1a1f), 0, 0, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.02, 3), mat(0xd9b04a), 0, 0.03, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.28, 12), mat(0x1c1a1f), 0, 0.15, 0));
    hat.add(mesh(new THREE.CircleGeometry(0.07, 10), mat(0xf3efe6), 0, 0.15, 0.25));
    hat.rotation.y = Math.PI / 6;
    head.add(hat);
    head.add(
      mesh(
        new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
        mat(0x1f1a17, soft),
        0,
        -0.02,
        0.08,
      ),
    );
    head.add(
      mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10),
        mat(0x111111),
        0.1,
        0.03,
        0.29,
      ).rotateX(Math.PI / 2),
    );
    torso.add(
      mesh(new THREE.BoxGeometry(0.52, 0.06, 0.05), mat(0xd9b04a), 0, 0.42, 0.22).rotateZ(0.5),
    );
  } else if (kind === 'pirate') {
    head.add(
      mesh(
        new THREE.SphereGeometry(0.322, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.38),
        mat(0xd8343a, soft),
        0,
        0.04,
        0,
      ),
    );
    head.add(
      mesh(new THREE.ConeGeometry(0.07, 0.22, 6), mat(0xd8343a), 0.05, 0.05, -0.33).rotateX(-1.2),
    );
    head.add(
      mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10),
        mat(0x111111),
        0.1,
        0.03,
        0.29,
      ).rotateX(Math.PI / 2),
    );
    head.add(
      mesh(
        new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45),
        mat(st.hair, soft),
        0,
        0.0,
        0.08,
      ),
    );
  } else if (kind === 'soldier') {
    head.add(
      mesh(
        new THREE.SphereGeometry(0.33, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mat(0xb8c2cc, { metalness: 0.55, roughness: 0.35, flatShading: false }),
        0,
        0.03,
        0,
      ),
    );
    head.add(mesh(new THREE.BoxGeometry(0.04, 0.16, 0.3), mat(0xd8434a), 0, 0.36, -0.02));
  } else if (st.hat !== null) {
    head.add(mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.05, 18), mat(st.hat), 0, 0.24, 0));
    head.add(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.2, 18), mat(st.hat), 0, 0.35, 0));
  }
  g.add(head);
  return {
    group: g,
    animate(t, walk, swing = 0) {
      const a = Math.sin(t * 10) * 0.7 * walk;
      legs[0].rotation.x = a;
      legs[1].rotation.x = -a;
      arms[0].rotation.x = -a * 0.8;
      arms[1].rotation.x = swing > 0 ? -2.4 * Math.sin(swing * Math.PI) - 0.3 : a * 0.8;
      torso.position.y = 0.5 + Math.abs(Math.sin(t * 10)) * 0.05 * walk;
      head.position.y =
        1.33 + Math.abs(Math.sin(t * 10)) * 0.05 * walk + (walk ? 0 : Math.sin(t * 2) * 0.015);
    },
  };
}

// ==================== 해적선 ====================
export function createPirateShip(): { group: THREE.Group; sail: THREE.Mesh } {
  const g = new THREE.Group();
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.4, 0);
  hullShape.lineTo(1.4, 0);
  hullShape.quadraticCurveTo(1.6, 0.9, 1.8, 1.3);
  hullShape.lineTo(-1.8, 1.3);
  hullShape.quadraticCurveTo(-1.6, 0.9, -1.4, 0);
  const hull = new THREE.ExtrudeGeometry(hullShape, { depth: 6, bevelEnabled: false });
  hull.translate(0, -0.5, -3);
  // 뱃머리를 뾰족하게
  const pos = hull.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z > 2) pos.setX(i, pos.getX(i) * Math.max(0.15, 1 - (z - 2) / 1.2));
  }
  hull.computeVertexNormals();
  g.add(mesh(hull, mat(0x4a2e1c)));
  g.add(mesh(new THREE.BoxGeometry(3.3, 0.1, 5.2), mat(0x8a6a44), 0, 0.75, -0.3));
  g.add(mesh(new THREE.BoxGeometry(3.4, 0.25, 0.25), mat(0xc9a23a), 0, 0.85, -2.9));
  g.add(mesh(new THREE.BoxGeometry(2.6, 0.9, 1.4), mat(0x5a3a22), 0, 1.2, -2.2));
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.13, 5.5, 8), mat(0x5a3a22), 0, 3.3, 0.2));
  g.add(mesh(new THREE.BoxGeometry(3.2, 0.1, 0.1), mat(0x5a3a22), 0, 4.9, 0.2));
  const sailGeo = new THREE.PlaneGeometry(3, 2.6, 6, 4);
  const sp = sailGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) sp.setZ(i, (1 - (sp.getX(i) / 1.5) ** 2) * 0.35);
  sailGeo.computeVertexNormals();
  const sail = mesh(sailGeo, mat(0x26221f, { side: THREE.DoubleSide }), 0, 3.5, 0.35);
  g.add(sail);
  // 하얀 해골 무늬 대신 단순한 원과 뼈 십자
  g.add(
    mesh(
      new THREE.CircleGeometry(0.42, 16),
      mat(0xf3efe6, { side: THREE.DoubleSide }),
      0,
      3.75,
      0.72,
    ),
  );
  for (const r of [0.7, -0.7])
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.12, 0.02), mat(0xf3efe6), 0, 3.05, 0.7).rotateZ(r));
  const f = flag(0x111111, 1);
  f.g.position.set(0, 5.9, 0.2);
  g.add(f.g);
  for (const s of [-1, 1])
    for (const z of [-1, 0.4, 1.8]) {
      const c = mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.4, 8),
        mat(0x2a2d31),
        s * 1.75,
        0.95,
        z,
      );
      c.rotation.z = Math.PI / 2;
      g.add(c);
    }
  return { group: g, sail };
}

// ==================== 시장 ====================
export function createStall(color: number, goods: number[]): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(2.2, 0.8, 0.8), mat(WOOD), 0, 0.4, 0.2));
  g.add(mesh(new THREE.BoxGeometry(2.3, 0.08, 0.9), mat(WOOD_D), 0, 0.82, 0.2));
  for (const [x, z] of [
    [-1.05, -0.3],
    [1.05, -0.3],
    [-1.05, 0.7],
    [1.05, 0.7],
  ])
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 6), mat(WOOD_D), x, 1.05, z));
  for (let i = 0; i < 6; i++) {
    const a = mesh(
      new THREE.BoxGeometry(0.4, 0.06, 1.4),
      mat(i % 2 ? 0xffffff : color),
      -1.0 + i * 0.4,
      2.1,
      0.25,
    );
    a.rotation.x = -0.25;
    g.add(a);
  }
  goods.forEach((c, i) => {
    for (let k = 0; k < 3; k++)
      g.add(
        mesh(
          new THREE.SphereGeometry(0.12, 8, 6),
          mat(c),
          -0.7 + i * 0.45 + (k - 1) * 0.1,
          0.95 + (k === 1 ? 0.08 : 0),
          0.2 + (k - 1) * 0.08,
        ),
      );
  });
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.35, 0.4), mat(0xc9a06a), 1.4, 0.18, 0.5));
  return g;
}

// ==================== 돌발 이벤트 ====================
/** 반짝이는 황금 나비. wings를 퍼덕인다. */
export function createGoldenButterfly(): { group: THREE.Group; wings: THREE.Mesh[] } {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd34d,
    emissive: 0xffb300,
    emissiveIntensity: 1.2,
    metalness: 0.4,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const wingGeo = new THREE.CircleGeometry(0.35, 12);
  wingGeo.scale(1, 1.3, 1);
  wingGeo.translate(0.32, 0.1, 0);
  wingGeo.rotateX(-Math.PI / 2);
  const wings = [new THREE.Mesh(wingGeo, gold), new THREE.Mesh(wingGeo, gold)];
  wings[1].scale.x = -1;
  g.add(...wings);
  g.add(
    mesh(new THREE.CapsuleGeometry(0.05, 0.35, 3, 6), mat(0x5a3a10), 0, 0, 0).rotateX(Math.PI / 2),
  );
  return { group: g, wings };
}

/** 무지개 반원. */
export function createRainbow(): THREE.Mesh {
  const colors = [0xff5a5a, 0xffa53d, 0xffe14d, 0x6fdc5a, 0x4fb3ff, 0x6b6bff, 0xb36bff];
  const geo = new THREE.TorusGeometry(40, 2.2, 8, 64, Math.PI);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    const k = Math.min(6, Math.max(0, Math.floor(((r - 37.8) / 4.4) * 7)));
    c.setHex(colors[6 - k]);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    }),
  );
  m.scale.z = 0.15;
  m.renderOrder = 3;
  return m;
}

// ==================== 자동 농사 로봇 ====================
export function createRobot(): {
  group: THREE.Group;
  animate(t: number, moving: number, busy: boolean): void;
} {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const shell = mat(0xf4f1e8, { flatShading: false, roughness: 0.35, metalness: 0.2 });
  const trim = mat(0xf2a33a, { flatShading: false, roughness: 0.4 });
  const dark = mat(0x2f3540, { flatShading: false });
  // 떠 있는 바퀴 받침
  g.add(mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 20), dark, 0, 0.12, 0));
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x6fe3ff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  glow.position.y = 0.03;
  g.add(glow);
  body.position.y = 0.25;
  body.add(mesh(new THREE.CapsuleGeometry(0.36, 0.35, 6, 18), shell, 0, 0.45, 0));
  body.add(mesh(new THREE.TorusGeometry(0.37, 0.05, 8, 24), trim, 0, 0.42, 0).rotateX(Math.PI / 2));
  body.add(mesh(new THREE.BoxGeometry(0.26, 0.18, 0.05), dark, 0, 0.5, 0.36));
  const light = new THREE.MeshStandardMaterial({
    color: 0x6fe3ff,
    emissive: 0x3fd0ff,
    emissiveIntensity: 1.6,
  });
  body.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), light, -0.06, 0.52, 0.39));
  body.add(
    mesh(
      new THREE.SphereGeometry(0.035, 8, 6),
      mat(0x8fe36b, { emissive: 0x5fd03f, emissiveIntensity: 1.4 }),
      0.06,
      0.52,
      0.39,
    ),
  );
  // 팔
  const arms: THREE.Group[] = [];
  for (const sd of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(sd * 0.42, 0.62, 0);
    arm.add(mesh(new THREE.CapsuleGeometry(0.07, 0.25, 4, 8), shell, 0, -0.18, 0));
    arm.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), trim, 0, -0.36, 0));
    arms.push(arm);
    body.add(arm);
  }
  // 머리: 유리 돔 + 큰 눈
  const head = new THREE.Group();
  head.position.y = 1.05;
  head.add(mesh(new THREE.SphereGeometry(0.33, 20, 14), shell, 0, 0, 0));
  head.add(mesh(new THREE.SphereGeometry(0.3, 20, 12, -0.9, 1.8, 0.7, 1.3), dark, 0, 0, 0.04));
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x9ff2ff,
    emissive: 0x5fe8ff,
    emissiveIntensity: 2,
  });
  const eyes = [-0.1, 0.1].map((x) => {
    const e = mesh(new THREE.CapsuleGeometry(0.035, 0.07, 4, 8), eyeMat, x, 0.02, 0.31);
    head.add(e);
    return e;
  });
  head.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 6), dark, 0, 0.42, 0));
  const ball = mesh(
    new THREE.SphereGeometry(0.06, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xff6b5b, emissive: 0xff3b2b, emissiveIntensity: 2 }),
    0,
    0.56,
    0,
  );
  head.add(ball);
  for (const sd of [-1, 1])
    head.add(
      mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), trim, sd * 0.33, 0, 0).rotateZ(
        Math.PI / 2,
      ),
    );
  body.add(head);
  g.add(body);
  return {
    group: g,
    animate(t, moving, busy) {
      body.position.y = 0.25 + Math.sin(t * 3) * 0.05;
      body.rotation.x = moving * 0.18;
      head.rotation.y = Math.sin(t * 0.7) * 0.35 * (1 - moving);
      arms[0].rotation.x = busy ? -1.2 + Math.sin(t * 18) * 0.5 : Math.sin(t * 6) * 0.3 * moving;
      arms[1].rotation.x = busy ? -1.2 - Math.sin(t * 18) * 0.5 : -Math.sin(t * 6) * 0.3 * moving;
      const blink = Math.sin(t * 0.9) > 0.97 ? 0.15 : 1;
      for (const e of eyes) e.scale.y = blink;
      (ball.material as THREE.MeshStandardMaterial).emissiveIntensity =
        Math.sin(t * 5) > 0 ? 2.4 : 0.4;
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(t * 4) * 0.15;
    },
  };
}
