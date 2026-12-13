// Three.js 장면: 농장 타일·작물·건물·장식·낮밤·카메라.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BUILDINGS, DAY_LENGTH, GRID, ITEMS, PLOT } from './data.ts';
import { canBuyPlot, isNight, type GameState } from './game.ts';
import {
  TILE,
  createBuilding,
  createCrop,
  createFarmhouse,
  createFenceSegment,
  createLamp,
  createTree,
  emojiSprite,
  mat,
  type BuildingModel,
} from './models.ts';

interface TileView {
  base: THREE.Group;
  baseSig: string;
  crop: THREE.Group | null;
  cropSig: string;
  building: BuildingModel | null;
  buildingUid: number | null;
  bubble: THREE.Sprite | null;
  bubbleSig: string;
  sparkle: THREE.Sprite | null;
}

const HALF = (GRID * TILE) / 2;

export function tileCenter(x: number, z: number): THREE.Vector3 {
  return new THREE.Vector3((x - GRID / 2 + 0.5) * TILE, 0, (z - GRID / 2 + 0.5) * TILE);
}

const geoTile = new THREE.BoxGeometry(TILE * 0.96, 0.3, TILE * 0.96);
const geoFurrow = new THREE.BoxGeometry(TILE * 0.86, 0.08, 0.18);

const M = {
  grassA: mat(0x97d468, { flatShading: false }),
  grassB: mat(0x8cca5c, { flatShading: false }),
  locked: mat(0x5c7a44, { flatShading: false }),
  soil: mat(0x9a6438),
  soilWet: mat(0x6a4126),
  furrow: mat(0x7c4d2a),
  furrowWet: mat(0x52311c),
};

const bubbleCache = new Map<string, THREE.SpriteMaterial>();
function bubbleMaterial(emoji: string, count: number): THREE.SpriteMaterial {
  const key = `${emoji}${count}`;
  let m = bubbleCache.get(key);
  if (!m) {
    const s = emojiSprite(emoji);
    const tex = (s.material as THREE.SpriteMaterial).map as THREE.CanvasTexture;
    const ctx = (tex.image as HTMLCanvasElement).getContext('2d');
    if (ctx && count > 1) {
      ctx.fillStyle = '#e8792b';
      ctx.beginPath();
      ctx.arc(102, 26, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(count), 102, 27);
      tex.needsUpdate = true;
    }
    m = s.material as THREE.SpriteMaterial;
    bubbleCache.set(key, m);
  }
  return m;
}

