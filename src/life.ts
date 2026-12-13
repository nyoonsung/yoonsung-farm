// 살아 있는 농장: 나비 · 새 · 반딧불 · 굴뚝 연기 · 파티클 효과.

import * as THREE from 'three';
import { heightAt } from './env.ts';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Life {
  private group = new THREE.Group();
  private butterflies: {
    o: THREE.Group;
    wings: THREE.Mesh[];
    target: THREE.Vector3;
    speed: number;
  }[] = [];
  private birds: { o: THREE.Group; wings: THREE.Mesh[]; phase: number; r: number; h: number }[] =
    [];
  private flies: THREE.Points;
  private flyBase: Float32Array;
  private smoke: THREE.Mesh[] = [];
  private smokeAt: THREE.Vector3;

  constructor(scene: THREE.Scene, smokeAt: THREE.Vector3) {
    scene.add(this.group);
    this.smokeAt = smokeAt;
    const wingGeo = new THREE.CircleGeometry(0.12, 6);
    wingGeo.translate(0.1, 0, 0);
    const colors = [0xffd34d, 0xffffff, 0xff9ec4, 0x8fd0ff, 0xffa94d];
    for (let i = 0; i < 12; i++) {
      const o = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
        roughness: 0.6,
      });
      const wings = [0, 1].map((k) => {
        const w = new THREE.Mesh(wingGeo, m);
        w.rotation.x = -Math.PI / 2;
        if (k) w.scale.x = -1;
        o.add(w);
        return w;
      });
      o.add(
        new THREE.Mesh(
          new THREE.CapsuleGeometry(0.015, 0.1, 2, 4).rotateX(Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: 0x2a1f18 }),
        ),
      );
      o.position.set(rand(-14, 14), rand(0.6, 1.6), rand(-14, 14));
      this.group.add(o);
      this.butterflies.push({ o, wings, target: o.position.clone(), speed: rand(1.2, 2) });
    }
    const birdWing = new THREE.PlaneGeometry(0.5, 0.18);
    birdWing.translate(0.25, 0, 0);
    for (let i = 0; i < 6; i++) {
      const o = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, side: THREE.DoubleSide });
      const wings = [0, 1].map((k) => {
        const w = new THREE.Mesh(birdWing, m);
        w.rotation.x = -Math.PI / 2;
        if (k) w.scale.x = -1;
        o.add(w);
        return w;
      });
      o.add(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.4, 5).rotateX(Math.PI / 2), m));
      this.group.add(o);
      this.birds.push({ o, wings, phase: i * 0.35, r: 30 + (i % 3) * 1.5, h: 15 + (i % 2) });
    }
    // 반딧불
    const N = 70;
    this.flyBase = new Float32Array(N * 3);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(16, 30);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.flyBase.set([x, Math.max(0, heightAt(x, z)) + rand(0.4, 1.8), z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,200,1)');
      g.addColorStop(0.3, 'rgba(220,255,120,0.8)');
      g.addColorStop(1, 'rgba(180,255,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 32);
    }
    this.flies = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.55,
        map: new THREE.CanvasTexture(c),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        color: 0xfaffb0,
      }),
    );
    this.flies.frustumCulled = false;
    this.group.add(this.flies);
    // 굴뚝 연기
    const sm = new THREE.MeshStandardMaterial({
      color: 0xf2f2f2,
      transparent: true,
      opacity: 0.5,
      flatShading: true,
    });
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), sm.clone());
      p.userData.phase = i / 7;
      this.smoke.push(p);
      this.group.add(p);
    }
  }

  update(t: number, dt: number, day: number): void {
    const isDay = day > 0.4;
    for (const b of this.butterflies) {
      b.o.visible = isDay;
      if (!isDay) continue;
      if (b.o.position.distanceTo(b.target) < 0.4) {
        b.target.set(rand(-16, 16), rand(0.5, 1.8), rand(-16, 16));
      }
      const dir = b.target.clone().sub(b.o.position).normalize();
      b.o.position.addScaledVector(dir, b.speed * dt);
      b.o.position.y += Math.sin(t * 6 + b.speed * 10) * 0.01;
      b.o.rotation.y = Math.atan2(dir.x, dir.z);
      const flap = Math.sin(t * 22 + b.speed * 7) * 1.1;
      b.wings[0].rotation.y = flap;
      b.wings[1].rotation.y = -flap;
    }
    for (const b of this.birds) {
      b.o.visible = isDay;
      const a = t * 0.12 + b.phase;
      b.o.position.set(Math.cos(a) * b.r, b.h + Math.sin(t + b.phase * 5) * 0.4, Math.sin(a) * b.r);
      b.o.rotation.y = -a;
      const flap = Math.sin(t * 7 + b.phase * 8) * 0.6;
      b.wings[0].rotation.y = flap;
      b.wings[1].rotation.y = -flap;
    }
    const night = 1 - THREE.MathUtils.smoothstep(day, 0.15, 0.45);
    this.flies.visible = night > 0.02;
    (this.flies.material as THREE.PointsMaterial).opacity = night;
    const pos = this.flies.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const k = i * 1.7;
      pos.setXYZ(
        i,
        this.flyBase[i * 3] + Math.sin(t * 0.6 + k) * 0.8,
        this.flyBase[i * 3 + 1] + Math.sin(t * 1.3 + k * 2) * 0.3,
        this.flyBase[i * 3 + 2] + Math.cos(t * 0.5 + k) * 0.8,
      );
    }
    pos.needsUpdate = true;
    for (const p of this.smoke) {
      const k = (t * 0.12 + p.userData.phase) % 1;
      p.position.set(
        this.smokeAt.x + Math.sin(k * 5 + p.userData.phase * 9) * 0.25 + k * 1.2,
        this.smokeAt.y + k * 3.2,
        this.smokeAt.z - k * 0.6,
      );
      p.scale.setScalar(0.5 + k * 2);
      (p.material as THREE.MeshStandardMaterial).opacity = 0.45 * (1 - k) * Math.min(1, k * 8);
    }
  }
}

