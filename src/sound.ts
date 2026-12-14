// 소리: 파일 없이 Web Audio로 직접 합성한 효과음과 배경 음악.
// 배경 음악은 낮(경쾌) · 밤(잔잔) · 전투(빠르고 단조) 분위기를 오간다.

export type Sfx =
  | 'pop'
  | 'coin'
  | 'till'
  | 'water'
  | 'plant'
  | 'build'
  | 'level'
  | 'sword'
  | 'hit'
  | 'cannon'
  | 'arrow'
  | 'horn'
  | 'win'
  | 'lose'
  | 'event'
  | 'click'
  | 'bad';
export type Mood = 'day' | 'night' | 'battle';

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12); // MIDI → Hz

// 화음 진행 (MIDI 근음, 화음 구성음)
const PROG: Record<Mood, { root: number; tones: number[] }[]> = {
  day: [
    { root: 48, tones: [60, 64, 67] }, // C
    { root: 45, tones: [57, 60, 64] }, // Am
    { root: 41, tones: [53, 57, 60] }, // F
    { root: 43, tones: [55, 59, 62] }, // G
  ],
  night: [
    { root: 41, tones: [53, 57, 60, 64] }, // Fmaj7
    { root: 48, tones: [60, 64, 67, 71] }, // Cmaj7
    { root: 45, tones: [57, 60, 64, 67] }, // Am7
    { root: 43, tones: [55, 59, 62, 65] }, // G7
  ],
  battle: [
    { root: 45, tones: [57, 60, 64] }, // Am
    { root: 41, tones: [53, 57, 60] }, // F
    { root: 43, tones: [55, 59, 62] }, // G
    { root: 40, tones: [52, 55, 59] }, // Em
  ],
};
const TEMPO: Record<Mood, number> = { day: 96, night: 72, battle: 138 };
const SCALE: Record<Mood, number[]> = {
  day: [0, 2, 4, 7, 9], // 장조 5음계
  night: [0, 2, 4, 7, 9, 11],
  battle: [0, 2, 3, 5, 7, 8], // 자연 단음계 일부 (A 기준으로 옮김)
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  sfxOn = true;
  musicOn = true;
  private mood: Mood = 'day';
  private step = 0;
  private nextTime = 0;
  private lastNote = 72;
  private lastPlay = new Map<Sfx, number>();

  /** 첫 클릭·키 입력 때 불러야 소리가 난다 (브라우저 규칙). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.55 : 0;
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
    this.musicBus.connect(this.master);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nextTime = ctx.currentTime + 0.1;
    window.setInterval(() => this.schedule(), 90);
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.05);
  }
  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.3);
  }
  setMood(m: Mood): void {
    if (m === this.mood) return;
    this.mood = m;
    this.step = 0;
  }

  // ---------- 합성 도구 ----------
  private tone(
    bus: AudioNode,
    type: OscillatorType,
    f0: number,
    f1: number,
    t: number,
    dur: number,
    vol: number,
    attack = 0.005,
  ): void {
    const ctx = this.ctx as AudioContext;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  private noise(
    bus: AudioNode,
    t: number,
    dur: number,
    vol: number,
    filter: BiquadFilterType,
    f0: number,
    f1 = f0,
  ): void {
    const ctx = this.ctx as AudioContext;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = filter;
    flt.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  /** 효과음. pitch로 음높이를 바꿀 수 있다 (콤보 등). */
  play(name: Sfx, pitch = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    // 같은 소리가 한 프레임에 수십 번 겹치지 않게
    const last = this.lastPlay.get(name) ?? 0;
    if (ctx.currentTime - last < 0.035) return;
    this.lastPlay.set(name, ctx.currentTime);
    const t = ctx.currentTime + 0.005;
    const b = this.sfxBus;
    switch (name) {
      case 'pop':
        this.tone(b, 'sine', 520 * pitch, 980 * pitch, t, 0.09, 0.35);
        this.tone(b, 'triangle', 1040 * pitch, 1400 * pitch, t + 0.03, 0.07, 0.12);
        break;
      case 'coin':
        this.tone(b, 'square', 1320, 1320, t, 0.06, 0.08);
        this.tone(b, 'square', 1760, 1760, t + 0.06, 0.14, 0.08);
        break;
      case 'till':
        this.noise(b, t, 0.14, 0.35, 'lowpass', 600, 200);
        break;
      case 'water':
        this.noise(b, t, 0.3, 0.25, 'bandpass', 1800, 500);
        break;
      case 'plant':
        this.tone(b, 'sine', 300, 520, t, 0.12, 0.3);
        break;
      case 'build':
        this.tone(b, 'sine', 160, 60, t, 0.25, 0.5);
        this.noise(b, t, 0.18, 0.3, 'lowpass', 900, 200);
        this.tone(b, 'triangle', 660, 660, t + 0.12, 0.1, 0.1);
        break;
      case 'level':
        [60, 64, 67, 72, 76].forEach((n, i) =>
          this.tone(b, 'triangle', NOTE(n + 12), NOTE(n + 12), t + i * 0.08, 0.35, 0.22),
        );
        this.tone(b, 'sine', NOTE(48), NOTE(48), t, 0.7, 0.25);
        break;
      case 'sword':
        this.noise(b, t, 0.16, 0.35, 'bandpass', 900, 4000);
        break;
      case 'hit':
        this.tone(b, 'square', 200, 70, t, 0.09, 0.18);
        this.noise(b, t, 0.08, 0.3, 'lowpass', 2000, 400);
        break;
      case 'cannon':
        this.tone(b, 'sine', 90, 30, t, 0.6, 0.7);
        this.noise(b, t, 0.55, 0.6, 'lowpass', 700, 80);
        break;
      case 'arrow':
        this.noise(b, t, 0.07, 0.18, 'bandpass', 3500, 1500);
        break;
      case 'horn': {
        const ctx2 = ctx;
        const o = ctx2.createOscillator();
        const g = ctx2.createGain();
        const lfo = ctx2.createOscillator();
        const lg = ctx2.createGain();
        const flt = ctx2.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = 900;
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(196, t);
        o.frequency.setValueAtTime(233, t + 0.55);
        lfo.frequency.value = 5;
        lg.gain.value = 4;
        lfo.connect(lg).connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.08);
        g.gain.setValueAtTime(0.25, t + 1.0);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
        o.connect(flt).connect(g).connect(b);
        o.start(t);
        lfo.start(t);
        o.stop(t + 1.35);
        lfo.stop(t + 1.35);
        break;
      }
      case 'win':
        [67, 72, 76, 79, 84].forEach((n, i) =>
          this.tone(b, 'triangle', NOTE(n), NOTE(n), t + i * 0.11, 0.5, 0.22),
        );
        break;
      case 'lose':
        [64, 60, 57, 52].forEach((n, i) =>
          this.tone(b, 'triangle', NOTE(n), NOTE(n), t + i * 0.16, 0.4, 0.2),
        );
        break;
      case 'event':
        [84, 88, 91, 96].forEach((n, i) =>
          this.tone(b, 'sine', NOTE(n), NOTE(n), t + i * 0.06, 0.4, 0.12),
        );
        break;
      case 'click':
        this.tone(b, 'sine', 900, 700, t, 0.04, 0.12);
        break;
      case 'bad':
        this.tone(b, 'square', 220, 160, t, 0.16, 0.1);
        break;
    }
  }

  // ---------- 배경 음악 ----------
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.musicOn) {
      this.nextTime = ctx.currentTime + 0.1;
      return;
    }
    const spb = 60 / TEMPO[this.mood] / 2; // 8분음표
    while (this.nextTime < ctx.currentTime + 0.35) {
      this.note(this.step, this.nextTime, spb);
      this.nextTime += spb;
      this.step = (this.step + 1) % 64;
    }
  }

  private note(step: number, t: number, spb: number): void {
    const m = this.mood;
    const b = this.musicBus;
    const chord = PROG[m][Math.floor(step / 8) % 4];
    const beat = step % 8;
    // 베이스
    if (beat === 0 || (m !== 'night' && beat === 4))
      this.tone(
        b,
        m === 'battle' ? 'sawtooth' : 'sine',
        NOTE(chord.root),
        NOTE(chord.root),
        t,
        spb * 3.5,
        m === 'battle' ? 0.12 : 0.28,
        0.02,
      );
    // 화음 (부드러운 패드)
    if (beat === 0)
      for (const n of chord.tones)
        this.tone(
          b,
          'triangle',
          NOTE(n),
          NOTE(n),
          t,
          spb * 7.5,
          m === 'night' ? 0.05 : 0.035,
          0.25,
        );
    // 멜로디: 화음음 위주로 걷듯이 움직인다
    const density = m === 'battle' ? 0.75 : m === 'night' ? 0.35 : 0.55;
    if (Math.random() < density || beat === 0) {
      const base = m === 'battle' ? 69 : 72;
      const cand: number[] = [];
      for (let o = -12; o <= 12; o += 12) for (const d of SCALE[m]) cand.push(base + d + o);
      const near = cand.filter((n) => Math.abs(n - this.lastNote) <= 5 && n >= 62 && n <= 86);
      const pool =
        beat % 4 === 0 ? near.filter((n) => chord.tones.some((c) => (n - c) % 12 === 0)) : near;
      const pick =
        (pool.length ? pool : near)[Math.floor(Math.random() * (pool.length || near.length))] ??
        base;
      this.lastNote = pick;
      const len = spb * (Math.random() < 0.3 ? 2 : 1) * 0.95;
      this.tone(
        b,
        m === 'night' ? 'sine' : 'triangle',
        NOTE(pick),
        NOTE(pick),
        t,
        len,
        m === 'night' ? 0.09 : 0.08,
      );
    }
    // 전투 북소리
    if (m === 'battle') {
      if (beat === 0 || beat === 4 || beat === 5) this.tone(b, 'sine', 140, 40, t, 0.18, 0.5);
      if (beat === 2 || beat === 6) this.noise(b, t, 0.12, 0.25, 'highpass', 1500);
      this.noise(b, t, 0.03, 0.06, 'highpass', 7000);
    } else if (m === 'day' && beat % 2 === 1) this.noise(b, t, 0.025, 0.025, 'highpass', 8000);
  }
}