export class FarmScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  private tiles: TileView[] = [];
  private saleSigns = new THREE.Group();
  private saleSig = '';
  private hover: THREE.Group;
  private hoverMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private water: THREE.Mesh;
  private lamps: ReturnType<typeof createLamp>[] = [];
  private houseWindows: THREE.MeshStandardMaterial;
  private clouds: THREE.Group[] = [];
  private sky = new THREE.Color();
  private elapsed = 0;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  readonly keys = new Set<string>();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      36,
      container.clientWidth / container.clientHeight,
      0.5,
      400,
    );
    this.camera.position.set(0, 21, 22);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 62;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = 1.2;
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

    window.addEventListener('resize', () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });

    // 빛
    this.hemi = new THREE.HemisphereLight(0xdff2ff, 0x6b7a3a, 1.2);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -24;
    sc.right = sc.top = 24;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog(0x9fd8f5, 70, 170);

    // 섬과 바다
    this.water = new THREE.Mesh(
      new THREE.CircleGeometry(220, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3aa6c9, roughness: 0.2, metalness: 0.1 }),
    );
    this.water.position.y = -0.9;
    this.water.receiveShadow = true;
    this.scene.add(this.water);
    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(30.5, 32, 1, 48),
      mat(0xe8d39a, { flatShading: false }),
    );
    sand.position.y = -0.85;
    sand.receiveShadow = true;
    const land = new THREE.Mesh(
      new THREE.CylinderGeometry(27.5, 28.5, 1, 48),
      mat(0x8cc95e, { flatShading: false }),
    );
    land.position.y = -0.65;
    land.receiveShadow = true;
    this.scene.add(sand, land);

    // 타일
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const base = new THREE.Group();
        base.position.copy(tileCenter(x, z));
        this.scene.add(base);
        this.tiles.push({
          base,
          baseSig: '',
          crop: null,
          cropSig: '',
          building: null,
          buildingUid: null,
          bubble: null,
          bubbleSig: '',
          sparkle: null,
        });
      }
    }
    this.scene.add(this.saleSigns);

    // 커서
    this.hover = new THREE.Group();
    this.scene.add(this.hover);

    this.houseWindows = this.addDecor();

    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private addDecor(): THREE.MeshStandardMaterial {
    const house = createFarmhouse();
    house.group.position.set(-4, 0, -HALF - 5.5);
    this.scene.add(house.group);
    // 우체통·짐수레 느낌의 작은 소품
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.8), mat(0xb08355));
    crate.position.set(-0.5, 0.3, -HALF - 3);
    crate.castShadow = true;
    this.scene.add(crate);

    // 연못
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(3.2, 24).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x4bb3d6, roughness: 0.15 }),
    );
    pond.position.set(HALF + 6, -0.13, 6);
    pond.scale.set(1, 1, 0.7);
    this.scene.add(pond);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 0), mat(0x9a9a92));
      r.position.set(HALF + 6 + Math.cos(a) * 3.3, -0.1, 6 + Math.sin(a) * 2.35);
      r.castShadow = true;
      this.scene.add(r);
    }

    // 나무
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2;
      const r = HALF + 3.5 + rnd() * 9;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.hypot(x + 4, z + HALF + 5.5) < 5.5) continue; // 집
      if (Math.hypot(x - HALF - 6, z - 6) < 4.5) continue; // 연못
      if (Math.abs(x) < 2 && z > HALF) continue; // 앞길
      if (Math.hypot(x, z) > 26.5) continue;
      const t = createTree(Math.floor(rnd() * 3), 0.8 + rnd() * 0.6);
      t.position.set(x, -0.15, z);
      t.rotation.y = rnd() * 6;
      this.scene.add(t);
    }

    // 울타리 (농장 경계)
    const edge = HALF + 0.4;
    for (const [x, z, rot] of [
      [0, -edge, 0],
      [0, edge, 0],
      [-edge, 0, Math.PI / 2],
      [edge, 0, Math.PI / 2],
    ] as const) {
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        if (z === edge && i === 3) continue; // 입구
        const f = createFenceSegment((GRID * TILE) / segs);
        const off = -HALF + ((i + 0.5) * GRID * TILE) / segs;
        f.position.set(rot ? x : off, -0.15, rot ? off : z);
        f.rotation.y = rot;
        this.scene.add(f);
      }
    }

    // 가로등
    for (const [x, z] of [
      [-HALF - 1.2, -HALF - 1.2],
      [HALF + 1.2, -HALF - 1.2],
      [-HALF - 1.2, HALF + 1.2],
      [HALF + 1.2, HALF + 1.2],
      [-2.2, HALF + 1.3],
      [2.2, HALF + 1.3],
    ]) {
      const l = createLamp();
      l.group.position.set(x, -0.15, z);
      this.scene.add(l.group);
      this.lamps.push(l);
    }

    // 구름
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const p = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.2 + Math.random() * 0.8, 0),
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            flatShading: true,
            transparent: true,
            opacity: 0.92,
          }),
        );
        p.position.set(k * 1.4 - 2, Math.random() * 0.5, Math.random() * 1.2);
        c.add(p);
      }
      c.position.set(-60 + i * 20, 16 + Math.random() * 6, -30 + Math.random() * 50);
      c.userData.speed = 0.6 + Math.random() * 0.6;
      this.clouds.push(c);
      this.scene.add(c);
    }
    return house.windows;
  }

  // ---------------- 상태 동기화 ----------------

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
        v.base.clear();
        const m = !t.owned
          ? M.locked
          : t.soil
            ? wet
              ? M.soilWet
              : M.soil
            : (x + z) % 2
              ? M.grassA
              : M.grassB;
        const b = new THREE.Mesh(geoTile, m);
        b.position.y = t.owned ? -0.15 : -0.27;
        b.receiveShadow = true;
        v.base.add(b);
        if (t.soil) {
          for (const fz of [-0.55, 0, 0.55]) {
            const f = new THREE.Mesh(geoFurrow, wet ? M.furrowWet : M.furrow);
            f.position.set(0, 0.02, fz);
            f.receiveShadow = true;
            v.base.add(f);
          }
        }
      }

      // 작물
      const stage = t.crop
        ? t.crop.growth >= 1
          ? 3
          : Math.min(2, Math.floor(t.crop.growth * 3))
        : -1;
      const cropSig = t.crop ? `${t.crop.id}${stage}` : '';
      if (cropSig !== v.cropSig) {
        v.cropSig = cropSig;
        if (v.crop) v.base.remove(v.crop);
        v.crop = t.crop ? createCrop(t.crop.id, stage, i) : null;
        if (v.crop) {
          v.crop.userData.pop = 0.6;
          v.base.add(v.crop);
        }
      }
      const ready = stage === 3;
      if (ready && !v.sparkle) {
        v.sparkle = emojiSprite('✨', 'rgba(255,255,255,0)');
        v.sparkle.scale.set(0.8, 0.8, 1);
        v.base.add(v.sparkle);
      } else if (!ready && v.sparkle) {
        v.base.remove(v.sparkle);
        v.sparkle = null;
      }

      // 건물
      if (t.building !== v.buildingUid) {
        if (v.building) v.base.remove(v.building.group);
        v.building = null;
        v.buildingUid = t.building;
        const b = s.buildings.find((q) => q.uid === t.building);
        if (b) {
          v.building = createBuilding(b.type);
          v.building.group.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) o.castShadow = true;
          });
          v.building.group.userData.pop = 0.8;
          v.base.add(v.building.group);
        }
      }
      const b = t.building ? s.buildings.find((q) => q.uid === t.building) : null;
      const out = b ? BUILDINGS[b.type].recipe?.output : null;
      const bubbleSig = b && out && b.stored > 0 ? `${out}${b.stored}` : '';
      if (bubbleSig !== v.bubbleSig) {
        v.bubbleSig = bubbleSig;
        if (v.bubble) v.base.remove(v.bubble);
        v.bubble = null;
        if (b && out && b.stored > 0) {
          v.bubble = new THREE.Sprite(bubbleMaterial(ITEMS[out].emoji, b.stored));
          v.bubble.renderOrder = 10;
          v.bubble.scale.set(1.1, 1.1, 1);
          v.bubble.userData.height = b.type === 'windmill' ? 3.6 : b.type === 'bakery' ? 2.6 : 2.0;
          v.base.add(v.bubble);
        }
      }
      if (v.building && b) v.building.animate(this.elapsed, this.lastDt, b.working, night);
    }

    // 판매 표지판
    const saleSig = s.tiles.map((t) => (t.owned ? 1 : 0)).join('');
    if (saleSig !== this.saleSig) {
      this.saleSig = saleSig;
      this.saleSigns.clear();
      for (let z = 0; z < GRID; z += PLOT) {
        for (let x = 0; x < GRID; x += PLOT) {
          if (!canBuyPlot(s, x, z)) continue;
          const p = tileCenter(x, z).add(new THREE.Vector3(TILE / 2, 0, TILE / 2));
          const sign = new THREE.Group();
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.1), mat(0x8a5a32));
          post.position.y = 0.2;
          const board = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.06), mat(0xe9cf8e));
          board.position.y = 0.6;
          post.castShadow = board.castShadow = true;
          sign.add(post, board);
          const coin = emojiSprite('💰', 'rgba(255,255,255,0)');
          coin.scale.set(0.7, 0.7, 1);
          coin.position.y = 1.25;
          coin.userData.bob = true;
          sign.add(coin);
          sign.position.copy(p);
          this.saleSigns.add(sign);
        }
      }
    }

    this.updateDayNight(s);
  }

  private lastDt = 0;

  private updateDayNight(s: GameState): void {
    const t = s.time / DAY_LENGTH; // 0=자정, 0.25=해 뜸, 0.5=정오, 0.75=해 짐
    const ang = (t - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    const day = THREE.MathUtils.smoothstep(elev, -0.15, 0.3);
    const dusk = Math.max(0, 1 - Math.abs(elev) / 0.3) * (elev > -0.25 ? 1 : 0);

    const target = this.controls.target;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.8, Math.max(0.25, elev), 0.45).normalize();
    this.sun.position.copy(target).addScaledVector(sunDir, 50);
    this.sun.target.position.copy(target);
    this.sun.intensity = 0.25 + day * 2.3;
    this.sun.color.setHex(0xfff1d6).lerp(new THREE.Color(0xffa060), dusk * 0.7);
    this.hemi.intensity = 0.45 + day * 0.8;
    this.hemi.color.setHex(0x8fa5ff).lerp(new THREE.Color(0xdff2ff), day);

    this.sky
      .setHex(0x1b2747)
      .lerp(new THREE.Color(0x9fd8f5), day)
      .lerp(new THREE.Color(0xf4a46c), dusk * 0.55);
    this.scene.background = this.sky;
    (this.scene.fog as THREE.Fog).color.copy(this.sky);
    (this.water.material as THREE.MeshStandardMaterial).color
      .setHex(0x1c4a66)
      .lerp(new THREE.Color(0x3aa6c9), day);

    const night = isNight(s);
    const lampOn = night ? 1 : 0;
    for (const l of this.lamps) {
      l.light.intensity += (lampOn * 9 - l.light.intensity) * 0.08;
      l.bulb.emissiveIntensity = l.light.intensity / 6;
    }
    this.houseWindows.emissiveIntensity = night ? 1.3 : 0;
  }

  // ---------------- 커서 · 좌표 ----------------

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

  setHover(cells: [number, number][] | null, tone: 'ok' | 'bad' | 'info'): void {
    this.hover.clear();
    if (!cells) return;
    this.hoverMat.color.setHex(tone === 'ok' ? 0xfff6a8 : tone === 'bad' ? 0xff6b5b : 0xffffff);
    for (const [x, z] of cells) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(TILE * 0.98, TILE * 0.98).rotateX(-Math.PI / 2),
        this.hoverMat,
      );
      m.position.copy(tileCenter(x, z));
      m.position.y = 0.04;
      m.renderOrder = 5;
      this.hover.add(m);
    }
  }

  /** 타일 위 높이 h 지점의 화면 좌표(px). */
  toScreen(x: number, z: number, h: number): { x: number; y: number } {
    const p = tileCenter(x, z);
    p.y = h;
    p.project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  }

  // ---------------- 매 프레임 ----------------

  render(dt: number): void {
    this.elapsed += dt;
    this.lastDt = dt;
    // 키보드로 이동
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
    // 시점이 농장에서 너무 멀어지지 않게
    const tgt = this.controls.target;
    const cx = THREE.MathUtils.clamp(tgt.x, -HALF - 4, HALF + 4) - tgt.x;
    const cz = THREE.MathUtils.clamp(tgt.z, -HALF - 6, HALF + 4) - tgt.z;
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
      if (c.position.x > 80) c.position.x = -80;
    }
    this.water.position.y = -0.9 + Math.sin(this.elapsed * 0.8) * 0.05;

    for (const v of this.tiles) {
      for (const o of [v.crop, v.building?.group]) {
        if (o && o.userData.pop > 0) {
          o.userData.pop = Math.max(0, o.userData.pop - dt * 2.5);
          const p = o.userData.pop;
          o.scale.setScalar(1 + Math.sin(p * 9) * p * 0.25);
        }
      }
      if (v.sparkle)
        v.sparkle.position.y = 1.6 + Math.sin(this.elapsed * 3 + v.base.position.x) * 0.15;
      if (v.bubble)
        v.bubble.position.y = v.bubble.userData.height + Math.sin(this.elapsed * 2.5) * 0.12;
    }
    this.saleSigns.children.forEach((sign, i) => {
      const coin = sign.children[2];
      if (coin) coin.position.y = 1.25 + Math.sin(this.elapsed * 2 + i) * 0.08;
    });
    this.renderer.render(this.scene, this.camera);
  }

  private rotateBy(a: number): void {
    const tgt = this.controls.target;
    const off = this.camera.position.clone().sub(tgt);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    this.camera.position.copy(tgt).add(off);
  }

  /** 수확 등 작은 튕김 연출. */
  poke(x: number, z: number): void {
    const v = this.tiles[z * GRID + x];
    for (const o of [v.crop, v.building?.group]) if (o) o.userData.pop = 0.6;
  }
}
