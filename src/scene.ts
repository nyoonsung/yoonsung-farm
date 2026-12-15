// Three.js 장면: 섬 · 농장 타일 · 작물 · 건물 · 장식 · 낮밤 · 카메라 · 후처리.
// 성능: 타일·작물·울타리·장식·건물의 정적 부분은 InstancePool로 묶어 그린다 (같은 모양 = 드로우콜 1번).

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { bake, BatchPool, cachedParts, InstancePool, splitDynamic, type Part } from './batch.ts';
import {
  DAY_LENGTH,
  GRID,
  PLOT,
  TILE,
  type BuildingId,
  type ItemId,
  type Season,
  type Weather,
} from './data.ts';
import {
  createSky,
  createTerrain,
  createWater,
  FOLIAGE,
  GROUND,
  heightAt,
  POND,
  SEA_LEVEL,
  seasonal,
  wind,
} from './env.ts';
import {
  createCharacter,
  createGoldenButterfly,
  createPirateShip,
  createRainbow,
  createRobot,
  createStall,
  type Character,
} from './army3d.ts';
import { butterflyPos } from './fun.ts';
import { createBug, createCrow, createWithered } from './extras.ts';
import { RAID_WARN, SHIP_OFFSET } from './military.ts';
import {
  canBuyPlot,
  villageLight,
  isNight,
  season,
  storedCount,
  type Building,
  type GameState,
  type Unit,
} from './game.ts';
import { bubbleTexture, sparkleTexture, type IconSet } from './icons.ts';
import { Fx, Life } from './life.ts';
import {
  BULB,
  GLASS,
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

export type Quality = 'high' | 'medium' | 'low';
export type ViewMode = 'crow' | 'walk';

/** 시장 광장 (농장 남쪽). */
export const PLAZA = { x: -14, z: 27, r: 5.2 };
const HOUSE = { x: -3, z: -((GRID * TILE) / 2) - 6.5 };

interface UnitView {
  hit: number;
  char: Character;
  bar: THREE.Group;
  fill: THREE.Mesh;
  walk: number;
  swing: number;
  lastHp: number;
}
interface Shot {
  obj: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  cannon: boolean;
}

const groundY = (x: number, z: number) =>
  Math.abs(x) < (GRID * TILE) / 2 + 0.3 && Math.abs(z) < (GRID * TILE) / 2 + 0.3
    ? 0
    : Math.max(SEA_LEVEL, heightAt(x, z));

interface TileView {
  root: THREE.Group;
  baseKey: string;
  cropKey: string;
  pop: number;
  building: BuildingModel | null;
  buildingDyn: THREE.Group | null;
  buildingUid: number | null;
  buildingType: BuildingId | null;
  bubble: THREE.Sprite | null;
  bubbleSig: string;
  grassSig: string;
  bug: THREE.Group | null;
  halo: THREE.Sprite | null;
  ready: boolean;
}

const HALF = (GRID * TILE) / 2;
const BLADES = 14;
const CROP_VARIANTS = 3;

export function tileCenter(x: number, z: number): THREE.Vector3 {
  return new THREE.Vector3((x - GRID / 2 + 0.5) * TILE, 0, (z - GRID / 2 + 0.5) * TILE);
}

const grassTop = (() => {
  const g = new THREE.BoxGeometry(TILE, 0.3, TILE);
  g.translate(0, -0.15, 0);
  return g;
})();

const ITEM_COLOR: Partial<Record<ItemId, number>> = {
  carrot: 0xf07f1e,
  wheat: 0xf2cd66,
  strawberry: 0xe22b36,
  pumpkin: 0xf28a1d,
  tomato: 0xe2382c,
  corn: 0xf2c94c,
  blueberry: 0x3d4fb5,
  grape: 0x6b2a7a,
  egg: 0xf6ead8,
  bread: 0xc9853b,
};

const BUBBLE_HEIGHT: Partial<Record<BuildingId, number>> = {
  windmill: 3.9,
  sugarmill: 3.2,
  bakery: 2.9,
  barn: 2.9,
  dairy: 2.9,
  juicer: 2.9,
  jam: 2.9,
  oilpress: 2.9,
  loom: 2.9,
};

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function composeAt(p: THREE.Vector3, rotY = 0, sx = 1, sy = 1, sz = sx): THREE.Matrix4 {
  tmpQ.setFromAxisAngle(UP, rotY);
  return tmpM.compose(p, tmpQ, tmpS.set(sx, sy, sz));
}

export class FarmScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly fx: Fx;
  readonly post: Post;
  private container: HTMLElement;
  private life: Life;
  private icons: IconSet;
  private tiles: TileView[] = [];
  private grass: THREE.InstancedMesh;
  // 인스턴스 풀
  private basePool: InstancePool;
  private cropPool: BatchPool;
  private fencePool: InstancePool;
  private decorPool: InstancePool;
  private buildPool: BatchPool;
  private signPool: InstancePool;
  private coinSprites = new THREE.Group();
  private ownSig = '';
  private hover = new THREE.Group();
  private hoverKey = '';
  private hoverRing: THREE.Mesh;
  private hoverFill: THREE.Mesh;
  private ghosts = new Map<BuildingId, THREE.Group>();
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private water: ReturnType<typeof createWater>;
  private sky: ReturnType<typeof createSky>;
  private clouds: THREE.Mesh[] = [];
  private elapsed = 0;
  private lastDt = 0;
  private frame = 0;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private sparkles: THREE.Points;
  private sparkleTiles: number[] = [];
  private haloMat = new THREE.SpriteMaterial({
    map: sparkleTexture(),
    color: 0xffc070,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
  });
  private sceneHalos: THREE.Sprite[] = [];
  private bubbleTex = new Map<string, THREE.SpriteMaterial>();
  private coinMat: THREE.SpriteMaterial;
  private grassMats = [0x7fc152, 0x76b84b, 0x6c9a48].map((c) =>
    seasonal(new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })),
  );
  private dayFactor = 1;
  readonly keys = new Set<string>();
  // 품질
  quality: Quality = 'high';
  autoQuality = true;
  onQualityChange: ((q: Quality) => void) | null = null;
  private frameEma = 1 / 60;
  private slowTime = 0;
  private fastTime = 0;
  private lastDowngrade = -999;
  fps = 60;
  // 걷기 모드 · 군사
  mode: ViewMode = 'crow';
  readonly hero: Character;
  readonly heroPos = new THREE.Vector3(HOUSE.x + 2, 0, HOUSE.z + 6);
  private heroYaw = 0;
  private heroWalk = 0;
  private swingT = 0;
  private swingCd = 0;
  private state: GameState | null = null;
  private unitViews = new Map<number, UnitView>();
  private ship: ReturnType<typeof createPirateShip>;
  private shipR = 140;
  private shipAngle = 0;
  private shots: Shot[] = [];
  private npcs: Character[] = [];
  private arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 4).rotateX(Math.PI / 2);
  private ballGeo = new THREE.SphereGeometry(0.22, 10, 8);
  private plazaY = 0;
  private focus: THREE.Vector3 | null = null;
  private robot = createRobot();
  private robotBusy = 0;
  private robotPrev = new THREE.Vector2();
  private robotWalk = 0;
  private lasers: { mesh: THREE.Mesh; t: number }[] = [];
  private lightPools: THREE.InstancedMesh;
  private lightPoolMat: THREE.MeshBasicMaterial;
  private lampSpots: THREE.Vector3[] = [];
  private lampSig = '';
  private rangeMesh: THREE.Mesh;
  private shakeAmt = 0;
  private shakeOff = new THREE.Vector3();
  private butterfly = createGoldenButterfly();
  private butterflyGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: sparkleTexture(),
      color: 0xffd34d,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  private rainbow = createRainbow();
  private starViews = new Map<string, { sprite: THREE.Sprite; t: number }>();
  private starMat = new THREE.SpriteMaterial({
    map: sparkleTexture(),
    color: 0xfff0a0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  /** 화면 흔들기 (대포·레벨업·선장 등장). */
  shake(amount: number): void {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  /** 까마귀 모드 카메라를 (x, z) 쪽으로 부드럽게 옮긴다. */
  focusOn(x: number, z: number): void {
    if (this.mode === 'crow') this.focus = new THREE.Vector3(x, 0, z);
  }
  private colliders: { x: number; z: number; r: number }[] = [];

  constructor(container: HTMLElement, icons: IconSet) {
    this.icons = icons;
    this.container = container;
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
    // 그림자는 몇 프레임에 한 번만 다시 그린다 (해는 천천히 움직인다)
    this.renderer.shadowMap.autoUpdate = false;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / container.clientHeight,
      0.5,
      700,
    );
    this.camera.position.set(0, 24, 26);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 85;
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
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.15;
    pmrem.dispose();
    window.addEventListener('resize', () => this.resize());

    // 빛 (점광원 없음: 가로등·창문은 발광 재질 + 블룸)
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
    this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog(0xcfeefc, 90, 260);

    this.sky = createSky();
    this.scene.add(this.sky.mesh);
    this.scene.add(createTerrain());
    this.water = createWater();
    this.scene.add(this.water.mesh);

    this.basePool = new InstancePool(this.scene);
    this.cropPool = new BatchPool(this.scene);
    this.fencePool = new InstancePool(this.scene);
    this.decorPool = new InstancePool(this.scene);
    this.buildPool = new BatchPool(this.scene);
    this.signPool = new InstancePool(this.scene);
    this.scene.add(this.coinSprites);
    this.coinMat = new THREE.SpriteMaterial({
      map: bubbleTexture(this.icons.canvas.get('coin'), 0, 'rgba(255,246,220,0)'),
    });

    // 풀잎 (타일마다 BLADES개, 인스턴싱 1번)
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
    seasonal(bladeMat, GROUND);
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
        root.matrixAutoUpdate = false;
        root.updateMatrix();
        this.scene.add(root);
        this.tiles.push({
          root,
          baseKey: '',
          cropKey: '',
          pop: 0,
          building: null,
          buildingDyn: null,
          buildingUid: null,
          buildingType: null,
          bubble: null,
          bubbleSig: '',
          grassSig: '',
          bug: null,
          halo: null,
          ready: false,
        });
      }
    }

    // 수확 가능 반짝이: 점 하나씩 (드로우콜 1번)
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GRID * GRID * 3), 3));
    sg.setDrawRange(0, 0);
    this.sparkles = new THREE.Points(
      sg,
      new THREE.PointsMaterial({
        size: 1.1,
        map: sparkleTexture(),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.sparkles.frustumCulled = false;
    this.scene.add(this.sparkles);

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

    const chimney = this.addDecor();
    this.life = new Life(this.scene, chimney);
    this.fx = new Fx(this.scene);

    this.hero = createCharacter('hero', 4);
    this.hero.group.traverse((o) => (o.castShadow = true));
    this.scene.add(this.hero.group);
    this.ship = createPirateShip();
    this.ship.group.visible = false;
    this.scene.add(this.ship.group);
    this.robot.group.visible = false;
    this.robot.group.scale.setScalar(1.25);
    this.robot.group.traverse((o) => (o.castShadow = true));
    this.scene.add(this.robot.group);
    this.butterfly.group.scale.setScalar(1.7);
    this.butterfly.group.add(this.butterflyGlow);
    this.butterflyGlow.scale.setScalar(1.6);
    this.butterfly.group.visible = false;
    this.scene.add(this.butterfly.group);
    // 농장 북쪽에서 떠올라 농장 위로 비스듬히 걸친다 (내려다보는 시점에서도 보이게)
    this.rainbow.position.set(0, -3, -26);
    this.rainbow.rotation.x = 1.15;
    this.rainbow.scale.set(0.85, 0.85, 0.13);
    this.rainbow.visible = false;
    this.scene.add(this.rainbow);
    this.addMarket();

    // 가로등 불빛 웅덩이: 땅에 깔리는 따뜻한 빛 (실제 조명 대신, 드로우콜 1번)
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,196,120,0.75)');
      gr.addColorStop(0.5, 'rgba(255,170,90,0.3)');
      gr.addColorStop(1, 'rgba(255,150,70,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 128, 128);
    }
    this.lightPoolMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
      fog: false,
    });
    this.lightPools = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(TILE * 5.4, TILE * 5.4).rotateX(-Math.PI / 2),
      this.lightPoolMat,
      256,
    );
    this.lightPools.count = 0;
    this.lightPools.frustumCulled = false;
    // 반투명 스프라이트(동전·말풍선)보다 먼저 그려야 네모난 테두리가 안 생긴다
    this.lightPools.renderOrder = -2;
    this.scene.add(this.lightPools);
    this.rangeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffe36b,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
    );
    this.rangeMesh.renderOrder = -1;
    this.rangeMesh.visible = false;
    this.scene.add(this.rangeMesh);

    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.post.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.post.resize(w, h);
  }

  // ---------------- 품질 ----------------

  setQuality(q: Quality): void {
    if (q === this.quality && this.frame > 0) return;
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(
      q === 'high' ? Math.min(dpr, 2) : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 0.85),
    );
    this.post.setQuality(q);
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.grass.visible = q !== 'low';
    this.sun.castShadow = q !== 'low';
    this.resize();
    this.renderer.shadowMap.needsUpdate = true;
    this.onQualityChange?.(q);
  }

  /** 프레임 시간을 보고 품질을 자동으로 낮추거나 올린다. */
  private autoTune(dt: number): void {
    this.frameEma = this.frameEma * 0.95 + dt * 0.05;
    this.fps = Math.round(1 / Math.max(1e-3, this.frameEma));
    if (!this.autoQuality || this.elapsed < 4) return;
    if (this.frameEma > 1 / 40) {
      this.slowTime += dt;
      this.fastTime = 0;
    } else if (this.frameEma < 1 / 70) {
      this.fastTime += dt;
      this.slowTime = 0;
    } else {
      this.slowTime = Math.max(0, this.slowTime - dt);
      this.fastTime = Math.max(0, this.fastTime - dt);
    }
    if (this.slowTime > 2.5 && this.quality !== 'low') {
      this.slowTime = 0;
      this.lastDowngrade = this.elapsed;
      this.setQuality(this.quality === 'high' ? 'medium' : 'low');
    } else if (
      this.fastTime > 8 &&
      this.quality !== 'high' &&
      this.elapsed - this.lastDowngrade > 30
    ) {
      this.fastTime = 0;
      this.setQuality(this.quality === 'low' ? 'medium' : 'high');
    }
  }

  resetCamera(): void {
    this.camera.position.set(0, 24, 26);
    this.controls.target.set(0, 0, 1);
  }

  /** 지금 장면의 드로우콜 수 (디버그·측정용). */
  drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  // ---------------- 정적 장식 ----------------

  private addStatic(
    obj: THREE.Object3D,
    x: number,
    z: number,
    rot = 0,
    scale = 1,
    key?: string,
  ): void {
    const parts = key ? cachedParts(key, () => obj) : bake(obj).parts;
    this.decorPool.set(
      `d${this.decorCount++}`,
      parts,
      composeAt(tmpV.set(x, heightAt(x, z), z), rot, scale, scale),
    );
  }
  private decorCount = 0;

  private addDecor(): THREE.Vector3 {
    const house = createFarmhouse();
    const hx = -3;
    const hz = -HALF - 6.5;
    this.addStatic(house.group, hx, hz);
    const chimney = house.chimney.clone().add(new THREE.Vector3(hx, heightAt(hx, hz), hz));

    const path = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const z = 3.8 + i * 0.75;
      path.add(
        mesh(
          new THREE.CylinderGeometry(0.32, 0.34, 0.08, 7),
          mat(0xc9c2b0),
          i % 2 ? 0.25 : -0.25,
          heightAt(hx, hz + z) - heightAt(hx, hz) + 0.03,
          z,
        ),
      );
    }
    this.addStatic(path, hx, hz);
    this.addStatic(createWell(), hx + 6.5, hz + 1.5);
    for (const [x, z, r] of [
      [hx - 5, hz + 1.5, 0.3],
      [hx - 5.6, hz + 2.6, 1.2],
      [hx - 4.2, hz + 2.9, 2.1],
    ])
      this.addStatic(createHay(), x, z, r, 1, 'hay');

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this.addStatic(
        createRock(1, i % 6),
        POND.x + Math.cos(a) * POND.rx * 0.82,
        POND.z + Math.sin(a) * POND.rz * 0.82,
        a,
        0.5 + (i % 3) * 0.15,
        `rock${i % 6}`,
      );
    }
    const lilies = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const pad = mesh(
        new THREE.CircleGeometry(0.35, 10, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2),
        mat(0x4f9a3c),
        Math.cos(i * 1.4) * 2,
        0,
        Math.sin(i * 1.4) * 1.4,
      );
      lilies.add(pad);
      if (i % 2 === 0)
        lilies.add(
          mesh(
            new THREE.SphereGeometry(0.1, 8, 6),
            mat(0xffb3cf),
            pad.position.x,
            0.08,
            pad.position.z,
          ),
        );
    }
    this.decorPool.set(
      'lilies',
      bake(lilies).parts,
      composeAt(tmpV.set(POND.x, SEA_LEVEL + 0.02, POND.z)),
    );

    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const avoid = (x: number, z: number) =>
      Math.hypot(x - hx, z - hz) < 6.5 ||
      Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 2.5 ||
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
      if (k < 0.5) {
        const v = Math.floor(rnd() * 4);
        this.addStatic(createTree(v, 1), x, z, rnd() * 6, 0.85 + rnd() * 0.7, `tree${v}`);
      } else if (k < 0.8) {
        const v = Math.floor(rnd() * 6);
        this.addStatic(createBush(v), x, z, rnd() * 6, 1, `bush${v}`);
      } else {
        const v = i % 6;
        this.addStatic(createRock(1, v), x, z, rnd() * 6, 0.5 + rnd() * 0.8, `rock${v}`);
      }
    }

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
    flowers.frustumCulled = false;
    this.scene.add(flowers);

    for (const [x, z] of [
      [-HALF - 1.4, -HALF - 1.4],
      [HALF + 1.4, -HALF - 1.4],
      [-HALF - 1.4, HALF + 1.4],
      [HALF + 1.4, HALF + 1.4],
      [-2.2, HALF + 1.5],
      [2.2, HALF + 1.5],
      [hx + 2.2, hz + 4],
    ]) {
      this.addStatic(createLamp().group, x, z, 0, 1, 'lamp');
      this.lampSpots.push(new THREE.Vector3(x, heightAt(x, z) + 0.06, z));
      const halo = new THREE.Sprite(this.haloMat);
      halo.position.set(x, heightAt(x, z) + 2.05, z);
      halo.scale.setScalar(2.2);
      this.scene.add(halo);
      this.sceneHalos.push(halo);
    }

    // 구름: 구름 하나 = 메시 하나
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
      const merged = new THREE.Mesh(bake(c).parts[0].geo, cm);
      merged.position.set(-90 + i * 22, 20 + rnd() * 8, -50 + rnd() * 80);
      merged.userData.speed = 0.5 + rnd() * 0.6;
      this.clouds.push(merged);
      this.scene.add(merged);
    }
    return chimney;
  }

  // ---------------- 시장 광장 ----------------

  private addMarket(): void {
    const y = heightAt(PLAZA.x, PLAZA.z);
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(PLAZA.r, PLAZA.r + 0.3, 0.6, 28),
      mat(0xd9cdb2),
    );
    ground.position.set(PLAZA.x, y - 0.22, PLAZA.z);
    ground.receiveShadow = true;
    this.decorPool.set(
      'plaza',
      bake(ground).parts,
      composeAt(tmpV.set(PLAZA.x, y - 0.22, PLAZA.z)),
    );
    ground.geometry.dispose();
    const stalls: [number, number, number, number[]][] = [
      [-3.6, -2.2, 0xd8434a, [0xe2382c, 0xf07f1e, 0xf2cd66]],
      [3.6, -2.2, 0x3f6fb5, [0x6b2a7a, 0x3d4fb5, 0xe22b36]],
      [0, 3.8, 0x5f8f3e, [0xf6ead8, 0xc9853b, 0xf28a1d]],
    ];
    stalls.forEach(([dx, dz, c, goods], i) => {
      const rot = Math.atan2(-dx, -dz);
      this.colliders.push({ x: PLAZA.x + dx, z: PLAZA.z + dz, r: 1.1 });
      this.decorPool.set(
        `stall${i}`,
        bake(createStall(c, goods)).parts,
        composeAt(tmpV.set(PLAZA.x + dx, y + 0.08, PLAZA.z + dz), rot),
      );
      const npc = createCharacter('villager', [0, 2, 5][i]);
      npc.group.position.set(PLAZA.x + dx * 1.22, y + 0.08, PLAZA.z + dz * 1.22);
      npc.group.rotation.y = rot;
      npc.group.traverse((o) => (o.castShadow = true));
      this.scene.add(npc.group);
      this.npcs.push(npc);
    });
    // 광장 가운데 우물 겸 분수
    this.addStatic(createWell(), PLAZA.x, PLAZA.z, 0.4, 0.9);
    // 안내 표지판
    const sign = new THREE.Group();
    sign.add(mesh(new THREE.BoxGeometry(0.1, 1.2, 0.1), mat(0x8a5a32), 0, 0.6, 0));
    sign.add(mesh(new THREE.BoxGeometry(1.3, 0.45, 0.08), mat(0xe9cf8e), 0, 1.15, 0));
    sign.add(mesh(new THREE.BoxGeometry(1.1, 0.08, 0.09), mat(0xd8434a), 0, 1.15, 0));
    this.addStatic(sign, PLAZA.x + 3, PLAZA.z - PLAZA.r - 0.3, -0.5);
  }

  // ---------------- 걷기 모드 ----------------

  setMode(m: ViewMode): void {
    this.mode = m;
    if (m === 'walk') {
      this.controls.minDistance = 4;
      this.controls.maxDistance = 26;
      const off = new THREE.Vector3(0, 7, 9);
      this.controls.target.set(this.heroPos.x, this.heroPos.y + 1, this.heroPos.z);
      this.camera.position.copy(this.controls.target).add(off);
    } else {
      this.controls.minDistance = 12;
      this.controls.maxDistance = 85;
      this.resetCamera();
    }
  }

  private blocked(x: number, z: number): boolean {
    if (heightAt(x, z) < SEA_LEVEL + 0.25 && !(Math.abs(x) < HALF && Math.abs(z) < HALF))
      return true;
    if (Math.hypot((x - HOUSE.x) / 1.3, z - HOUSE.z) < 2.6) return true;
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < 0.9) return true;
    for (const c of this.colliders) if (Math.hypot(x - c.x, z - c.z) < c.r) return true;
    const s = this.state;
    if (s) {
      const tx = Math.floor(x / TILE + GRID / 2);
      const tz = Math.floor(z / TILE + GRID / 2);
      const uid =
        tx >= 0 && tz >= 0 && tx < GRID && tz < GRID ? s.tiles[tz * GRID + tx].building : null;
      // 돌길은 밟고 지나갈 수 있다
      if (uid && s.buildings.find((b) => b.uid === uid)?.type !== 'path') {
        const c = tileCenter(tx, tz);
        if (Math.abs(x - c.x) < 0.85 && Math.abs(z - c.z) < 0.85) return true;
      }
    }
    return false;
  }

  private moveHero(dt: number, dir: THREE.Vector3): void {
    const moving = dir.lengthSq() > 0;
    this.heroWalk += ((moving ? 1 : 0) - this.heroWalk) * Math.min(1, dt * 10);
    if (moving) {
      dir.normalize();
      const sp = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 9 : 5.5) * dt;
      const nx = this.heroPos.x + dir.x * sp;
      const nz = this.heroPos.z + dir.z * sp;
      if (!this.blocked(nx, this.heroPos.z)) this.heroPos.x = nx;
      if (!this.blocked(this.heroPos.x, nz)) this.heroPos.z = nz;
      const yaw = Math.atan2(dir.x, dir.z);
      let d = yaw - this.heroYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heroYaw += d * Math.min(1, dt * 12);
    }
    this.heroPos.y =
      Math.hypot(this.heroPos.x - PLAZA.x, this.heroPos.z - PLAZA.z) < PLAZA.r + 0.2
        ? this.plazaY
        : groundY(this.heroPos.x, this.heroPos.z);
  }

  /** 칼 휘두르기. 쿨다운 중이면 null, 아니면 칼끝 위치. */
  heroSwing(): { x: number; z: number } | null {
    if (this.swingCd > 0) return null;
    this.swingCd = 0.42;
    this.swingT = 0.001;
    return {
      x: this.heroPos.x + Math.sin(this.heroYaw) * 1.1,
      z: this.heroPos.z + Math.cos(this.heroYaw) * 1.1,
    };
  }

  /** 주인공이 지금 서 있는 곳. */
  heroPlace(): 'market' | 'farm' | 'wild' {
    const p = this.heroPos;
    if (Math.hypot(p.x - PLAZA.x, p.z - PLAZA.z) < PLAZA.r + 1) return 'market';
    if (Math.abs(p.x) < HALF && Math.abs(p.z) < HALF) return 'farm';
    return 'wild';
  }

  /** 주인공 앞 칸 (걷기 모드에서 F로 상호작용). */
  heroTile(): { x: number; z: number } | null {
    const x = Math.floor((this.heroPos.x + Math.sin(this.heroYaw) * 1.2) / TILE + GRID / 2);
    const z = Math.floor((this.heroPos.z + Math.cos(this.heroYaw) * 1.2) / TILE + GRID / 2);
    return x >= 0 && z >= 0 && x < GRID && z < GRID ? { x, z } : null;
  }

  // ---------------- 해적 · 병사 ----------------

  private makeBar(): { bar: THREE.Group; fill: THREE.Mesh } {
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.12),
      new THREE.MeshBasicMaterial({
        color: 0x2a1f18,
        depthTest: false,
        transparent: true,
        opacity: 0.8,
      }),
    );
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.07).translate(0.42, 0, 0),
      new THREE.MeshBasicMaterial({ color: 0xe24a3b, depthTest: false }),
    );
    fill.position.set(-0.42, 0, 0.001);
    bg.renderOrder = 11;
    fill.renderOrder = 12;
    bar.add(bg, fill);
    bar.position.y = 1.95;
    return { bar, fill };
  }

  private syncArmy(s: GameState, dt: number): void {
    const live = new Set<number>();
    for (const u of s.army.units) {
      live.add(u.id);
      let v = this.unitViews.get(u.id);
      if (!v) {
        const char = createCharacter(u.boss ? 'captain' : u.side, u.id % 6);
        if (u.boss) {
          char.group.scale.setScalar(1.55);
          this.shake(0.5);
        }
        char.group.position.set(u.x, groundY(u.x, u.z), u.z);
        char.group.traverse((o) => (o.castShadow = true));
        const { bar, fill } = this.makeBar();
        (fill.material as THREE.MeshBasicMaterial).color.setHex(
          u.side === 'pirate' ? 0xe24a3b : 0x4aa3e2,
        );
        char.group.add(bar);
        this.scene.add(char.group);
        v = { char, bar, fill, walk: 0, swing: 0, lastHp: u.hp, hit: 0 };
        this.unitViews.set(u.id, v);
      }
      this.placeUnit(v, u, dt);
    }
    for (const [id, v] of this.unitViews) {
      if (live.has(id)) continue;
      this.scene.remove(v.char.group);
      this.unitViews.delete(id);
    }
  }

  private placeUnit(v: UnitView, u: Unit, dt: number): void {
    const g = v.char.group;
    const dx = u.x - g.position.x;
    const dz = u.z - g.position.z;
    const moving = Math.hypot(dx, dz) > 0.02;
    g.position.x += dx * Math.min(1, dt * 12);
    g.position.z += dz * Math.min(1, dt * 12);
    g.position.y = groundY(g.position.x, g.position.z);
    if (moving) g.rotation.y = Math.atan2(dx, dz);
    v.walk += ((moving ? 1 : 0) - v.walk) * Math.min(1, dt * 8);
    if (u.hp < v.lastHp) v.hit = 0.22;
    if (u.hp < v.lastHp || (u.state === 'siege' && u.cd > 0.9)) v.swing = 0.001;
    // 맞으면 찌그러졌다 펴진다
    v.hit = Math.max(0, v.hit - dt);
    const base = u.boss ? 1.55 : 1;
    const k = Math.sin((v.hit / 0.22) * Math.PI) * 0.25;
    g.scale.set(base * (1 + k), base * (1 - k * 0.8), base * (1 + k));
    v.lastHp = u.hp;
    if (v.swing > 0) v.swing = v.swing + dt * 3 > 1 ? 0 : v.swing + dt * 3;
    v.char.animate(this.elapsed + u.id, v.walk, v.swing);
    v.fill.scale.x = Math.max(0.001, u.hp / u.max);
    v.bar.visible = u.hp < u.max;
    // 체력 막대는 늘 카메라를 본다
    v.bar.quaternion.copy(g.quaternion).invert().multiply(this.camera.quaternion);
  }

  private animateShip(s: GameState, dt: number): void {
    const r = s.army.raid;
    const sh = this.ship.group;
    if (r) {
      this.shipAngle = r.angle;
      const dock = Math.hypot(r.lx, r.lz) + SHIP_OFFSET;
      const target = r.phase === 'coming' ? dock + (r.t / RAID_WARN) * 45 : dock;
      if (!sh.visible) this.shipR = target + 10;
      this.shipR += (target - this.shipR) * Math.min(1, dt * 2);
      sh.visible = true;
    } else if (sh.visible) {
      this.shipR += dt * 9;
      if (this.shipR > 130) sh.visible = false;
    }
    if (!sh.visible) return;
    const a = this.shipAngle;
    sh.position.set(
      Math.cos(a) * this.shipR,
      SEA_LEVEL - 0.35 + Math.sin(this.elapsed * 1.3) * 0.12,
      Math.sin(a) * this.shipR,
    );
    const leaving = !r;
    sh.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)) + (leaving ? Math.PI : 0);
    sh.rotation.z = Math.sin(this.elapsed * 0.9) * 0.04;
    this.ship.sail.scale.z = 1 + Math.sin(this.elapsed * 2) * 0.1;
  }

  /** 화살 · 대포알. */
  effectShot(fx: number, fz: number, tx: number, tz: number, cannon: boolean): void {
    const from = new THREE.Vector3(fx, cannon ? 0.9 : 2.6, fz);
    const to = new THREE.Vector3(tx, groundY(tx, tz) + 0.9, tz);
    const obj = cannon
      ? new THREE.Mesh(this.ballGeo, mat(0x2a2d31))
      : new THREE.Mesh(this.arrowGeo, mat(0x6b4426));
    obj.position.copy(from);
    this.scene.add(obj);
    this.shots.push({ obj, from, to, t: 0, dur: cannon ? 0.9 : 0.35, cannon });
    if (cannon) this.fx.dust(from.clone().setY(1), 0xdedede, 6);
  }

  effectDown(x: number, z: number, side: 'pirate' | 'soldier'): void {
    const p = new THREE.Vector3(x, groundY(x, z) + 0.3, z);
    this.fx.dust(p, side === 'pirate' ? 0x5a4a3a : 0x8fb8e8, 14);
    if (side === 'pirate') this.fx.harvest(p, 0xffd34d);
  }

  effectHit(x: number, z: number): void {
    this.fx.dust(new THREE.Vector3(x, groundY(x, z) + 0.5, z), 0xd9c7a8, 6);
  }

  private animateShots(dt: number): void {
    for (const sh of this.shots) {
      sh.t += dt / sh.dur;
      const k = Math.min(1, sh.t);
      const prev = sh.obj.position.clone();
      sh.obj.position.lerpVectors(sh.from, sh.to, k);
      sh.obj.position.y += Math.sin(k * Math.PI) * (sh.cannon ? 4 : 1.2);
      if (!sh.cannon) sh.obj.lookAt(sh.obj.position.clone().add(sh.obj.position.clone().sub(prev)));
      if (k >= 1) {
        this.scene.remove(sh.obj);
        if (sh.cannon) {
          this.fx.dust(sh.to, 0x3a3530, 18);
          this.fx.dust(sh.to, 0xffb347, 8);
        }
      }
    }
    this.shots = this.shots.filter((sh) => sh.t < 1);
  }

  /** 클릭한 곳 근처의 해적 (까마귀 모드에서 쪼기). */
  pickPirate(clientX: number, clientY: number): { x: number; z: number } | null {
    const s = this.state;
    if (!s?.army.units.length) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    let best: { x: number; z: number } | null = null;
    let bd = 1.4;
    for (const u of s.army.units) {
      if (u.side !== 'pirate') continue;
      const d = this.raycaster.ray.distanceToPoint(
        new THREE.Vector3(u.x, groundY(u.x, u.z) + 0.9, u.z),
      );
      if (d < bd) {
        bd = d;
        best = { x: u.x, z: u.z };
      }
    }
    return best;
  }

  // ---------------- 자동 농사 로봇 ----------------

  /** 로봇 위치를 매 프레임 알려 준다. visible=false면 숨긴다. */
  setRobot(visible: boolean, x = 0, z = 0): void {
    const g = this.robot.group;
    g.visible = visible;
    if (!visible) return;
    const dx = x - this.robotPrev.x;
    const dz = z - this.robotPrev.y;
    const moving = Math.hypot(dx, dz) > 0.01;
    this.robotWalk += ((moving ? 1 : 0) - this.robotWalk) * 0.2;
    if (moving) {
      const yaw = Math.atan2(dx, dz);
      let d = yaw - g.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      g.rotation.y += d * 0.25;
    }
    this.robotPrev.set(x, z);
    g.position.set(x, groundY(x, z) + 0.05, z);
  }

  /** 로봇이 일할 때 (팔을 휘젓는다). */
  robotWork(): void {
    this.robotBusy = 0.35;
  }

  /** 로봇 레이저. */
  effectLaser(tx: number, tz: number): void {
    const from = this.robot.group.position.clone().add(new THREE.Vector3(0, 1.3, 0));
    const to = new THREE.Vector3(tx, groundY(tx, tz) + 0.9, tz);
    const len = from.distanceTo(to);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, len, 6).rotateX(Math.PI / 2).translate(0, 0, len / 2),
      new THREE.MeshBasicMaterial({
        color: 0x7ff0ff,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );
    beam.position.copy(from);
    beam.lookAt(to);
    this.scene.add(beam);
    this.lasers.push({ mesh: beam, t: 0.22 });
    this.fx.dust(to, 0x7ff0ff, 8);
    this.robotWork();
  }

  private animateRobot(dt: number): void {
    this.robotBusy = Math.max(0, this.robotBusy - dt);
    if (this.robot.group.visible)
      this.robot.animate(this.elapsed, this.robotWalk, this.robotBusy > 0);
    for (const l of this.lasers) {
      l.t -= dt;
      (l.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, l.t / 0.22);
      if (l.t <= 0) {
        this.scene.remove(l.mesh);
        l.mesh.geometry.dispose();
      }
    }
    this.lasers = this.lasers.filter((l) => l.t > 0);
  }

  // ---------------- 가로등 불빛 ----------------

  private syncLightPools(s: GameState): void {
    const lamps = s.buildings.filter((b) => b.type === 'lamp');
    const sig = lamps.map((b) => `${b.x},${b.z}`).join(';');
    if (sig === this.lampSig && this.lightPools.count) return;
    this.lampSig = sig;
    const spots = [...this.lampSpots, ...lamps.map((b) => tileCenter(b.x, b.z).setY(0.07))];
    const m = new THREE.Matrix4();
    spots
      .slice(0, 256)
      .forEach((p, i) => this.lightPools.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    this.lightPools.count = Math.min(256, spots.length);
    this.lightPools.instanceMatrix.needsUpdate = true;
  }

  /** 영향 범위 미리 보기 (가로등·스프링클러·허수아비 등). r = 0이면 숨김. */
  showRange(x: number, z: number, r: number): void {
    if (!r) {
      this.rangeMesh.visible = false;
      return;
    }
    const c = tileCenter(x, z);
    const size = (r * 2 + 1) * TILE;
    this.rangeMesh.position.set(c.x, 0.08, c.z);
    this.rangeMesh.scale.set(size, 1, size);
    this.rangeMesh.visible = true;
  }

  // ---------------- 돌발 이벤트 ----------------

  private animateFun(s: GameState, dt: number): void {
    // 황금 나비
    const p = butterflyPos(s);
    const bf = this.butterfly.group;
    bf.visible = !!p;
    if (p) {
      const prev = bf.position.clone();
      bf.position.set(p.x, p.y, p.z);
      const d = bf.position.clone().sub(prev);
      if (d.lengthSq() > 1e-6) bf.rotation.y = Math.atan2(d.x, d.z);
      const f = Math.sin(this.elapsed * 22) * 0.9;
      this.butterfly.wings[0].rotation.z = f;
      this.butterfly.wings[1].rotation.z = -f;
      this.butterflyGlow.material.opacity = 0.6 + Math.sin(this.elapsed * 6) * 0.3;
    }
    // 무지개
    const rb = s.fun.active?.type === 'rainbow';
    const m = this.rainbow.material as THREE.MeshBasicMaterial;
    m.opacity += ((rb ? 0.45 : 0) - m.opacity) * Math.min(1, dt * 1.5);
    this.rainbow.visible = m.opacity > 0.01;
    // 떨어지는 별
    const live = new Set<string>();
    for (const st of s.fun.stars) {
      const key = `${st.x},${st.z}`;
      live.add(key);
      let v = this.starViews.get(key);
      if (!v) {
        v = { sprite: new THREE.Sprite(this.starMat), t: 0 };
        v.sprite.renderOrder = 9;
        this.scene.add(v.sprite);
        this.starViews.set(key, v);
      }
      v.t += dt;
      const c = tileCenter(st.x, st.z);
      const fall = Math.min(1, v.t / 0.7);
      v.sprite.position.set(
        c.x + (1 - fall) * 6,
        fall < 1 ? 14 * (1 - fall) + 0.9 : 0.9 + Math.sin(this.elapsed * 4 + st.x) * 0.15,
        c.z - (1 - fall) * 4,
      );
      v.sprite.scale.setScalar(fall < 1 ? 1.2 : 1.1 + Math.sin(this.elapsed * 8 + st.z) * 0.25);
      if (fall >= 1 && v.t < 0.8) this.fx.dust(new THREE.Vector3(c.x, 0.3, c.z), 0xfff0a0, 8);
    }
    for (const [key, v] of this.starViews) {
      if (live.has(key)) continue;
      this.scene.remove(v.sprite);
      this.starViews.delete(key);
    }
  }

  /** 클릭 위치 근처에 황금 나비가 있는가 (화면 픽셀 기준). */
  hitButterfly(clientX: number, clientY: number): boolean {
    if (!this.butterfly.group.visible) return false;
    const v = this.butterfly.group.position.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    const sx = r.left + (v.x * 0.5 + 0.5) * r.width;
    const sy = r.top + (-v.y * 0.5 + 0.5) * r.height;
    return Math.hypot(sx - clientX, sy - clientY) < 55;
  }

  effectCatch(x: number, z: number, y = 1): void {
    const p = new THREE.Vector3(x, y, z);
    this.fx.harvest(p, 0xffd34d);
    this.fx.harvest(p, 0xfff2a0);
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
      q.setFromAxisAngle(UP, r1 * 6.28);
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

  private baseParts(key: string): Part[] {
    return cachedParts(`base:${key}`, () => {
      if (key.startsWith('soil')) return createSoilBed(key[4] === '1', key[5] === '1');
      const g = new THREE.Group();
      const m = new THREE.Mesh(
        grassTop,
        this.grassMats[key === 'locked' ? 2 : key === 'grass0' ? 0 : 1],
      );
      m.receiveShadow = true;
      g.add(m);
      return g;
    });
  }

  private cropMatrix(i: number, pop: number): THREE.Matrix4 {
    const x = i % GRID;
    const z = Math.floor(i / GRID);
    const k = Math.sin(pop * 10) * pop;
    return composeAt(
      tileCenter(x, z),
      ((i * 7) % 4) * (Math.PI / 2),
      1 + k * 0.22,
      1 - k * 0.18,
      1 + k * 0.22,
    );
  }

  private buildingMatrix(i: number, pop: number): THREE.Matrix4 {
    const k = Math.sin(pop * 10) * pop;
    return composeAt(
      tileCenter(i % GRID, Math.floor(i / GRID)),
      0,
      1 + k * 0.22,
      1 - k * 0.18,
      1 + k * 0.22,
    );
  }

  sync(s: GameState): void {
    this.state = s;
    const night = isNight(s);
    const byUid = new Map<number, Building>();
    for (const b of s.buildings) byUid.set(b.uid, b);
    const sparkleTiles: number[] = [];

    for (let i = 0; i < this.tiles.length; i++) {
      const t = s.tiles[i];
      const v = this.tiles[i];
      const x = i % GRID;
      const z = Math.floor(i / GRID);

      // 바닥 (풀밭 · 밭)
      const wet = !!t.crop?.watered;
      const baseKey = !t.owned
        ? 'locked'
        : t.soil
          ? `soil${wet ? 1 : 0}${t.fert ? 1 : 0}`
          : t.building
            ? 'grass1'
            : `grass${(x + z) % 2}`;
      if (baseKey !== v.baseKey) {
        v.baseKey = baseKey;
        const c = tileCenter(x, z);
        if (!t.owned) c.y = -0.12;
        this.basePool.set(`b${i}`, this.baseParts(baseKey), composeAt(c));
      }
      const grassSig = !t.owned ? 'wild' : !t.soil && !t.building ? 'short' : 'none';
      if (grassSig !== v.grassSig) {
        v.grassSig = grassSig;
        this.setGrass(i, grassSig === 'wild' ? 0.85 : grassSig === 'short' ? 0.4 : 0);
      }

      // 작물
      const withered = !!t.crop?.withered;
      const stage =
        t.crop && !withered
          ? t.crop.growth >= 1
            ? 3
            : Math.min(2, Math.floor(t.crop.growth * 3))
          : -1;
      const variant = i % CROP_VARIANTS;
      const cropKey = t.crop
        ? withered
          ? `dead${variant}`
          : `${t.crop.id}${stage}v${variant}`
        : '';
      if (cropKey !== v.cropKey) {
        const had = v.cropKey !== '';
        v.cropKey = cropKey;
        if (!t.crop) this.cropPool.remove(`c${i}`);
        else {
          const crop = t.crop;
          const parts = cachedParts(`crop:${cropKey}`, () =>
            withered ? createWithered(variant) : createCrop(crop.id, stage, variant * 17 + 3),
          );
          v.pop = had ? 0.45 : 0.6;
          this.cropPool.set(`c${i}`, parts, this.cropMatrix(i, v.pop));
        }
      }
      if (stage === 3) sparkleTiles.push(i);

      const hasBug = !!t.crop?.bug;
      if (hasBug && !v.bug) {
        v.bug = createBug();
        v.bug.position.set(0.25, 0.35, 0.2);
        v.root.add(v.bug);
        v.root.matrixAutoUpdate = true;
      } else if (!hasBug && v.bug) {
        v.root.remove(v.bug);
        v.bug = null;
      }

      // 건물: 정적 부분은 풀로, 움직이는 부분만 개별 오브젝트로
      if (t.building !== v.buildingUid) {
        if (v.buildingDyn) v.root.remove(v.buildingDyn);
        if (v.halo) v.root.remove(v.halo);
        v.building = null;
        v.buildingDyn = null;
        v.halo = null;
        v.buildingUid = t.building;
        v.buildingType = null;
        this.buildPool.remove(`k${i}`);
        const b = t.building ? byUid.get(t.building) : undefined;
        if (b) {
          const model = createBuilding(b.type);
          const dynParts = splitDynamic(model.group);
          const parts = cachedParts(`bld:${b.type}`, () => createBuilding(b.type).group);
          v.pop = 0.9;
          this.buildPool.set(`k${i}`, parts, this.buildingMatrix(i, v.pop));
          const g = new THREE.Group();
          for (const d of dynParts) g.add(d);
          // 작은 움직이는 조각(벌·물방울·연기 등)은 그림자를 만들지 않는다
          g.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.geometry.computeBoundingSphere();
            const r =
              (m.geometry.boundingSphere?.radius ?? 0) * Math.max(m.scale.x, m.scale.y, m.scale.z);
            if (r < 0.3 || (m as unknown as THREE.InstancedMesh).isInstancedMesh)
              m.castShadow = false;
          });
          v.root.add(g);
          v.root.matrixAutoUpdate = true;
          v.building = model;
          v.buildingDyn = g;
          v.buildingType = b.type;
          if (b.type === 'lamp') {
            v.halo = new THREE.Sprite(this.haloMat);
            v.halo.position.y = 2.05;
            v.halo.scale.setScalar(2.2);
            v.root.add(v.halo);
          }
        }
      }
      const b = t.building ? byUid.get(t.building) : undefined;
      const count = b ? storedCount(b) : 0;
      const out = b && count > 0 ? (Object.keys(b.out)[0] as ItemId) : null;
      const bubbleSig = b && out ? `${out}${count}` : '';
      if (bubbleSig !== v.bubbleSig) {
        v.bubbleSig = bubbleSig;
        if (v.bubble) v.root.remove(v.bubble);
        v.bubble = null;
        if (b && out) {
          v.bubble = new THREE.Sprite(this.bubbleMaterial(out, count));
          v.bubble.renderOrder = 10;
          v.bubble.scale.set(1.15, 1.3, 1);
          v.bubble.userData.height = BUBBLE_HEIGHT[b.type] ?? 2.1;
          v.root.add(v.bubble);
          v.root.matrixAutoUpdate = true;
        }
      }
      if (v.building && b) v.building.animate(this.elapsed, this.lastDt, b.working, night);
    }
    this.sparkleTiles = sparkleTiles;

    const ownSig = s.tiles.map((t) => (t.owned ? 1 : 0)).join('');
    if (ownSig !== this.ownSig) {
      this.ownSig = ownSig;
      this.rebuildFences(s);
      this.rebuildSaleSigns(s);
    }
    this.syncCrows(s);
    this.updateDayNight(s);
  }

  // ---------------- 까마귀 ----------------
  private crowViews = new Map<
    string,
    { group: THREE.Group; wings: THREE.Mesh[]; t: number; leaving: number }
  >();

  private syncCrows(s: GameState): void {
    const live = new Set(s.crows.map((c) => `${c.x},${c.z}`));
    for (const c of s.crows) {
      const key = `${c.x},${c.z}`;
      if (!this.crowViews.has(key)) {
        const cv = createCrow();
        const p = tileCenter(c.x, c.z);
        cv.group.position.set(p.x + 0.2, 6, p.z + 0.1);
        cv.group.rotation.y = Math.random() * 6;
        this.scene.add(cv.group);
        this.crowViews.set(key, { ...cv, t: 0, leaving: 0 });
      }
    }
    for (const [key, v] of this.crowViews) if (!live.has(key) && !v.leaving) v.leaving = 0.001;
  }

  private animateCrows(dt: number): void {
    for (const [key, v] of this.crowViews) {
      v.t += dt;
      const [x, z] = key.split(',').map(Number);
      const p = tileCenter(x, z);
      if (v.leaving) {
        v.leaving += dt;
        v.group.position.y += dt * 6;
        v.group.position.x += dt * 4;
        const f = Math.sin(v.t * 30) * 0.9;
        v.wings[0].rotation.z = f;
        v.wings[1].rotation.z = -f;
        if (v.leaving > 1.5) {
          this.scene.remove(v.group);
          this.crowViews.delete(key);
        }
        continue;
      }
      const landY = 0.15;
      v.group.position.y += (landY - v.group.position.y) * Math.min(1, dt * 3);
      v.group.position.x += (p.x + 0.2 - v.group.position.x) * Math.min(1, dt * 3);
      const flying = v.group.position.y > landY + 0.2;
      const f = flying ? Math.sin(v.t * 26) * 0.9 : 0;
      v.wings[0].rotation.z = f;
      v.wings[1].rotation.z = -f;
      v.group.rotation.x = flying ? 0 : Math.max(0, Math.sin(v.t * 6)) * 0.5;
    }
  }

  private rebuildFences(s: GameState): void {
    this.fencePool.clear('f');
    const parts = cachedParts('fence', () => createFence(TILE));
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
          this.fencePool.set(
            `f${x},${z},${dx},${dz}`,
            parts,
            composeAt(
              tmpV.set(c.x + (dx * TILE) / 2, 0, c.z + (dz * TILE) / 2),
              dx ? Math.PI / 2 : 0,
            ),
          );
        }
      }
    }
  }

  private rebuildSaleSigns(s: GameState): void {
    this.signPool.clear('s');
    this.coinSprites.clear();
    const parts = cachedParts('salesign', () => {
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), mat(0x8a5a32), 0, 0.45, 0));
      g.add(mesh(new THREE.BoxGeometry(0.75, 0.42, 0.07), mat(0xe9cf8e), 0, 0.8, 0));
      g.add(mesh(new THREE.BoxGeometry(0.62, 0.06, 0.08), mat(0xd8434a), 0, 0.8, 0.01));
      return g;
    });
    for (let z = 0; z < GRID; z += PLOT) {
      for (let x = 0; x < GRID; x += PLOT) {
        if (!canBuyPlot(s, x, z)) continue;
        const p = tileCenter(x, z).add(new THREE.Vector3(TILE / 2, -0.12, TILE / 2));
        this.signPool.set(`s${x},${z}`, parts, composeAt(p));
        const coin = new THREE.Sprite(this.coinMat);
        coin.scale.set(0.95, 1.07, 1);
        coin.position.set(p.x, p.y + 1.55, p.z);
        coin.userData.baseY = p.y + 1.55;
        this.coinSprites.add(coin);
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
    this.weather = s.weather;
    const se = season(s);
    const cloudTarget = { sunny: 0, heat: 0, cloudy: 0.45, rain: 0.75, storm: 0.92, snow: 0.6 }[
      s.weather
    ];
    this.cloud += (cloudTarget - this.cloud) * 0.02;
    const c = this.cloud;
    this.lerpSeason(se, s.weather);

    const target = this.controls.target;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.85, elev, 0.42).normalize();
    const lightDir = sunDir.clone();
    lightDir.y = Math.max(0.28, lightDir.y);
    if (elev < -0.05) lightDir.set(-sunDir.x, Math.max(0.4, -sunDir.y), 0.5).normalize();
    this.sun.position.copy(target).addScaledVector(lightDir.normalize(), 60);
    this.sun.target.position.copy(target);
    this.sun.intensity = (0.35 + day * 2.0) * (1 - c * 0.65) + this.flash * 3;
    this.sun.color
      .setHex(day > 0.05 ? 0xfff1d6 : 0x9fb6ff)
      .lerp(new THREE.Color(0xff9a52), dusk * 0.75);
    this.hemi.intensity = (0.4 + day * 0.55) * (1 - c * 0.2) + this.flash * 2;
    this.scene.environmentIntensity = 0.02 + day * 0.13;
    this.hemi.color.setHex(0x6f86d8).lerp(new THREE.Color(0xdff2ff), day);

    const gray = new THREE.Color(0x7d8794).multiplyScalar(0.35 + day * 0.65);
    const top = new THREE.Color(0x0e1838).lerp(new THREE.Color(0x4f9fe0), day).lerp(gray, c * 0.85);
    const horizon = new THREE.Color(0x24345e)
      .lerp(new THREE.Color(0xd2effc), day)
      .lerp(new THREE.Color(0xffa766), dusk * 0.8 * (1 - c))
      .lerp(gray.clone().multiplyScalar(1.25), c * 0.8)
      .lerp(new THREE.Color(0xfff0c8), s.weather === 'heat' ? 0.25 * day : 0);
    if (this.flash > 0) top.lerp(new THREE.Color(0xdfe8ff), this.flash * 0.6);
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
    w.uDay.value = (0.25 + day * 0.75) * (1 - c * 0.35);
    (this.scene.fog as THREE.Fog).near = 90 - c * 50;
    (this.scene.fog as THREE.Fog).far = 260 - c * 120;

    const night = isNight(s);
    const glow = night ? 1 : 0;
    BULB.emissiveIntensity += (glow * 3 - BULB.emissiveIntensity) * 0.08;
    GLASS.emissiveIntensity += (glow * 1.6 - GLASS.emissiveIntensity) * 0.08;
    this.haloMat.opacity = (BULB.emissiveIntensity / 3) * 0.8;
    // 가로등이 많을수록 밤의 마을이 환하다
    const lamp = BULB.emissiveIntensity / 3;
    const light = villageLight(s);
    this.lightPoolMat.opacity = lamp * 0.32;
    this.hemi.intensity += lamp * (0.08 + light * 0.4);
    this.hemi.color.lerp(new THREE.Color(0xffd9a0), lamp * (0.15 + light * 0.3));
    this.syncLightPools(s);
    const dim = 0.55 + day * 0.45;
    for (const m of this.bubbleTex.values()) m.color.setScalar(dim);
    this.coinMat.color.setScalar(dim);
    (this.sparkles.material as THREE.PointsMaterial).opacity = 0.35 + day * 0.65;
    this.post.setMood(day, dusk + (s.weather === 'heat' ? 0.5 : 0));
  }

  // ---------------- 계절 · 날씨 ----------------
  private weather: Weather = 'sunny';
  private cloud = 0;
  private flash = 0;
  private flashTimer = 5;
  private rain: THREE.LineSegments | null = null;
  private snow: THREE.Points | null = null;

  private lerpSeason(se: Season, w: Weather): void {
    const T: Record<Season, { f: number[]; g: number[]; snow: number }> = {
      spring: { f: [1, 1, 1], g: [1, 1, 1], snow: 0 },
      summer: { f: [0.86, 1, 0.78], g: [0.94, 1.02, 0.86], snow: 0 },
      fall: { f: [1.6, 0.8, 0.36], g: [1.12, 0.95, 0.7], snow: 0 },
      winter: { f: [0.95, 1, 1.05], g: [1, 1, 1.03], snow: w === 'snow' ? 0.92 : 0.7 },
    };
    const tg = T[se];
    const k = 0.02;
    const lerpC = (c: THREE.Color, v: number[]) =>
      c.setRGB(c.r + (v[0] - c.r) * k, c.g + (v[1] - c.g) * k, c.b + (v[2] - c.b) * k);
    lerpC(FOLIAGE.uTint.value, tg.f);
    lerpC(GROUND.uTint.value, tg.g);
    FOLIAGE.uSnow.value += (tg.snow * 0.85 - FOLIAGE.uSnow.value) * k;
    GROUND.uSnow.value += (tg.snow - GROUND.uSnow.value) * k;
  }

  private ensurePrecip(): void {
    if (this.rain) return;
    const N = 1800;
    const rp = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 70;
      const y = Math.random() * 22;
      const z = (Math.random() - 0.5) * 70;
      rp.set([x, y, z, x + 0.12, y - 0.7, z], i * 6);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(
      rg,
      new THREE.LineBasicMaterial({
        color: 0xbfd6ea,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.rain.frustumCulled = false;
    const S = 1600;
    const sp = new Float32Array(S * 3);
    for (let i = 0; i < S; i++)
      sp.set([(Math.random() - 0.5) * 70, Math.random() * 22, (Math.random() - 0.5) * 70], i * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 32);
    }
    this.snow = new THREE.Points(
      sg,
      new THREE.PointsMaterial({
        size: 0.32,
        map: new THREE.CanvasTexture(c),
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );
    this.snow.frustumCulled = false;
    this.scene.add(this.rain, this.snow);
  }

  private animateWeather(dt: number): void {
    this.ensurePrecip();
    const raining = this.weather === 'rain' || this.weather === 'storm';
    const snowing = this.weather === 'snow';
    const tgt = this.controls.target;
    // 낮은 품질에서는 빗방울·눈송이 수를 줄인다
    const share = this.quality === 'low' ? 0.4 : this.quality === 'medium' ? 0.7 : 1;
    if (this.rain) {
      this.rain.visible = raining;
      if (raining) {
        this.rain.position.set(tgt.x, 0, tgt.z);
        const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
        const n = Math.floor((p.count / 2) * share) * 2;
        this.rain.geometry.setDrawRange(0, n);
        const fall = dt * (this.weather === 'storm' ? 34 : 26);
        for (let i = 0; i < n; i += 2) {
          let y = p.getY(i) - fall;
          if (y < 0) y += 22;
          p.setY(i, y);
          p.setY(i + 1, y - 0.7);
        }
        p.needsUpdate = true;
      }
    }
    if (this.snow) {
      this.snow.visible = snowing;
      if (snowing) {
        this.snow.position.set(tgt.x, 0, tgt.z);
        const p = this.snow.geometry.attributes.position as THREE.BufferAttribute;
        const n = Math.floor(p.count * share);
        this.snow.geometry.setDrawRange(0, n);
        for (let i = 0; i < n; i++) {
          let y = p.getY(i) - dt * 1.6;
          if (y < 0) y += 22;
          p.setY(i, y);
          p.setX(i, p.getX(i) + Math.sin(this.elapsed + i) * dt * 0.4);
        }
        p.needsUpdate = true;
      }
    }
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.weather === 'storm') {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flash = 1;
        this.flashTimer = 4 + Math.random() * 9;
      }
    }
    wind.uStrength.value +=
      ((this.weather === 'storm' ? 2.6 : raining ? 1.5 : 1) - wind.uStrength.value) *
      Math.min(1, dt);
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

  /** 커서 표시. 같은 칸·색이면 아무것도 다시 만들지 않는다. */
  setHover(
    cells: [number, number][] | null,
    tone: 'ok' | 'bad' | 'info',
    ghost: BuildingId | null = null,
  ): void {
    const key = cells ? `${cells.map((c) => c.join(',')).join(';')}|${tone}|${ghost}` : '';
    if (key === this.hoverKey) return;
    this.hoverKey = key;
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
        const ghostMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        });
        const model = createBuilding(ghost).group;
        const g = new THREE.Group();
        for (const p of bake(model).parts) g.add(new THREE.Mesh(p.geo, ghostMat));
        gm = g;
        this.ghosts.set(ghost, gm);
      }
      gm.position.copy(tileCenter(cells[0][0], cells[0][1]));
      const m = (gm.children[0] as THREE.Mesh | undefined)?.material as
        THREE.MeshStandardMaterial | undefined;
      m?.color.setHex(tone === 'ok' ? 0xfff2b0 : 0xff8a7a);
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
    this.tiles[z * GRID + x].pop = 0.6;
  }
  effectTill(x: number, z: number): void {
    this.fx.dust(tileCenter(x, z));
  }
  effectWater(x: number, z: number): void {
    this.fx.splash(tileCenter(x, z));
  }
  effectHarvest(x: number, z: number, item: ItemId, golden = false): void {
    this.fx.harvest(tileCenter(x, z), golden ? 0xffcf3d : (ITEM_COLOR[item] ?? 0xffd34d));
    if (golden) this.fx.harvest(tileCenter(x, z), 0xfff2a0);
  }
  effectShoo(x: number, z: number): void {
    this.fx.dust(tileCenter(x, z).add(new THREE.Vector3(0, 0.3, 0)), 0x2a2a30, 8);
  }
  effectBuild(x: number, z: number): void {
    this.fx.dust(tileCenter(x, z), 0xd9c7a8, 14);
  }

  // ---------------- 매 프레임 ----------------

  render(dt: number): void {
    this.elapsed += dt;
    this.lastDt = dt;
    this.frame++;
    this.autoTune(dt);
    wind.uTime.value = this.elapsed;
    this.water.uniforms.uTime.value = this.elapsed;
    this.sky.uniforms.uTime.value = this.elapsed;

    const move = new THREE.Vector3();
    const k = this.keys;
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, UP);
    if (k.has('KeyW') || k.has('ArrowUp')) move.add(fwd);
    if (k.has('KeyS') || k.has('ArrowDown')) move.sub(fwd);
    if (k.has('KeyD') || k.has('ArrowRight')) move.add(right);
    if (k.has('KeyA') || k.has('ArrowLeft')) move.sub(right);
    if (k.has('KeyQ')) this.rotateBy(dt * 1.5);
    if (k.has('KeyE')) this.rotateBy(-dt * 1.5);
    const tgt = this.controls.target;
    if (this.mode === 'walk') {
      this.moveHero(dt, move);
      const want = tmpV.set(this.heroPos.x, this.heroPos.y + 1, this.heroPos.z);
      const delta = want
        .clone()
        .sub(tgt)
        .multiplyScalar(Math.min(1, dt * 10));
      tgt.add(delta);
      this.camera.position.add(delta);
    } else {
      this.moveHero(dt, new THREE.Vector3());
      if (move.lengthSq() > 0) this.focus = null;
      if (this.focus) {
        const d = this.focus
          .clone()
          .sub(tgt)
          .setY(0)
          .multiplyScalar(Math.min(1, dt * 2.5));
        tgt.add(d);
        this.camera.position.add(d);
        if (d.lengthSq() < 1e-4) this.focus = null;
      }
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(dt * 18);
        this.camera.position.add(move);
        tgt.add(move);
      }
      const cx = THREE.MathUtils.clamp(tgt.x, -HALF - 6, HALF + 6) - tgt.x;
      const cz = THREE.MathUtils.clamp(tgt.z, -HALF - 9, HALF + 14) - tgt.z;
      if (cx || cz) {
        tgt.x += cx;
        tgt.z += cz;
        this.camera.position.x += cx;
        this.camera.position.z += cz;
      }
      tgt.y = 0;
    }
    this.camera.position.sub(this.shakeOff);
    this.controls.update();
    // 화면 흔들기
    if (this.shakeAmt > 0.001) {
      this.shakeAmt *= Math.exp(-dt * 7);
      this.shakeOff.set(
        (Math.random() - 0.5) * this.shakeAmt,
        (Math.random() - 0.5) * this.shakeAmt,
        (Math.random() - 0.5) * this.shakeAmt,
      );
    } else this.shakeOff.set(0, 0, 0);
    this.camera.position.add(this.shakeOff);
    // 주인공
    this.swingCd = Math.max(0, this.swingCd - dt);
    if (this.swingT > 0) this.swingT = this.swingT + dt * 3.2 > 1 ? 0 : this.swingT + dt * 3.2;
    this.hero.group.position.copy(this.heroPos);
    this.hero.group.rotation.y = this.heroYaw;
    this.hero.animate(this.elapsed, this.heroWalk, this.swingT);
    this.npcs.forEach((n, i) => n.animate(this.elapsed + i * 1.7, 0));
    if (this.state) {
      this.syncArmy(this.state, dt);
      this.animateShip(this.state, dt);
      this.animateFun(this.state, dt);
    }
    this.animateShots(dt);
    this.animateRobot(dt);

    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 110) c.position.x = -110;
    }

    // 톡 튀는 연출: 해당 타일의 인스턴스 행렬만 갱신
    for (let i = 0; i < this.tiles.length; i++) {
      const v = this.tiles[i];
      if (v.pop > 0) {
        v.pop = Math.max(0, v.pop - dt * 2.4);
        if (v.cropKey) this.cropPool.setMatrix(`c${i}`, this.cropMatrix(i, v.pop));
        if (v.buildingDyn) {
          this.buildPool.setMatrix(`k${i}`, this.buildingMatrix(i, v.pop));
          const kk = Math.sin(v.pop * 10) * v.pop;
          v.buildingDyn.scale.set(1 + kk * 0.22, 1 - kk * 0.18, 1 + kk * 0.22);
        }
      }
      if (v.bubble)
        v.bubble.position.y =
          v.bubble.userData.height + Math.sin(this.elapsed * 2.5 + v.root.position.x) * 0.12;
      if (v.bug) v.bug.rotation.y = Math.sin(this.elapsed * 3 + v.root.position.x) * 0.6;
    }

    // 반짝이 점 갱신
    const sp = this.sparkles.geometry.attributes.position as THREE.BufferAttribute;
    this.sparkleTiles.forEach((i, n) => {
      const c = tileCenter(i % GRID, Math.floor(i / GRID));
      sp.setXYZ(n, c.x, 1.5 + Math.sin(this.elapsed * 3 + c.x) * 0.15, c.z);
    });
    sp.needsUpdate = true;
    this.sparkles.geometry.setDrawRange(0, this.sparkleTiles.length);
    (this.sparkles.material as THREE.PointsMaterial).size =
      0.95 + Math.sin(this.elapsed * 5) * 0.15;

    this.coinSprites.children.forEach((coin, i) => {
      coin.position.y = coin.userData.baseY + Math.sin(this.elapsed * 2 + i) * 0.08;
    });
    (this.hoverRing.material as THREE.MeshBasicMaterial).opacity =
      0.75 + Math.sin(this.elapsed * 6) * 0.25;
    this.life.update(
      this.elapsed,
      dt,
      this.weather === 'rain' || this.weather === 'storm' || this.weather === 'snow'
        ? 0
        : this.dayFactor,
    );
    this.animateWeather(dt);
    this.animateCrows(dt);
    this.fx.update(dt);

    for (const p of [
      this.basePool,
      this.cropPool,
      this.fencePool,
      this.decorPool,
      this.buildPool,
      this.signPool,
    ])
      p.flush();
    if (this.frame % (this.quality === 'high' ? 2 : 3) === 0)
      this.renderer.shadowMap.needsUpdate = true;
    this.post.render();
  }

  private rotateBy(a: number): void {
    const tgt = this.controls.target;
    const off = this.camera.position.clone().sub(tgt);
    off.applyAxisAngle(UP, a);
    this.camera.position.copy(tgt).add(off);
  }
}
