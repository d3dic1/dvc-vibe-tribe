/**
 * Sound for the archipelago: Kenney CC0 effects (public/assets/sfx) plus a soft
 * generative sunrise score made live with Web Audio, so there is no music file to load.
 */

const SFX = {
  click: "click_002",
  open: "bookOpen",
  close: "bookClose",
  flip: "bookFlip1",
  confirm: "confirmation_001",
  vote: "confirmation_002",
  unvote: "drop_002",
  select: "select_002",
  error: "error_004",
  whoosh: "maximize_006",
  pluck: "pluck_001",
  bong: "bong_001",
  glass: "glass_002",
  coins: "handleCoins",
  cloth: "cloth1",
  grow: "jingles_PIZZI04",
  arrive: "jingles_STEEL02",
  stamp: "impactWood_heavy_000",
  book: "bookPlace1",
  shutter: "metalLatch",
  land: "impactSoft_medium_000",
  toss: "clothBelt",
  chime: "impactBell_heavy_000",
  latch: "metalClick",
} as const;

/** island soundscapes, made live so there is nothing to download */
export type AmbKind = "cafe" | "keys" | "studio" | "water";
export const AMB_KINDS: AmbKind[] = ["cafe", "keys", "studio", "water"];
export type Sfx = keyof typeof SFX;

const STEPS = {
  grass: ["footstep_grass_000", "footstep_grass_001", "footstep_grass_002", "footstep_grass_003"],
  wood: ["footstep_wood_000", "footstep_wood_001", "footstep_wood_002", "footstep_wood_003"],
};

class Sound {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  sfxBus: GainNode | null = null;
  musicBus: GainNode | null = null;
  buffers = new Map<string, AudioBuffer>();
  loading = new Map<string, Promise<AudioBuffer | null>>();
  muted = false;
  musicOn = false;
  /** 0..1, saved in localStorage so it survives a refresh */
  musicVolume = 0.5;
  sfxVolume = 0.8;
  /** 0 day .. 1 night, and 0..1 rain, from the sky */
  night = 0;
  rain = 0;
  private noiseBuf: AudioBuffer | null = null;
  private rainGain: GainNode | null = null;
  private amb = new Map<AmbKind, { gain: GainNode; level: number }>();
  private version = 0;
  private timers: number[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    if (typeof window !== "undefined") {
      this.muted = localStorage.getItem("vt_muted") === "1";
      const mv = parseFloat(localStorage.getItem("vt_music_vol") ?? "");
      const sv = parseFloat(localStorage.getItem("vt_sfx_vol") ?? "");
      if (Number.isFinite(mv)) this.musicVolume = Math.min(1, Math.max(0, mv));
      if (Number.isFinite(sv)) this.sfxVolume = Math.min(1, Math.max(0, sv));
    }
  }

  /** a number that changes whenever a setting does, for useSyncExternalStore */
  snapshot() {
    return this.version;
  }
  private changed() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  setMusicVolume(v: number) {
    this.musicVolume = Math.min(1, Math.max(0, v));
    localStorage.setItem("vt_music_vol", this.musicVolume.toFixed(2));
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(this.musicLevel(), this.ctx.currentTime, 0.08);
    this.changed();
  }

  setSfxVolume(v: number) {
    this.sfxVolume = Math.min(1, Math.max(0, v));
    localStorage.setItem("vt_sfx_vol", this.sfxVolume.toFixed(2));
    if (this.sfxBus && this.ctx) this.sfxBus.gain.setTargetAtTime(this.sfxVolume * 0.7, this.ctx.currentTime, 0.05);
    this.changed();
  }

