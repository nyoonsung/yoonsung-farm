// Three.js 장면: 섬 · 농장 타일 · 작물 · 건물 · 장식 · 낮밤 · 카메라 · 후처리.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BUILDINGS, DAY_LENGTH, GRID, PLOT, TILE, type BuildingId, type ItemId } from './data.ts';
import { createSky, createTerrain, createWater, heightAt, POND, SEA_LEVEL, wind } from './env.ts';
import { canBuyPlot, isNight, type GameState } from './game.ts';
import { bubbleTexture, sparkleTexture, type IconSet } from './icons.ts';
import { Fx, Life } from './life.ts';
import {
  createBuilding,
  createBush,
  createCrop,
  createFarmhouse,
  createFence,
  createHay,
  createLamp,
  createRock,
  createSoilBed,
  createTree,
  createWell,
  mat,
  mesh,
  type BuildingModel,
} from './models.ts';
import { Post } from './post.ts';

interface TileView {
  root: THREE.Group;
  base: THREE.Object3D | null;
  baseSig: string;
  crop: THREE.Group | null;
  cropSig: string;
  building: BuildingModel | null;
  buildingUid: number | null;
  bubble: THREE.Sprite | null;
  bubbleSig: string;
  sparkle: THREE.Sprite | null;
  grassSig: string;
}

const HALF = (GRID * TILE) / 2;
const BLADES = 14;

export function tileCenter(x: number, z: number): THREE.Vector3 {
  return new THREE.Vector3((x - GRID / 2 + 0.5) * TILE, 0, (z - GRID / 2 + 0.5) * TILE);
}

const grassTop = (() => {
  const g = new THREE.BoxGeometry(TILE, 0.3, TILE);
  g.translate(0, -0.15, 0);
  return g;
})();

const ITEM_COLOR: Record<ItemId, number> = {
  carrot: 0xf07f1e,
  wheat: 0xf2cd66,
  strawberry: 0xe22b36,
  pumpkin: 0xf28a1d,
  egg: 0xf6ead8,
  flour: 0xf1e6cc,
  bread: 0xc9853b,
};

