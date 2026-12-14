// 후처리: 미니어처(틸트시프트) · 블룸 · 색보정 · 비네트.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const TiltShift = (horizontal: boolean) => ({
  uniforms: {
    tDiffuse: { value: null },
    uAmount: { value: 1 / 512 },
    uFocus: { value: 0.5 },
    uBand: { value: 0.22 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uAmount; uniform float uFocus; uniform float uBand;
    varying vec2 vUv;
    void main(){
      float d = max(abs(vUv.y - uFocus) - uBand, 0.0);
      float r = clamp(d * 3.2, 0.0, 1.0) * uAmount;
      vec2 dir = ${horizontal ? 'vec2(r, 0.0)' : 'vec2(0.0, r)'};
      vec4 s = texture2D(tDiffuse, vUv) * 0.2270270270;
      s += texture2D(tDiffuse, vUv + dir * 1.3846153846) * 0.3162162162;
      s += texture2D(tDiffuse, vUv - dir * 1.3846153846) * 0.3162162162;
      s += texture2D(tDiffuse, vUv + dir * 3.2307692308) * 0.0702702703;
      s += texture2D(tDiffuse, vUv - dir * 3.2307692308) * 0.0702702703;
      gl_FragColor = s;
    }`,
});

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.32 },
    uWarm: { value: 0.0 },
    uSat: { value: 1.12 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uVignette; uniform float uWarm; uniform float uSat;
    varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb *= vec3(1.0 + uWarm*0.08, 1.0, 1.0 - uWarm*0.08);
      vec2 p = vUv - 0.5;
      c.rgb *= 1.0 - dot(p, p) * uVignette * 1.6;
      gl_FragColor = c;
    }`,
};

export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private tsH: ShaderPass;
  private tsV: ShaderPass;
  readonly grade: ShaderPass;
  enabled = true;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.Camera;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(scene, camera));
    this.tsH = new ShaderPass(TiltShift(true));
    this.tsV = new ShaderPass(TiltShift(false));
    this.composer.addPass(this.tsH);
    this.composer.addPass(this.tsV);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.6, 0.9);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.resize(size.x, size.y);
  }

  resize(w: number, h: number): void {
    this.composer.setSize(w, h);
    this.tsH.uniforms.uAmount.value = 2.2 / w;
    this.tsV.uniforms.uAmount.value = 2.2 / h;
  }

  /** day: 0(밤)~1(낮), dusk: 노을 정도. */
  setMood(day: number, dusk: number): void {
    this.bloom.strength = 0.2 + (1 - day) * 0.45;
    this.bloom.threshold = 0.82 - (1 - day) * 0.22;
    this.grade.uniforms.uWarm.value = dusk;
  }

  /** high: 전부 · medium: 블룸 끔, MSAA 2 · low: 후처리 없이 바로 그림. */
  setQuality(q: 'high' | 'medium' | 'low'): void {
    this.enabled = q !== 'low';
    this.bloom.enabled = q === 'high';
    const samples = q === 'high' ? 4 : 2;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== samples) {
        rt.samples = samples;
        rt.dispose();
      }
    }
  }

  render(): void {
    if (this.enabled) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