// ---------- 파티클 ----------
interface Particle {
  m: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
  max: number;
  grow: number;
  grav: number;
  spin: number;
}

export class Fx {
  private pool: Particle[] = [];
  private group = new THREE.Group();
  private geoPuff = new THREE.IcosahedronGeometry(0.18, 0);
  private geoDrop = new THREE.SphereGeometry(0.06, 6, 4);
  private geoLeaf = new THREE.PlaneGeometry(0.16, 0.1);
  private geoStar = new THREE.OctahedronGeometry(0.09, 0);

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private spawn(geo: THREE.BufferGeometry, color: number, emissive = 0): Particle {
    let p = this.pool.find((q) => q.life <= 0 && q.m.geometry === geo);
    if (!p) {
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color,
          transparent: true,
          side: THREE.DoubleSide,
          flatShading: true,
        }),
      );
      p = { m, v: new THREE.Vector3(), life: 0, max: 1, grow: 0, grav: 0, spin: 0 };
      this.pool.push(p);
      this.group.add(m);
    }
    const mm = p.m.material as THREE.MeshStandardMaterial;
    mm.color.setHex(color);
    mm.emissive.setHex(emissive);
    mm.opacity = 1;
    p.m.visible = true;
    p.m.scale.setScalar(1);
    return p;
  }

  dust(at: THREE.Vector3, color = 0xb08a5a, n = 9): void {
    for (let i = 0; i < n; i++) {
      const p = this.spawn(this.geoPuff, color);
      const a = (i / n) * Math.PI * 2;
      p.m.position.copy(at).add(new THREE.Vector3(Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5));
      p.v.set(Math.cos(a) * 1.4, rand(0.6, 1.2), Math.sin(a) * 1.4);
      p.max = p.life = rand(0.6, 0.9);
      p.grow = 1.6;
      p.grav = -0.5;
      p.spin = 2;
    }
  }

  splash(at: THREE.Vector3): void {
    for (let i = 0; i < 14; i++) {
      const p = this.spawn(this.geoDrop, 0x8fd3ff, 0x1a3a50);
      p.m.position.copy(at).add(new THREE.Vector3(rand(-0.6, 0.6), 1.4, rand(-0.6, 0.6)));
      p.v.set(rand(-0.4, 0.4), rand(-1, 0.5), rand(-0.4, 0.4));
      p.max = p.life = rand(0.4, 0.6);
      p.grow = 0;
      p.grav = 14;
      p.spin = 0;
    }
  }

  harvest(at: THREE.Vector3, color: number): void {
    for (let i = 0; i < 10; i++) {
      const p = this.spawn(this.geoLeaf, i % 2 ? 0x5fb041 : color);
      p.m.position.copy(at).add(new THREE.Vector3(rand(-0.5, 0.5), 0.4, rand(-0.5, 0.5)));
      p.v.set(rand(-1.6, 1.6), rand(2.5, 4.2), rand(-1.6, 1.6));
      p.max = p.life = rand(0.7, 1.1);
      p.grow = 0;
      p.grav = 9;
      p.spin = 9;
    }
    for (let i = 0; i < 8; i++) {
      const p = this.spawn(this.geoStar, 0xfff1a8, 0xffd34d);
      p.m.position.copy(at).add(new THREE.Vector3(rand(-0.6, 0.6), rand(0.3, 1), rand(-0.6, 0.6)));
      p.v.set(rand(-0.4, 0.4), rand(1, 2.2), rand(-0.4, 0.4));
      p.max = p.life = rand(0.6, 1);
      p.grow = -0.6;
      p.grav = 0;
      p.spin = 6;
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.m.visible = false;
        continue;
      }
      p.v.y -= p.grav * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.grav > 0 && p.m.position.y < 0.02) {
        p.m.position.y = 0.02;
        p.v.multiplyScalar(0.3);
      }
      if (p.grav < 0) p.v.multiplyScalar(1 - 2 * dt);
      p.m.rotation.x += p.spin * dt;
      p.m.rotation.y += p.spin * 0.7 * dt;
      const k = 1 - p.life / p.max;
      p.m.scale.setScalar(Math.max(0.05, 1 + p.grow * k));
      (p.m.material as THREE.MeshStandardMaterial).opacity = Math.min(1, (p.life / p.max) * 2.5);
    }
  }
}