export class FarmScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly fx: Fx;
  readonly post: Post;
  private life: Life;
  private icons: IconSet;
  private tiles: TileView[] = [];
  private grass: THREE.InstancedMesh;
  private saleSigns = new THREE.Group();
  private fences = new THREE.Group();
  private ownSig = '';
  private hover = new THREE.Group();
  private hoverRing: THREE.Mesh;
  private hoverFill: THREE.Mesh;
  private ghosts = new Map<BuildingId, THREE.Group>();
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private water: ReturnType<typeof createWater>;
  private sky: ReturnType<typeof createSky>;
  private lamps: ReturnType<typeof createLamp>[] = [];
  private houseWindows: THREE.MeshStandardMaterial;
  private clouds: THREE.Group[] = [];
  private elapsed = 0;
  private lastDt = 0;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private sparkleMat = new THREE.SpriteMaterial({
    map: sparkleTexture(),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  private bubbleTex = new Map<string, THREE.SpriteMaterial>();
  private dayFactor = 1;
  readonly keys = new Set<string>();

  constructor(container: HTMLElement, icons: IconSet) {
    this.icons = icons;
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / container.clientHeight,
      0.5,
      700,
    );
    this.camera.position.set(0, 18.5, 20);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 64;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = 1.18;
    this.controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    } as unknown as typeof this.controls.mouseButtons;
    this.controls.touches = {
      ONE: null,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    } as unknown as typeof this.controls.touches;
    this.controls.screenSpacePanning = false;

    this.post = new Post(this.renderer, this.scene, this.camera);
    // 금속(코인·스프링클러) 반사용 환경광
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.15;
    window.addEventListener('resize', () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.post.resize(w, h);
    });

    // 빛
    this.hemi = new THREE.HemisphereLight(0xdff2ff, 0x7a6a40, 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -30;
    sc.right = sc.top = 30;
    sc.near = 1;
    sc.far = 140;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog(0xcfeefc, 90, 260);

    // 환경
    this.sky = createSky();
    this.scene.add(this.sky.mesh);
    this.scene.add(createTerrain());
    this.water = createWater();
    this.scene.add(this.water.mesh);

    // 타일 + 풀 (타일마다 BLADES개)
    const bladeGeo = new THREE.ConeGeometry(0.07, 0.5, 3, 1);
    bladeGeo.translate(0, 0.25, 0);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    bladeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = wind.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 gp = modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0);
          float ph = uTime*1.9 + gp.x*0.4 + gp.z*0.3;
          transformed.x += sin(ph) * transformed.y * 0.35;
          transformed.z += cos(ph*0.7) * transformed.y * 0.2;`,
        );
    };
    this.grass = new THREE.InstancedMesh(bladeGeo, bladeMat, GRID * GRID * BLADES);
    this.grass.receiveShadow = true;
    this.grass.frustumCulled = false;
    const col = new THREE.Color();
    for (let i = 0; i < GRID * GRID * BLADES; i++) {
      col.setHSL(0.26 + Math.random() * 0.06, 0.62, 0.24 + Math.random() * 0.14);
      this.grass.setColorAt(i, col);
    }
    this.scene.add(this.grass);

    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const root = new THREE.Group();
        root.position.copy(tileCenter(x, z));
        this.scene.add(root);
        this.tiles.push({
          root,
          base: null,
          baseSig: '',
          crop: null,
          cropSig: '',
          building: null,
          buildingUid: null,
          bubble: null,
          bubbleSig: '',
          sparkle: null,
          grassSig: '',
        });
      }
    }
    this.scene.add(this.saleSigns, this.fences);

    // 커서
    const ringShape = new THREE.Shape();
    const r = 0.22;
    const s = TILE / 2 - 0.02;
    const rr = (sh: THREE.Shape | THREE.Path, w: number) => {
      sh.moveTo(-w + r, -w);
      sh.lineTo(w - r, -w);
      sh.quadraticCurveTo(w, -w, w, -w + r);
      sh.lineTo(w, w - r);
      sh.quadraticCurveTo(w, w, w - r, w);
      sh.lineTo(-w + r, w);
      sh.quadraticCurveTo(-w, w, -w, w - r);
      sh.lineTo(-w, -w + r);
      sh.quadraticCurveTo(-w, -w, -w + r, -w);
    };
    rr(ringShape, s);
    const hole = new THREE.Path();
    rr(hole, s - 0.12);
    ringShape.holes.push(hole);
    this.hoverRing = new THREE.Mesh(
      new THREE.ShapeGeometry(ringShape, 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
    );
    const fillShape = new THREE.Shape();
    rr(fillShape, s);
    this.hoverFill = new THREE.Mesh(
      new THREE.ShapeGeometry(fillShape, 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
    );
    this.hoverRing.renderOrder = 6;
    this.hoverFill.renderOrder = 5;
    this.scene.add(this.hover);

    const house = this.addDecor();
    this.houseWindows = house.windows;
    this.life = new Life(this.scene, house.chimney);
    this.fx = new Fx(this.scene);

    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private placeOnGround(o: THREE.Object3D, x: number, z: number, rot = 0): THREE.Object3D {
    o.position.set(x, heightAt(x, z), z);
    o.rotation.y = rot;
    this.scene.add(o);
    return o;
  }

  private addDecor(): { windows: THREE.MeshStandardMaterial; chimney: THREE.Vector3 } {
    const house = createFarmhouse();
    const hx = -3;
    const hz = -HALF - 6.5;
    this.placeOnGround(house.group, hx, hz);
    const chimney = house.chimney.clone().add(house.group.position);

    // 집 앞 돌길
    for (let i = 0; i < 6; i++) {
      const z = hz + 3.8 + i * 0.75;
      const st = mesh(
        new THREE.CylinderGeometry(0.32, 0.34, 0.08, 7),
        mat(0xc9c2b0),
        hx + (i % 2 ? 0.25 : -0.25),
        heightAt(hx, z) + 0.03,
        z,
      );
      this.scene.add(st);
    }
    this.placeOnGround(createWell(), hx + 6.5, hz + 1.5);
    for (const [x, z, r] of [
      [hx - 5, hz + 1.5, 0.3],
      [hx - 5.6, hz + 2.6, 1.2],
      [hx - 4.2, hz + 2.9, 2.1],
    ]) {
      this.placeOnGround(createHay(), x, z, r);
    }

    // 연못 가장자리 돌 + 수련
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = POND.x + Math.cos(a) * POND.rx * 0.82;
      const z = POND.z + Math.sin(a) * POND.rz * 0.82;
      const rk = createRock(0.5 + (i % 3) * 0.15, i);
      this.placeOnGround(rk, x, z, a);
    }
    for (let i = 0; i < 5; i++) {
      const pad = mesh(
        new THREE.CircleGeometry(0.35, 10, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2),
        mat(0x4f9a3c),
        POND.x + Math.cos(i * 1.4) * 2,
        SEA_LEVEL + 0.02,
        POND.z + Math.sin(i * 1.4) * 1.4,
      );
      this.scene.add(pad);
      if (i % 2 === 0)
        this.scene.add(
          mesh(
            new THREE.SphereGeometry(0.1, 8, 6),
            mat(0xffb3cf),
            pad.position.x,
            pad.position.y + 0.08,
            pad.position.z,
          ),
        );
    }

    // 나무 · 덤불 · 바위
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const avoid = (x: number, z: number) =>
      Math.hypot(x - hx, z - hz) < 6.5 ||
      Math.hypot((x - POND.x) / 1.2, z - POND.z) < 5.5 ||
      (Math.abs(x) < HALF + 2 && Math.abs(z) < HALF + 2) ||
      (Math.abs(x) < 2.4 && z > HALF) ||
      heightAt(x, z) < 0.1;
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2;
      const r = HALF + 2.5 + rnd() * 22;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (avoid(x, z)) continue;
      const k = rnd();
      if (k < 0.5)
        this.placeOnGround(createTree(Math.floor(rnd() * 4), 0.85 + rnd() * 0.7), x, z, rnd() * 6);
      else if (k < 0.8) this.placeOnGround(createBush(Math.floor(rnd() * 6)), x, z, rnd() * 6);
      else this.placeOnGround(createRock(0.5 + rnd() * 0.8, i), x, z, rnd() * 6);
    }

    // 꽃밭
    const flowerGeo = new THREE.IcosahedronGeometry(0.07, 0);
    flowerGeo.translate(0, 0.22, 0);
    const flowers = new THREE.InstancedMesh(
      flowerGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      700,
    );
    const m4 = new THREE.Matrix4();
    const fcols = [0xffffff, 0xffd34d, 0xf25c7a, 0xb08cff, 0xff9f43];
    let fi = 0;
    for (let i = 0; i < 3000 && fi < 700; i++) {
      const x = (rnd() - 0.5) * 80;
      const z = (rnd() - 0.5) * 80;
      if (avoid(x, z) || heightAt(x, z) < 0.2) continue;
      m4.makeTranslation(x, heightAt(x, z), z);
      flowers.setMatrixAt(fi, m4);
      flowers.setColorAt(fi, new THREE.Color(fcols[fi % fcols.length]));
      fi++;
    }
    flowers.count = fi;
    this.scene.add(flowers);

    // 가로등
    for (const [x, z] of [
      [-HALF - 1.4, -HALF - 1.4],
      [HALF + 1.4, -HALF - 1.4],
      [-HALF - 1.4, HALF + 1.4],
      [HALF + 1.4, HALF + 1.4],
      [-2.2, HALF + 1.5],
      [2.2, HALF + 1.5],
      [hx + 2.2, hz + 4],
    ]) {
      const l = createLamp();
      this.placeOnGround(l.group, x, z);
      this.lamps.push(l);
    }

    // 구름
    const cm = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 1,
      emissive: 0x222222,
    });
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const p = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rnd() * 1.1, 1), cm);
        p.position.set(k * 1.3 - 2.6, rnd() * 0.6 + (k === 2 ? 0.6 : 0), rnd() * 1.2);
        p.scale.y = 0.7;
        c.add(p);
      }
      c.position.set(-90 + i * 22, 20 + rnd() * 8, -50 + rnd() * 80);
      c.userData.speed = 0.5 + rnd() * 0.6;
      this.clouds.push(c);
      this.scene.add(c);
    }
    return { windows: house.windows, chimney };
  }

  // ---------------- 상태 동기화 ----------------

  private bubbleMaterial(item: ItemId, count: number): THREE.SpriteMaterial {
    const key = `${item}${count}`;
    let m = this.bubbleTex.get(key);
    if (!m) {
      m = new THREE.SpriteMaterial({
        map: bubbleTexture(this.icons.canvas.get(`item:${item}`), count),
        depthTest: false,
      });
      this.bubbleTex.set(key, m);
    }
    return m;
  }

  private setGrass(i: number, height: number): void {
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    const c = tileCenter(x, z);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let b = 0; b < BLADES; b++) {
      const h1 = Math.sin((i * BLADES + b) * 12.9898) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin((i * BLADES + b) * 78.233) * 12543.123;
      const r2 = h2 - Math.floor(h2);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r1 * 6.28);
      const hh = height * (0.6 + r2 * 0.8);
      s.set(height ? 1 : 0, hh || 0.0001, height ? 1 : 0);
      m.compose(
        new THREE.Vector3(
          c.x + (r1 - 0.5) * TILE * 0.92,
          height > 0.6 ? -0.12 : 0,
          c.z + (r2 - 0.5) * TILE * 0.92,
        ),
        q,
        s,
      );
      this.grass.setMatrixAt(i * BLADES + b, m);
    }
    this.grass.instanceMatrix.needsUpdate = true;
  }

  sync(s: GameState): void {
    const night = isNight(s);
    for (let i = 0; i < this.tiles.length; i++) {
      const t = s.tiles[i];
      const v = this.tiles[i];
      const x = i % GRID;
      const z = Math.floor(i / GRID);

      const wet = !!t.crop?.watered;
      const baseSig = `${t.owned}${t.soil}${wet}`;
      if (baseSig !== v.baseSig) {
        v.baseSig = baseSig;
        if (v.base) v.root.remove(v.base);
        if (t.soil) v.base = createSoilBed(wet);
        else {
          const b = new THREE.Mesh(
            grassTop,
            t.owned
              ? mat((x + z) % 2 ? 0x7fc152 : 0x76b84b, { flatShading: false })
              : mat(0x6c9a48, { flatShading: false }),
          );
          b.position.y = t.owned ? 0 : -0.12;
          b.receiveShadow = true;
          v.base = b;
        }
        v.root.add(v.base);
      }
      const grassSig = !t.owned ? 'wild' : !t.soil && !t.building ? 'short' : 'none';
      if (grassSig !== v.grassSig) {
        v.grassSig = grassSig;
        this.setGrass(i, grassSig === 'wild' ? 0.85 : grassSig === 'short' ? 0.4 : 0);
      }

      const stage = t.crop
        ? t.crop.growth >= 1
          ? 3
          : Math.min(2, Math.floor(t.crop.growth * 3))
        : -1;
      const cropSig = t.crop ? `${t.crop.id}${stage}` : '';
      if (cropSig !== v.cropSig) {
        v.cropSig = cropSig;
        if (v.crop) v.root.remove(v.crop);
        v.crop = t.crop ? createCrop(t.crop.id, stage, i) : null;
        if (v.crop) {
          v.crop.userData.pop = 0.6;
          v.root.add(v.crop);
        }
      }
      const ready = stage === 3;
      if (ready && !v.sparkle) {
        const sp = new THREE.Sprite(this.sparkleMat);
        sp.scale.set(0.9, 0.9, 1);
        v.sparkle = sp;
        v.root.add(sp);
      } else if (!ready && v.sparkle) {
        v.root.remove(v.sparkle);
        v.sparkle = null;
      }

      if (t.building !== v.buildingUid) {
        if (v.building) v.root.remove(v.building.group);
        v.building = null;
        v.buildingUid = t.building;
        const b = s.buildings.find((q) => q.uid === t.building);
        if (b) {
          v.building = createBuilding(b.type);
          v.building.group.userData.pop = 0.9;
          v.root.add(v.building.group);
        }
      }
      const b = t.building ? s.buildings.find((q) => q.uid === t.building) : null;
      const out = b ? BUILDINGS[b.type].recipe?.output : null;
      const bubbleSig = b && out && b.stored > 0 ? `${out}${b.stored}` : '';
      if (bubbleSig !== v.bubbleSig) {
        v.bubbleSig = bubbleSig;
        if (v.bubble) v.root.remove(v.bubble);
        v.bubble = null;
        if (b && out && b.stored > 0) {
          v.bubble = new THREE.Sprite(this.bubbleMaterial(out, b.stored));
          v.bubble.renderOrder = 10;
          v.bubble.scale.set(1.15, 1.3, 1);
          v.bubble.userData.height = b.type === 'windmill' ? 3.9 : b.type === 'bakery' ? 2.9 : 2.1;
          v.root.add(v.bubble);
        }
      }
      if (v.building && b) v.building.animate(this.elapsed, this.lastDt, b.working, night);
    }

    // 울타리 · 판매 표지판
    const ownSig = s.tiles.map((t) => (t.owned ? 1 : 0)).join('');
    if (ownSig !== this.ownSig) {
      this.ownSig = ownSig;
      this.rebuildFences(s);
      this.rebuildSaleSigns(s);
    }
    this.updateDayNight(s);
  }

  private rebuildFences(s: GameState): void {
    this.fences.clear();
    const owned = (x: number, z: number) =>
      x >= 0 && z >= 0 && x < GRID && z < GRID && s.tiles[z * GRID + x].owned;
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        if (!owned(x, z)) continue;
        const c = tileCenter(x, z);
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          if (owned(x + dx, z + dz)) continue;
          const f = createFence(TILE);
          f.position.set(c.x + (dx * TILE) / 2, 0, c.z + (dz * TILE) / 2);
          if (dx) f.rotation.y = Math.PI / 2;
          this.fences.add(f);
        }
      }
    }
  }

  private rebuildSaleSigns(s: GameState): void {
    this.saleSigns.clear();
    const coinTex = bubbleTexture(this.icons.canvas.get('coin'), 0, 'rgba(255,246,220,0)');
    for (let z = 0; z < GRID; z += PLOT) {
      for (let x = 0; x < GRID; x += PLOT) {
        if (!canBuyPlot(s, x, z)) continue;
        const p = tileCenter(x, z).add(new THREE.Vector3(TILE / 2, -0.12, TILE / 2));
        const sign = new THREE.Group();
        sign.add(mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), mat(0x8a5a32), 0, 0.45, 0));
        sign.add(mesh(new THREE.BoxGeometry(0.75, 0.42, 0.07), mat(0xe9cf8e), 0, 0.8, 0));
        sign.add(mesh(new THREE.BoxGeometry(0.62, 0.06, 0.08), mat(0xd8434a), 0, 0.8, 0.01));
        const coin = new THREE.Sprite(new THREE.SpriteMaterial({ map: coinTex, depthTest: true }));
        coin.scale.set(0.95, 1.07, 1);
        coin.position.y = 1.55;
        coin.userData.bob = true;
        sign.add(coin);
        sign.position.copy(p);
        this.saleSigns.add(sign);
      }
    }
  }

  private updateDayNight(s: GameState): void {
    const t = s.time / DAY_LENGTH;
    const ang = (t - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.3);
    const dusk = Math.max(0, 1 - Math.abs(elev) / 0.32) * (elev > -0.28 ? 1 : 0);
    this.dayFactor = day;

    const target = this.controls.target;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.85, elev, 0.42).normalize();
    const lightDir = sunDir.clone();
    lightDir.y = Math.max(0.28, lightDir.y);
    // 밤에는 달빛 방향
    if (elev < -0.05) lightDir.set(-sunDir.x, Math.max(0.4, -sunDir.y), 0.5).normalize();
    this.sun.position.copy(target).addScaledVector(lightDir.normalize(), 60);
    this.sun.target.position.copy(target);
    this.sun.intensity = 0.35 + day * 2.0;
    this.sun.color
      .setHex(day > 0.05 ? 0xfff1d6 : 0x9fb6ff)
      .lerp(new THREE.Color(0xff9a52), dusk * 0.75);
    this.hemi.intensity = 0.4 + day * 0.55;
    this.scene.environmentIntensity = 0.02 + day * 0.13;
    this.hemi.color.setHex(0x6f86d8).lerp(new THREE.Color(0xdff2ff), day);

    const top = new THREE.Color(0x0e1838).lerp(new THREE.Color(0x4f9fe0), day);
    const horizon = new THREE.Color(0x24345e)
      .lerp(new THREE.Color(0xd2effc), day)
      .lerp(new THREE.Color(0xffa766), dusk * 0.8);
    const u = this.sky.uniforms;
    u.uTop.value.copy(top);
    u.uHorizon.value.copy(horizon);
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value.setHex(0xfff4d6).lerp(new THREE.Color(0xff8a3d), dusk);
    u.uNight.value = 1 - THREE.MathUtils.smoothstep(day, 0.05, 0.35);
    (this.scene.fog as THREE.Fog).color.copy(horizon);
    const w = this.water.uniforms;
    w.uSunDir.value.copy(lightDir);
    w.uSunColor.value.copy(this.sun.color);
    w.uDay.value = 0.25 + day * 0.75;

    const night = isNight(s);
    for (const l of this.lamps) {
      l.light.intensity += ((night ? 10 : 0) - l.light.intensity) * 0.08;
      l.bulb.emissiveIntensity = l.light.intensity / 4;
    }
    this.houseWindows.emissiveIntensity = night ? 1.8 : 0;
    // 밤에는 말풍선·표지판이 블룸으로 번지지 않게 어둡게
    const dim = 0.55 + day * 0.45;
    for (const m of this.bubbleTex.values()) m.color.setScalar(dim);
    this.saleSigns.traverse((o) => {
      if ((o as THREE.Sprite).isSprite) (o as THREE.Sprite).material.color.setScalar(dim);
    });
    this.sparkleMat.opacity = 0.35 + day * 0.65;
    this.post.setMood(day, dusk);
  }

  // ---------------- 커서 ----------------

  pick(clientX: number, clientY: number): { x: number; z: number } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    const x = Math.floor(hit.x / TILE + GRID / 2);
    const z = Math.floor(hit.z / TILE + GRID / 2);
    return x >= 0 && z >= 0 && x < GRID && z < GRID ? { x, z } : null;
  }

  setHover(
    cells: [number, number][] | null,
    tone: 'ok' | 'bad' | 'info',
    ghost: BuildingId | null = null,
  ): void {
    this.hover.clear();
    if (!cells) return;
    const color = tone === 'ok' ? 0xffe36b : tone === 'bad' ? 0xff6b5b : 0xffffff;
    (this.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(color);
    (this.hoverFill.material as THREE.MeshBasicMaterial).color.setHex(color);
    for (const [x, z] of cells) {
      const c = tileCenter(x, z);
      const ring = this.hoverRing.clone();
      ring.position.set(c.x, 0.06, c.z);
      const fill = this.hoverFill.clone();
      fill.position.set(c.x, 0.05, c.z);
      this.hover.add(ring, fill);
    }
    if (ghost && cells.length === 1) {
      let gm = this.ghosts.get(ghost);
      if (!gm) {
        gm = createBuilding(ghost).group;
        gm.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.material = new THREE.MeshStandardMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.45,
              depthWrite: false,
            });
            m.castShadow = false;
          }
        });
        this.ghosts.set(ghost, gm);
      }
      const c = tileCenter(cells[0][0], cells[0][1]);
      gm.position.copy(c);
      gm.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh)
          (m.material as THREE.MeshStandardMaterial).color.setHex(
            tone === 'ok' ? 0xfff2b0 : 0xff8a7a,
          );
      });
      this.hover.add(gm);
    }
  }

  toScreen(x: number, z: number, h: number): { x: number; y: number } {
    const p = tileCenter(x, z);
    p.y = h;
    p.project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  }

  // ---------------- 효과 ----------------

  poke(x: number, z: number): void {
    const v = this.tiles[z * GRID + x];
    for (const o of [v.crop, v.building?.group]) if (o) o.userData.pop = 0.6;
  }
  effectTill(x: number, z: number): void {
    this.fx.dust(tileCenter(x, z));
  }
  effectWater(x: number, z: number): void {
    this.fx.splash(tileCenter(x, z));
  }
  effectHarvest(x: number, z: number, item: ItemId): void {
    this.fx.harvest(tileCenter(x, z), ITEM_COLOR[item]);
  }
  effectBuild(x: number, z: number): void {
    this.fx.dust(tileCenter(x, z), 0xd9c7a8, 14);
  }

  // ---------------- 매 프레임 ----------------

  render(dt: number): void {
    this.elapsed += dt;
    this.lastDt = dt;
    wind.uTime.value = this.elapsed;
    this.water.uniforms.uTime.value = this.elapsed;
    this.sky.uniforms.uTime.value = this.elapsed;

    const move = new THREE.Vector3();
    const k = this.keys;
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    if (k.has('KeyW') || k.has('ArrowUp')) move.add(fwd);
    if (k.has('KeyS') || k.has('ArrowDown')) move.sub(fwd);
    if (k.has('KeyD') || k.has('ArrowRight')) move.add(right);
    if (k.has('KeyA') || k.has('ArrowLeft')) move.sub(right);
    if (k.has('KeyQ')) this.rotateBy(dt * 1.5);
    if (k.has('KeyE')) this.rotateBy(-dt * 1.5);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(dt * 18);
      this.camera.position.add(move);
      this.controls.target.add(move);
    }
    const tgt = this.controls.target;
    const cx = THREE.MathUtils.clamp(tgt.x, -HALF - 6, HALF + 6) - tgt.x;
    const cz = THREE.MathUtils.clamp(tgt.z, -HALF - 9, HALF + 6) - tgt.z;
    if (cx || cz) {
      tgt.x += cx;
      tgt.z += cz;
      this.camera.position.x += cx;
      this.camera.position.z += cz;
    }
    tgt.y = 0;
    this.controls.update();

    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 110) c.position.x = -110;
    }
    for (const v of this.tiles) {
      for (const o of [v.crop, v.building?.group]) {
        if (o && o.userData.pop > 0) {
          o.userData.pop = Math.max(0, o.userData.pop - dt * 2.4);
          const p = o.userData.pop;
          o.scale.set(
            1 + Math.sin(p * 10) * p * 0.22,
            1 - Math.sin(p * 10) * p * 0.18,
            1 + Math.sin(p * 10) * p * 0.22,
          );
        }
      }
      if (v.sparkle) {
        v.sparkle.position.y = 1.5 + Math.sin(this.elapsed * 3 + v.root.position.x) * 0.15;
        const sc = 0.75 + Math.sin(this.elapsed * 5 + v.root.position.z) * 0.15;
        v.sparkle.scale.set(sc, sc, 1);
      }
      if (v.bubble)
        v.bubble.position.y =
          v.bubble.userData.height + Math.sin(this.elapsed * 2.5 + v.root.position.x) * 0.12;
    }
    this.saleSigns.children.forEach((sign, i) => {
      const coin = sign.children[3];
      if (coin) coin.position.y = 1.55 + Math.sin(this.elapsed * 2 + i) * 0.08;
    });
    const pulse = 0.75 + Math.sin(this.elapsed * 6) * 0.25;
    (this.hoverRing.material as THREE.MeshBasicMaterial).opacity = pulse;
    this.life.update(this.elapsed, dt, this.dayFactor);
    this.fx.update(dt);
    this.post.render();
  }

  private rotateBy(a: number): void {
    const tgt = this.controls.target;
    const off = this.camera.position.clone().sub(tgt);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    this.camera.position.copy(tgt).add(off);
  }
}
