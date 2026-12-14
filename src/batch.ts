// 렌더링 최적화: 모델을 재질별로 한 덩어리로 굽고(bake), 같은 모양은 GPU 인스턴싱으로 한 번에 그린다.
// 수백 개의 타일·작물·울타리·장식을 개별 메시 대신 몇십 개의 InstancedMesh로 그린다.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** 재질 하나 + 그 재질로 합친 지오메트리 하나. */
export interface Part {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  shadow: boolean;
}

/** 애니메이션이 있는 노드 표시: 굽지 않고 따로 남긴다. */
export function dyn<T extends THREE.Object3D>(o: T): T {
  o.userData.dyn = true;
  return o;
}

function isDynamic(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent)
    if (p.userData.dyn) return true;
  return false;
}

/** dyn 표시된 하위 트리를 root에서 떼어 내고, root 로컬 변환을 유지한 채 돌려준다. */
export function splitDynamic(root: THREE.Object3D): THREE.Object3D[] {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const dynamic: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.userData.dyn && !isDynamic(o.parent as THREE.Object3D, root))
      dynamic.push(o);
  });
  for (const d of dynamic) {
    const local = new THREE.Matrix4().multiplyMatrices(inv, d.matrixWorld);
    d.removeFromParent();
    local.decompose(d.position, d.quaternion, d.scale);
  }
  return dynamic;
}

/**
 * root 아래의 정적 메시를 재질별로 합친다. dyn 표시된 하위 트리는 떼어 내어 따로 돌려준다.
 * 지오메트리는 root 로컬 좌표로 구워진다.
 */
export function bake(root: THREE.Object3D): { parts: Part[]; dynamic: THREE.Object3D[] } {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; shadow: boolean }>();
  const dynamic: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.userData.dyn && !isDynamic(o.parent as THREE.Object3D, root))
      dynamic.push(o);
  });
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || isDynamic(m, root) || Array.isArray(m.material)) return;
    if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const mat = m.material as THREE.Material & { map?: THREE.Texture | null };
    for (const name of Object.keys(g.attributes)) {
      if (name === 'position' || name === 'normal') continue;
      if (name === 'uv' && mat.map) continue;
      g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (mat.map && !g.attributes.uv) {
      g = g.clone();
      g.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2),
      );
    }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const e = byMat.get(mat) ?? { geos: [], shadow: false };
    e.geos.push(g);
    e.shadow ||= m.castShadow;
    byMat.set(mat, e);
  });
  // 떼어 낸 동적 노드는 root 로컬 변환을 유지한 채 넘겨준다
  for (const d of dynamic) {
    d.updateMatrixWorld(true);
    const local = new THREE.Matrix4().multiplyMatrices(inv, d.matrixWorld);
    d.removeFromParent();
    local.decompose(d.position, d.quaternion, d.scale);
  }
  const parts: Part[] = [];
  for (const [mat, e] of byMat) {
    // uv 유무가 섞이면 합칠 수 없으므로 맞춘다
    const merged = mergeGeometries(e.geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    parts.push({ geo: merged, mat, shadow: e.shadow });
    for (const g of e.geos) g.dispose();
  }
  return { parts, dynamic };
}

const partCache = new Map<string, Part[]>();
/** 같은 key면 한 번만 굽고 재사용한다. */
export function cachedParts(key: string, make: () => THREE.Object3D): Part[] {
  let p = partCache.get(key);
  if (!p) {
    p = bake(make()).parts;
    partCache.set(key, p);
  }
  return p;
}

interface Entry {
  parts: Part[];
  matrix: THREE.Matrix4;
}

/**
 * 같은 Part(지오메트리+재질)를 쓰는 모든 소유자를 InstancedMesh 하나로 그린다.
 * set/remove/setMatrix로 바꾸고, 프레임마다 flush()로 반영한다.
 */
export class InstancePool {
  private meshes = new Map<Part, THREE.InstancedMesh>();
  private owners = new Map<string, Entry>();
  private dirty = false;
  readonly group = new THREE.Group();
  private receive: boolean;

  constructor(parent: THREE.Object3D, receiveShadow = true) {
    parent.add(this.group);
    this.receive = receiveShadow;
  }

  set(owner: string, parts: Part[], matrix: THREE.Matrix4): void {
    this.owners.set(owner, { parts, matrix: matrix.clone() });
    this.dirty = true;
  }

  remove(owner: string): void {
    if (this.owners.delete(owner)) this.dirty = true;
  }

  has(owner: string): boolean {
    return this.owners.has(owner);
  }

  setMatrix(owner: string, matrix: THREE.Matrix4): void {
    const e = this.owners.get(owner);
    if (!e) return;
    e.matrix.copy(matrix);
    this.dirty = true;
  }

  clear(prefix: string): void {
    for (const k of [...this.owners.keys()]) if (k.startsWith(prefix)) this.owners.delete(k);
    this.dirty = true;
  }