  /** the intro lifts the score; music volume still scales it */
  private boost = 1;
  setBoost(b: number) {
    this.boost = b;
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(this.musicLevel(), this.ctx.currentTime, 1.2);
  }
  private musicLevel() {
    // squared so the slider feels even to the ear
    return this.musicVolume * this.musicVolume * 1.1 * this.boost;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /** must run inside a user gesture */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume * 0.7;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.0;
      this.musicBus.connect(this.master);
      for (const n of [...Object.values(SFX), ...STEPS.grass, ...STEPS.wood]) this.load(n);
      this.startMusic();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem("vt_muted", m ? "1" : "0");
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.15);
    this.changed();
  }

  private load(name: string) {
    if (!this.ctx) return Promise.resolve(null);
    const hit = this.loading.get(name);
    if (hit) return hit;
    const p = fetch(`/assets/sfx/${name}.ogg`)
      .then((r) => r.arrayBuffer())
      .then((b) => this.ctx!.decodeAudioData(b))
      .then((buf) => {
        this.buffers.set(name, buf);
        return buf;
      })
      .catch(() => null);
    this.loading.set(name, p);
    return p;
  }

  private playBuffer(name: string, vol = 1, rate = 1) {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfxBus);
    src.start();
  }

  play(s: Sfx, vol = 1) {
    this.playBuffer(SFX[s], vol, 0.96 + Math.random() * 0.08);
  }

  step(surface: "grass" | "wood") {
    const list = STEPS[surface];
    this.playBuffer(list[Math.floor(Math.random() * list.length)], surface === "wood" ? 0.32 : 0.22, 0.9 + Math.random() * 0.2);
  }

  /* ---------- generative sunrise score ---------- */

  private startMusic() {
    const ctx = this.ctx!;
    const bus = this.musicBus!;
    this.musicOn = true;
    bus.gain.setTargetAtTime(this.musicLevel(), ctx.currentTime, 3);

    // a long, soft reverb made from decaying noise
    const verb = ctx.createConvolver();
    const len = ctx.sampleRate * 3.5;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    verb.connect(wet).connect(bus);

    // wind: filtered noise breathing slowly
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = "bandpass";
    wf.frequency.value = 500;
    wf.Q.value = 0.6;
    const wg = ctx.createGain();
    wg.gain.value = 0.035;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain).connect(wf.frequency);
    wind.connect(wf).connect(wg).connect(bus);
    wind.start();
    lfo.start();

    // chords: Fmaj9, Am7, Dm9, Bbmaj7#11 — slow pads in D major-ish dawn colours
    const chords = [
      [53, 57, 60, 64, 67],
      [57, 60, 64, 67, 72],
      [50, 57, 60, 64, 65],
      [46, 53, 57, 62, 64],
    ];
    // after dark: lower, rounder chords (Am9, Fmaj7, G6, Em7) and a sparser music box
    const nightChords = [
      [45, 52, 57, 60, 64],
      [41, 48, 53, 57, 64],
      [43, 50, 55, 59, 64],
      [40, 47, 52, 55, 62],
    ];
    const scale = [62, 64, 65, 67, 69, 72, 74, 76, 77, 79, 81];
    const nightScale = [57, 59, 60, 62, 64, 67, 69, 71, 72];
    const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    let bar = 0;
    const barLen = 6.4;

    const pad = (notes: number[], t: number) => {
      notes.forEach((n, i) => {
        const o = ctx.createOscillator();
        o.type = i % 2 ? "triangle" : "sine";
        o.frequency.value = hz(n);
        o.detune.value = (Math.random() - 0.5) * 8;
        const f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 1400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.03, t + 2.2);
        g.gain.linearRampToValueAtTime(0.022, t + barLen - 1);
        g.gain.linearRampToValueAtTime(0, t + barLen + 1.6);
        o.connect(f).connect(g);
        g.connect(bus);
        g.connect(verb);
        o.start(t);
        o.stop(t + barLen + 1.8);
      });
    };
    const bell = (n: number, t: number, v = 0.05) => {
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o.type = "sine";
      o2.type = "sine";
      o.frequency.value = hz(n);
      o2.frequency.value = hz(n) * 3.01;
      const g = ctx.createGain();
      const g2 = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      g2.gain.value = 0.18;
      o2.connect(g2).connect(g);
      o.connect(g);
      g.connect(bus);
      g.connect(verb);
      o.start(t);
      o2.start(t);
      o.stop(t + 2.8);
      o2.stop(t + 2.8);
    };

    const schedule = () => {
      if (!this.ctx) return;
      const t = ctx.currentTime + 0.1;
      const dark = this.night > 0.55;
      const chord = (dark ? nightChords : chords)[bar % chords.length];
      pad(chord, t);
      // a sparse music-box line that never repeats exactly
      const notes = dark ? 2 + Math.floor(Math.random() * 3) : 3 + Math.floor(Math.random() * 4);
      const sc = dark ? nightScale : scale;
      for (let i = 0; i < notes; i++) {
        if (Math.random() < (dark ? 0.35 : 0.25)) continue;
        const pick = Math.random() < 0.55 ? chord[Math.floor(Math.random() * chord.length)] + 12 : sc[Math.floor(Math.random() * sc.length)];
        bell(pick, t + 0.4 + i * (barLen / notes) + Math.random() * 0.2, (0.035 + Math.random() * 0.02) * (dark ? 0.75 : 1));
      }
      bar++;
    };
    schedule();
    this.timers.push(window.setInterval(schedule, barLen * 1000));
    // a gull now and then
    this.timers.push(
      window.setInterval(() => {
        if (Math.random() < 0.5 || !this.ctx || this.night > 0.4 || this.rain > 0.4) return;
        const t0 = ctx.currentTime;
        for (let k = 0; k < 2; k++) {
          const o = ctx.createOscillator();
          o.type = "triangle";
          const g = ctx.createGain();
          const s = t0 + k * 0.32;
          o.frequency.setValueAtTime(1500, s);
          o.frequency.exponentialRampToValueAtTime(900, s + 0.25);
          g.gain.setValueAtTime(0, s);
          g.gain.linearRampToValueAtTime(0.012, s + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, s + 0.28);
          o.connect(g);
          g.connect(verb);
          o.start(s);
          o.stop(s + 0.3);
        }
      }, 9000),
    );
    // crickets after dark
    this.timers.push(
      window.setInterval(() => {
        if (!this.ctx || this.night < 0.6 || this.rain > 0.5 || Math.random() < 0.3) return;
        const t0 = ctx.currentTime;
        const f = 4200 + Math.random() * 900;
        for (let k = 0; k < 3; k++) {
          const o = ctx.createOscillator();
          o.frequency.value = f;
          const g = ctx.createGain();
          const s = t0 + k * 0.075;
          g.gain.setValueAtTime(0, s);
          g.gain.linearRampToValueAtTime(0.006 * this.night, s + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, s + 0.05);
          o.connect(g).connect(bus);
          o.start(s);
          o.stop(s + 0.06);
        }
      }, 700),
    );
    // rain: soft filtered noise, faded by setAtmosphere
    const rn = ctx.createBufferSource();
    rn.buffer = this.noise();
    rn.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = "lowpass";
    rf.frequency.value = 2600;
    const rh = ctx.createBiquadFilter();
    rh.type = "highpass";
    rh.frequency.value = 300;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rn.connect(rf).connect(rh).connect(this.rainGain).connect(this.master!);
    rn.start();
  }

  private noise() {
    if (!this.noiseBuf && this.ctx) {
      const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    return this.noiseBuf!;
  }

  /** the sky tells the score whether it is night and raining */
  setAtmosphere(night: number, rain: number) {
    this.night = night;
    this.rain = rain;
    if (this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(rain * 0.05 * this.sfxVolume, this.ctx.currentTime, 1);
  }

  /** a short burst of shaped noise into the effects bus */
  private burst(t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 0.8, dest?: AudioNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest ?? this.sfxBus!);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** a launch firework: whistle up, boom, crackle. vol falls off with distance */
  firework(vol = 1) {
    if (!this.ctx || !this.sfxBus || this.muted || vol < 0.03) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(700, t);
    o.frequency.exponentialRampToValueAtTime(2400, t + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.025 * vol, t + 0.1);
    g.gain.linearRampToValueAtTime(0, t + 0.95);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 1);
    this.burst(t + 1, 1.3, 0.5 * vol, "lowpass", 320, 0.5);
    for (let i = 0; i < 14; i++) this.burst(t + 1.15 + Math.random() * 0.9, 0.04, 0.12 * vol, "highpass", 4000);
  }

  /** a cloud whale singing: two slow, gliding calls with a long echo */
  whale(vol = 1) {
    if (!this.ctx || !this.sfxBus || this.muted || vol < 0.03) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    // echo: a feedback delay through a lowpass, so it sounds far away and huge
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.62;
    const fb = ctx.createGain();
    fb.gain.value = 0.45;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    delay.connect(lp).connect(fb).connect(delay);
    const out = ctx.createGain();
    out.gain.value = 0.9;
    lp.connect(out).connect(this.sfxBus);
    const calls: [number, number, number, number][] = [
      // start, length, from Hz, peak Hz
      [0, 2.6, 190, 430],
      [2.9, 3.4, 320, 150],
    ];
    for (const [st, len, f0, f1] of calls) {
      const t = t0 + st;
      for (const [mult, lvl] of [[1, 1], [2.01, 0.25]] as const) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(f0 * mult, t);
        o.frequency.exponentialRampToValueAtTime(f1 * mult, t + len * 0.55);
        o.frequency.exponentialRampToValueAtTime(((f0 + f1) / 2) * mult, t + len);
        const vib = ctx.createOscillator();
        vib.frequency.value = 5.2;
        const vg = ctx.createGain();
        vg.gain.value = 6 * mult;
        vib.connect(vg).connect(o.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.05 * vol * lvl, t + len * 0.3);
        g.gain.setValueAtTime(0.05 * vol * lvl, t + len * 0.7);
        g.gain.linearRampToValueAtTime(0, t + len);
        o.connect(g);
        g.connect(this.sfxBus);
        g.connect(delay);
        o.start(t);
        vib.start(t);
        o.stop(t + len + 0.05);
        vib.stop(t + len + 0.05);
      }
    }
    setTimeout(() => out.disconnect(), 14000);
  }

  /** the balloon burner roaring */
  burner(dur = 1) {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    this.burst(this.ctx.currentTime, dur, 0.22, "bandpass", 420, 0.6);
  }

  /* ---------- island soundscapes ---------- */

  /** levels 0..1 per kind, from how close you are to islands of that kind */
  ambience(levels: Partial<Record<AmbKind, number>>) {
    if (!this.ctx || !this.sfxBus) return;
    for (const k of AMB_KINDS) {
      const lv = Math.min(1, Math.max(0, levels[k] ?? 0));
      let a = this.amb.get(k);
      if (!a && lv > 0.01) a = this.startAmb(k);
      if (!a) continue;
      a.level = lv;
      a.gain.gain.setTargetAtTime(lv, this.ctx.currentTime, 0.35);
    }
  }

  private startAmb(kind: AmbKind) {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.sfxBus!);
    const entry = { gain, level: 0 };
    this.amb.set(kind, entry);
    const loopNoise = (type: BiquadFilterType, freq: number, q: number, vol: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise();
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(f).connect(g).connect(gain);
      src.start();
      return { f, g };
    };
    const live = () => entry.level > 0.02 && !this.muted;
    if (kind === "cafe") {
      // a room of murmuring voices: bandpassed noise swelling like conversation, and cups on saucers
      const { g } = loopNoise("bandpass", 520, 1.4, 0.05);
      this.timers.push(
        window.setInterval(() => {
          if (!this.ctx) return;
          g.gain.setTargetAtTime(0.03 + Math.random() * 0.05, ctx.currentTime, 0.25);
          if (live() && Math.random() < 0.3) {
            const o = ctx.createOscillator();
            o.frequency.value = 2400 + Math.random() * 1600;
            const cg = ctx.createGain();
            const t = ctx.currentTime;
            cg.gain.setValueAtTime(0.02, t);
            cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
            o.connect(cg).connect(gain);
            o.start(t);
            o.stop(t + 0.3);
          }
        }, 420),
      );
    } else if (kind === "keys") {
      // someone typing in bursts
      let typing = 0;
      this.timers.push(
        window.setInterval(() => {
          if (!live()) return;
          if (typing <= 0) {
            if (Math.random() < 0.08) typing = 6 + Math.floor(Math.random() * 22);
            return;
          }
          typing--;
          if (Math.random() < 0.85) this.burst(ctx.currentTime + Math.random() * 0.04, 0.03, 0.18, "highpass", 2200 + Math.random() * 1500, 0.7, gain);
        }, 95),
      );
    } else if (kind === "studio") {
      // a warm amp hum and a muffled beat through the wall
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = 98;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 260;
      const hg = ctx.createGain();
      hg.gain.value = 0.02;
      o.connect(lp).connect(hg).connect(gain);
      o.start();
      let beat = 0;
      this.timers.push(
        window.setInterval(() => {
          if (!live()) return;
          const t = ctx.currentTime;
          const k = ctx.createOscillator();
          k.frequency.setValueAtTime(90, t);
          k.frequency.exponentialRampToValueAtTime(42, t + 0.18);
          const kg = ctx.createGain();
          kg.gain.setValueAtTime(beat % 2 ? 0.07 : 0.11, t);
          kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
          k.connect(kg).connect(gain);
          k.start(t);
          k.stop(t + 0.32);
          if (beat % 2) this.burst(t, 0.06, 0.05, "highpass", 6000, 0.7, gain);
          beat++;
        }, 652),
      );
    } else {
      // trickling water
      const { f } = loopNoise("bandpass", 2600, 2.2, 0.06);
      loopNoise("highpass", 5000, 0.5, 0.012);
      this.timers.push(
        window.setInterval(() => {
          if (!this.ctx) return;
          f.frequency.setTargetAtTime(1800 + Math.random() * 2200, ctx.currentTime, 0.06);
        }, 120),
      );
    }
    return entry;
  }
}

export const sound = new Sound();
