// 3D 모델을 작은 이미지로 렌더해 UI 아이콘과 말풍선 텍스처로 쓴다.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BUILDING_ORDER, ITEM_ORDER, VILLAGERS, type BuildingId, type ItemId } from './data.ts';
import {
  createBuilding,
  createCoinModel,
  createItemModel,
  createToolModel,
  createVillagerBust,
  type ToolKind,
} from './models.ts';

export interface IconSet {
  item: Record<ItemId, string>;
  tool: Record<ToolKind, string>;
  building: Record<BuildingId, string>;
  villager: string[];
  coin: string;
  star: string;
  /** 3D 말풍선에 쓸 캔버스 */
  canvas: Map<string, HTMLCanvasElement>;
}

const SIZE = 160;

export function renderIcons(): IconSet {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.3));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.6);
  key.position.set(2, 4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfe0ff, 1.2);
  rim.position.set(-3, 2, -2);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);

  const canvases = new Map<string, HTMLCanvasElement>();
  const shoot = (name: string, obj: THREE.Object3D, view: 'front' | 'iso' = 'front'): string => {
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = (size / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 0.92;
    const dir =
      view === 'iso'
        ? new THREE.Vector3(0.9, 0.75, 1.2).normalize()
        : new THREE.Vector3(0.25, 0.35, 1).normalize();
    camera.position.copy(center).addScaledVector(dir, dist);
    camera.lookAt(center);
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    c.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
    canvases.set(name, c);
    scene.remove(obj);
    return c.toDataURL('image/png');
  };

  const item = {} as Record<ItemId, string>;
  for (const id of ITEM_ORDER) item[id] = shoot(`item:${id}`, createItemModel(id));
  const tool = {} as Record<ToolKind, string>;
  for (const id of ['hand', 'till', 'plant', 'water', 'fert', 'build', 'remove'] as ToolKind[])
    tool[id] = shoot(`tool:${id}`, createToolModel(id));
  const building = {} as Record<BuildingId, string>;
  for (const id of BUILDING_ORDER)
    building[id] = shoot(`building:${id}`, createBuilding(id).group, 'iso');
  const villager = VILLAGERS.map((_, i) => shoot(`villager:${i}`, createVillagerBust(i)));
  const coin = shoot('coin', createCoinModel());
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.2 : 0.5;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.15,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 2,
  });
  const star = shoot(
    'star',
    new THREE.Mesh(
      starGeo,
      new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.3, roughness: 0.35 }),
    ),
  );

  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return { item, tool, building, villager, coin, star, canvas: canvases };
}

/** 아이콘을 둥근 말풍선에 담은 스프라이트용 텍스처. */
export function bubbleTexture(
  icon: HTMLCanvasElement | undefined,
  count = 0,
  ring = '#e8a33a',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 144;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.shadowColor = 'rgba(40,25,10,0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(64, 60, 50, 0, Math.PI * 2);
    ctx.moveTo(48, 100);
    ctx.lineTo(80, 100);
    ctx.lineTo(64, 128);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if (ring !== 'rgba(255,246,220,0)') {
      // 크림색 속 + 주황 테두리 (흰 달걀·밀가루도 잘 보이게)
      ctx.fillStyle = '#e8a33a';
      ctx.beginPath();
      ctx.arc(64, 60, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a4a1c';
      ctx.beginPath();
      ctx.arc(64, 60, 43, 0, Math.PI * 2);
      ctx.fill();
    }
    if (icon) ctx.drawImage(icon, 20, 16, 88, 88);
    if (count > 1) {
      ctx.fillStyle = '#e8792b';
      ctx.beginPath();
      ctx.arc(102, 24, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '700 26px Jua, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(count), 102, 26);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 빛나는 반짝이 (수확 가능 표시). */
export function sparkleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,230,1)');
    g.addColorStop(0.25, 'rgba(255,230,140,0.8)');
    g.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(255,255,240,0.95)';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 5 : 30;
      const a = (i / 8) * Math.PI * 2;
      ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