  get drawCount(): number {
    let n = 0;
    for (const m of this.meshes.values()) if (m.count > 0) n++;
    return n;
  }

  private meshFor(part: Part, need: number): THREE.InstancedMesh {
    let m = this.meshes.get(part);
    if (!m || m.instanceMatrix.count < need) {
      const cap = Math.max(16, 2 ** Math.ceil(Math.log2(need)));
      if (m) {
        this.group.remove(m);
        m.dispose();
      }
      m = new THREE.InstancedMesh(part.geo, part.mat, cap);
      m.castShadow = part.shadow;
      m.receiveShadow = this.receive;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
      this.meshes.set(part, m);
    }
    return m;
  }

  flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const need = new Map<Part, number>();
    for (const e of this.owners.values())
      for (const p of e.parts) need.set(p, (need.get(p) ?? 0) + 1);
    for (const [p, m] of this.meshes) if (!need.has(p)) m.count = 0;
    const idx = new Map<Part, number>();
    for (const [p, n] of need) {
      this.meshFor(p, n);
      idx.set(p, 0);
    }
    for (const e of this.owners.values()) {
      for (const p of e.parts) {
        const m = this.meshes.get(p) as THREE.InstancedMesh;
        const i = idx.get(p) as number;
        m.setMatrixAt(i, e.matrix);
        idx.set(p, i + 1);
      }
    }
    for (const [p, n] of idx) {
      const m = this.meshes.get(p) as THREE.InstancedMesh;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

/**
 * 모양이 제각각인 것(작물 단계·건물 종류)을 재질별 BatchedMesh 하나로 그린다.
 * 모양이 수백 가지여도 재질 수만큼만 드로우콜이 생긴다. 인스턴스 단위로 바로 갱신한다.
 */
export class BatchPool {
  readonly group = new THREE.Group();
  private batches = new Map<string, Batch>();
  private owners = new Map<string, { batch: Batch; id: number }[]>();

  constructor(parent: THREE.Object3D) {
    parent.add(this.group);
  }

  private batchFor(p: Part): Batch {
    const key = `${p.mat.uuid}${p.shadow ? 's' : ''}`;
    let b = this.batches.get(key);
    if (!b) {
      b = new Batch(p.mat, p.shadow);
      this.batches.set(key, b);
      this.group.add(b.mesh);
    }
    return b;
  }

  set(owner: string, parts: Part[], matrix: THREE.Matrix4): void {
    this.remove(owner);
    const list = parts.map((p) => {
      const batch = this.batchFor(p);
      return { batch, id: batch.add(p.geo, matrix) };
    });
    this.owners.set(owner, list);
  }

  remove(owner: string): void {
    const list = this.owners.get(owner);
    if (!list) return;
    for (const { batch, id } of list) batch.mesh.deleteInstance(id);
    this.owners.delete(owner);
  }

  has(owner: string): boolean {
    return this.owners.has(owner);
  }

  setMatrix(owner: string, matrix: THREE.Matrix4): void {
    const list = this.owners.get(owner);
    if (list) for (const { batch, id } of list) batch.mesh.setMatrixAt(id, matrix);
  }

  clear(prefix: string): void {
    for (const k of [...this.owners.keys()]) if (k.startsWith(prefix)) this.remove(k);
  }

  get drawCount(): number {
    let n = 0;
    for (const b of this.batches.values()) if (b.mesh.instanceCount > 0) n++;
    return n;
  }

  flush(): void {
    /* 즉시 반영되므로 할 일 없음 (InstancePool과 같은 모양의 API) */
  }
}

class Batch {
  mesh: THREE.BatchedMesh;
  private geoIds = new Map<THREE.BufferGeometry, number>();
  private verts = 0;
  private maxVerts = 4096;
  private maxInst = 64;

  constructor(mat: THREE.Material, shadow: boolean) {
    this.mesh = new THREE.BatchedMesh(this.maxInst, this.maxVerts, 0, mat);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.sortObjects = false;
    // 전체 경계구는 매번 다시 계산해야 해서 끄고, 인스턴스 단위 컬링만 쓴다
    this.mesh.frustumCulled = false;
  }

  add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): number {
    let gid = this.geoIds.get(geo);
    if (gid === undefined) {
      const n = geo.getAttribute('position').count;
      if (this.verts + n > this.maxVerts) {
        while (this.verts + n > this.maxVerts) this.maxVerts *= 2;
        this.mesh.setGeometrySize(this.maxVerts, 0);
      }
      gid = this.mesh.addGeometry(geo);
      this.verts += n;
      this.geoIds.set(geo, gid);
    }
    if (this.mesh.instanceCount >= this.maxInst) {
      this.maxInst *= 2;
      this.mesh.setInstanceCount(this.maxInst);
    }
    const id = this.mesh.addInstance(gid);
    this.mesh.setMatrixAt(id, matrix);
    return id;
  }
}
