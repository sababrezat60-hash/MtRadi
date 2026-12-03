export interface WalkieChannel {
  id: string;
  slotIndex: number;
  code: string;
  name: string;
  audioUrl?: string;
  fileName?: string;
}

export const CHANNEL_15_5_ASSET =
  '/assets/aistudio/f910b0164a0c0e6c306c9b173ca1cd49_96e6e925.mp4';

export const CHANNEL_24_4_ASSET =
  '/assets/aistudio/7a98b90f988be62b96b9e03e324d9129_7e925229.mp4';

export const CHANNEL_99_9_ASSET =
  '/assets/aistudio/2c04e7f4de6d15f4150f6c941066fb86_1a33c8f4.mp4';

export const CHANNEL_10_ASSET =
  '/assets/aistudio/c61c8d79095e9ea40fcce366c5fc710e_75b49df0.mp4';

export const CHANNEL_67_8_ASSET =
  '/assets/aistudio/1ceff7837ec07d9616652e8b9537d481_c4c2b609.mp4';

export const DEFAULT_WALKIE_CHANNELS: WalkieChannel[] = [
  { id: 'slot-1', slotIndex: 0, code: '101', name: 'قناة العمليات الرئيسية' },
  { id: 'slot-2', slotIndex: 1, code: '205', name: 'دورية القطاع الشمالي' },
  { id: 'slot-3', slotIndex: 2, code: '404', name: 'إشارة مشفرة' },
  { id: 'slot-4', slotIndex: 3, code: '777', name: 'نداء الطوارئ' },
  { id: 'slot-5', slotIndex: 4, code: '0808', name: 'موجة خاصة' },
  {
    id: 'slot-6',
    slotIndex: 5,
    code: '15.5',
    name: 'رسالة استغاثة - عبد الصمد',
    audioUrl: CHANNEL_15_5_ASSET,
    fileName: 'تسجيل عبد الصمد القرشي (15.5)',
  },
  {
    id: 'slot-7',
    slotIndex: 6,
    code: '24.4',
    name: 'تحذير البلدة الغامضة',
    audioUrl: CHANNEL_24_4_ASSET,
    fileName: 'نداء الناجين - روكسوود (24.4)',
  },
  {
    id: 'slot-8',
    slotIndex: 7,
    code: '99.9',
    name: 'رسالة فلاديمير - بوليتو',
    audioUrl: CHANNEL_99_9_ASSET,
    fileName: 'رسالة فلاديمير أنطونيوس (99.9)',
  },
  {
    id: 'slot-9',
    slotIndex: 8,
    code: '10',
    name: 'رسالة المحصل للمحقق',
    audioUrl: CHANNEL_10_ASSET,
    fileName: 'رسالة المحصل - روكسوود (10)',
  },
  {
    id: 'slot-10',
    slotIndex: 9,
    code: '67.8',
    name: 'نداء الميناء - كيلر',
    audioUrl: CHANNEL_67_8_ASSET,
    fileName: 'تسجيل الميناء - كيلر (67.8)',
  },
];

interface CustomChannelNode {
  id: string;
  audioUrl: string;
  audio: HTMLMediaElement;
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
}

class WalkieAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private radioBus: GainNode | null = null;
  private staticGain: GainNode | null = null;
  private staticSource: AudioBufferSourceNode | null = null;
  private synthGain: GainNode | null = null;
  private pttCarrierGain: GainNode | null = null;

  private customNodes: Map<string, CustomChannelNode> = new Map();
  private schedulerId: number | null = null;
  private stepCount = 0;
  private initialized = false;

  private powerOn = false;
  private volume = 0.7;
  private activeChannelId: string | null = null;
  private activeChannelSlot = 0;
  private pttPressed = false;
  private channels: WalkieChannel[] = DEFAULT_WALKIE_CHANNELS;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.initialized) {
      this.setupGraph();
      this.initialized = true;
    }

    return this.ctx;
  }

  private setupGraph() {
    if (!this.ctx) return;
    const ctx = this.ctx;

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.65;
    this.sfxGain.connect(ctx.destination);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0;

    // Authentic handheld police radio speaker EQ (tight midrange vocal/comms presence)
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 260;

    const midPresence = ctx.createBiquadFilter();
    midPresence.type = 'peaking';
    midPresence.frequency.value = 1350;
    midPresence.Q.value = 1.1;
    midPresence.gain.value = 3.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4600;
    lp.Q.value = 0.7;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.006;
    comp.release.value = 0.14;

    this.radioBus = ctx.createGain();
    this.radioBus.gain.value = 1;

    this.radioBus.connect(hp);
    hp.connect(midPresence);
    midPresence.connect(lp);
    lp.connect(comp);
    comp.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // VHF Static Noise Generator
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      let sample = (white * 0.55 + last * 0.85) * 0.16;
      if (Math.random() < 0.0012) {
        sample += (Math.random() * 2 - 1) * 0.25;
      }
      data[i] = Math.max(-1, Math.min(1, sample));
    }

    this.staticSource = ctx.createBufferSource();
    this.staticSource.buffer = buffer;
    this.staticSource.loop = true;

    const staticBp = ctx.createBiquadFilter();
    staticBp.type = 'bandpass';
    staticBp.frequency.value = 1650;
    staticBp.Q.value = 0.75;

    this.staticGain = ctx.createGain();
    this.staticGain.gain.value = 0;

    this.staticSource.connect(staticBp);
    staticBp.connect(this.staticGain);
    this.staticGain.connect(this.radioBus);
    this.staticSource.start();

    // Built-in synthesized channel bus
    this.synthGain = ctx.createGain();
    this.synthGain.gain.value = 0;
    this.synthGain.connect(this.radioBus);

    // Subtle TX carrier hum when holding PTT
    const carrierOsc = ctx.createOscillator();
    carrierOsc.type = 'sine';
    carrierOsc.frequency.value = 115;
    this.pttCarrierGain = ctx.createGain();
    this.pttCarrierGain.gain.value = 0;
    carrierOsc.connect(this.pttCarrierGain);
    this.pttCarrierGain.connect(this.radioBus);
    carrierOsc.start();

    // Wire any pending custom audio nodes
    this.customNodes.forEach((node) => {
      if (!node.source) {
        try {
          node.source = ctx.createMediaElementSource(node.audio);
          node.gain = ctx.createGain();
          node.gain.gain.value = 0;
          node.source.connect(node.gain);
          node.gain.connect(this.radioBus!);
        } catch {
          // ignore if already attached
        }
      }
    });

    this.startScheduler();
    this.updateMix();
  }

  public syncChannels(channels: WalkieChannel[]) {
    this.channels = channels;

    const activeCustomUrls = new Map<string, string>();
    channels.forEach((ch) => {
      if (ch.audioUrl) {
        activeCustomUrls.set(ch.id, ch.audioUrl);
      }
    });

    // Clean up removed or replaced custom audio nodes
    for (const [id, node] of this.customNodes.entries()) {
      const expectedUrl = activeCustomUrls.get(id);
      if (!expectedUrl || expectedUrl !== node.audioUrl) {
        node.audio.pause();
        node.audio.src = '';
        node.gain?.disconnect();
        this.customNodes.delete(id);
      }
    }

    // Create new custom audio/video media nodes
    channels.forEach((ch) => {
      if (ch.audioUrl && !this.customNodes.has(ch.id)) {
        const isVideoContainer = ch.audioUrl.toLowerCase().includes('.mp4');
        const mediaEl: HTMLMediaElement = isVideoContainer
          ? document.createElement('video')
          : new Audio();
        mediaEl.src = ch.audioUrl;
        mediaEl.loop = true;
        mediaEl.preload = 'auto';
        if (mediaEl instanceof HTMLVideoElement) {
          mediaEl.playsInline = true;
        }

        let source: MediaElementAudioSourceNode | null = null;
        let gain: GainNode | null = null;

        if (this.ctx && this.radioBus) {
          source = this.ctx.createMediaElementSource(mediaEl);
          gain = this.ctx.createGain();
          gain.gain.value = 0;
          source.connect(gain);
          gain.connect(this.radioBus);
        }

        this.customNodes.set(ch.id, {
          id: ch.id,
          audioUrl: ch.audioUrl,
          audio: mediaEl,
          source,
          gain,
        });
      }
    });

    this.updateMix();
  }

  public updateState(params: {
    powerOn: boolean;
    volume: number;
    activeChannel: WalkieChannel | null;
    pttPressed: boolean;
  }) {
    const prevChannelId = this.activeChannelId;
    this.powerOn = params.powerOn;
    this.volume = params.volume;
    this.activeChannelId = params.activeChannel?.id ?? null;
    this.activeChannelSlot = params.activeChannel?.slotIndex ?? 0;
    this.pttPressed = params.pttPressed;

    if (params.powerOn) {
      this.ensureContext();
    }

    // Restart attached recording from the beginning whenever newly locking onto a channel
    if (
      params.powerOn &&
      this.activeChannelId &&
      this.activeChannelId !== prevChannelId
    ) {
      const node = this.customNodes.get(this.activeChannelId);
      if (node) {
        try {
          node.audio.currentTime = 0;
        } catch {
          // ignore if metadata not loaded yet
        }
      }
    }

    this.updateMix();
  }

  private updateMix() {
    if (!this.ctx || !this.masterGain || !this.staticGain || !this.synthGain) return;
    const now = this.ctx.currentTime;

    const targetMaster = this.powerOn ? Math.pow(this.volume, 1.3) * 0.95 : 0;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.02);

    const activeCh = this.activeChannelId
      ? this.channels.find((c) => c.id === this.activeChannelId) ?? null
      : null;

    const hasValidChannel = Boolean(this.powerOn && activeCh);
    const hasCustomAudio = Boolean(activeCh?.audioUrl && this.customNodes.has(activeCh.id));

    // Static plays when powered ON and NOT locked onto a valid channel (and paused while transmitting PTT)
    const staticLevel =
      !this.powerOn || this.pttPressed
        ? 0
        : hasValidChannel
        ? 0
        : 0.34;
    this.staticGain.gain.setTargetAtTime(staticLevel, now, 0.025);

    // Built-in tactical stream plays if valid channel has no custom file uploaded
    const synthLevel =
      hasValidChannel && !hasCustomAudio && !this.pttPressed ? 0.72 : 0;
    this.synthGain.gain.setTargetAtTime(synthLevel, now, 0.025);

    // Subtle carrier hum during PTT press
    if (this.pttCarrierGain) {
      this.pttCarrierGain.gain.setTargetAtTime(
        this.powerOn && this.pttPressed ? 0.045 : 0,
        now,
        0.015
      );
    }

    // Custom MP3/WAV channels
    this.customNodes.forEach((node, id) => {
      const isPlayingThis =
        hasValidChannel && activeCh?.id === id && !this.pttPressed;
      if (node.gain) {
        node.gain.gain.setTargetAtTime(isPlayingThis ? 0.9 : 0, now, 0.025);
      }

      if (this.powerOn && activeCh?.id === id) {
        if (node.audio.paused) {
          void node.audio.play().catch(() => {});
        }
      } else if (!node.audio.paused) {
        node.audio.pause();
      }
    });
  }

  /**
   * Top rotary switch ON/OFF mechanical click + brief VHF wake chirp
   */
  public playPowerSwitch(turningOn: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Mechanical detent snap
    const snapLen = Math.floor(ctx.sampleRate * 0.018);
    const snapBuf = ctx.createBuffer(1, snapLen, ctx.sampleRate);
    const d = snapBuf.getChannelData(0);
    for (let i = 0; i < snapLen; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.002));
    }
    const src = ctx.createBufferSource();
    src.buffer = snapBuf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = turningOn ? 2300 : 1750;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.85, now);
    g.gain.exponentialRampToValueAtTime(0.01, now + 0.018);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);

    if (turningOn) {
      // Short Motorola-style power-on self-test chirp
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now + 0.06);
      osc.frequency.setValueAtTime(1560, now + 0.12);

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, now + 0.055);
      cg.gain.linearRampToValueAtTime(0.18, now + 0.065);
      cg.gain.setValueAtTime(0.18, now + 0.16);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(cg);
      cg.connect(this.sfxGain);
      osc.start(now + 0.055);
      osc.stop(now + 0.23);
    }
  }

  /**
   * Crisp tactile keypad beep
   */
  public playKeyBeep(type: 'digit' | 'confirm' | 'clear') {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';

    if (type === 'digit') {
      osc.frequency.setValueAtTime(1420, now);
    } else if (type === 'confirm') {
      osc.frequency.setValueAtTime(1780, now);
    } else {
      osc.frequency.setValueAtTime(920, now);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.15, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Short rejection alert beep for "NO SIGNAL"
   */
  public playNoSignalBeep() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    [0, 0.13].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 390, now + offset);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.14, now + offset + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.095);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });
  }

  /**
   * Affirmative dual-tone lock chime when valid channel connects
   */
  public playChannelConnectBeep() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    [1040, 1560].forEach((freq, idx) => {
      const t = now + idx * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  /**
   * Dramatic override glitch + breach alert when all channels are entered
   */
  public playHackAlarm() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // 1. Digital radio interference burst
    const noiseLen = Math.floor(ctx.sampleRate * 0.28);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.12));
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.35, now);
    ng.gain.exponentialRampToValueAtTime(0.01, now + 0.28);
    noiseSrc.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    noiseSrc.start(now);

    // 2. Three descending tactical breach tones
    [0, 0.24, 0.48].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.18);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1900;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  /**
   * PTT Side Button Press & Release (Tactile click + Roger Beep / Squelch Tail)
   */
  public playPttPress() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // PTT key-up squelch burst + permit tone
    const len = Math.floor(ctx.sampleRate * 0.045);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.014));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.005, now + 0.045);

    src.connect(g);
    g.connect(this.sfxGain);
    src.start(now);

    // Classic TX permit chirp
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1850, now + 0.02);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.001, now + 0.02);
    og.gain.linearRampToValueAtTime(0.16, now + 0.026);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now + 0.02);
    osc.stop(now + 0.085);
  }

  public playPttRelease() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Classic walkie-talkie Roger Beep + short squelch tail
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.001, now);
    og.gain.linearRampToValueAtTime(0.15, now + 0.005);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.095);

    // Squelch tail noise burst
    const len = Math.floor(ctx.sampleRate * 0.09);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.028));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.24, now + 0.05);
    sg.gain.exponentialRampToValueAtTime(0.005, now + 0.14);

    src.connect(bp);
    bp.connect(sg);
    sg.connect(this.sfxGain);
    src.start(now + 0.05);
  }

  /**
   * 5 Built-in distinct realistic tactical radio streams when no custom file is uploaded
   */
  private startScheduler() {
    if (this.schedulerId !== null) return;

    this.schedulerId = window.setInterval(() => {
      if (!this.ctx || !this.powerOn || !this.activeChannelId || this.pttPressed || !this.synthGain) {
        this.stepCount = (this.stepCount + 1) % 32;
        return;
      }

      const activeCh = this.channels.find((c) => c.id === this.activeChannelId);
      if (!activeCh || activeCh.audioUrl) {
        this.stepCount = (this.stepCount + 1) % 32;
        return;
      }

      const now = this.ctx.currentTime + 0.02;
      const step = this.stepCount;
      const slot = activeCh.slotIndex % 5;

      if (slot === 0) {
        // Channel 1 (101 - Main Ops): Dispatch repeater telemetry & Morse ID bursts
        if (step % 8 === 0) {
          this.playRadioTone(880, now, 0.07, 0.15, this.synthGain);
          this.playRadioTone(1174, now + 0.09, 0.08, 0.15, this.synthGain);
        }
        if (step % 16 === 4) {
          // Short burst of simulated radio voice cadence (formant-filtered chatter pulse)
          this.playVoiceCadenceBurst(now, 145, this.synthGain);
        }
      } else if (slot === 1) {
        // Channel 2 (205 - Northern Sector Patrol): Patrol carrier + periodic check-in squelch
        if (step % 12 === 0) {
          this.playVoiceCadenceBurst(now, 125, this.synthGain);
        }
        if (step % 12 === 3) {
          this.playRadioTone(1046, now, 0.09, 0.14, this.synthGain);
        }
      } else if (slot === 2) {
        // Channel 3 (404 - Encrypted Signal): Digital FSK / P25 data scramble pulse
        const freqs = [960, 1440, 1200, 1680, 1080, 1560];
        if (step % 2 === 0) {
          const f = freqs[(step / 2) % freqs.length];
          this.playRadioTone(f, now, 0.055, 0.11, this.synthGain, 'square');
        }
      } else if (slot === 3) {
        // Channel 4 (777 - Emergency Call): Priority tactical hi-lo alert beacon
        if (step % 4 === 0) {
          this.playRadioTone(932, now, 0.14, 0.16, this.synthGain);
          this.playRadioTone(698, now + 0.16, 0.14, 0.16, this.synthGain);
        }
      } else {
        // Channel 5 (0808 - Special Channel): Low-band tactical covert pulse
        if (step % 6 === 0) {
          this.playRadioTone(523.25, now, 0.18, 0.14, this.synthGain);
        } else if (step % 6 === 2) {
          this.playRadioTone(659.25, now, 0.12, 0.11, this.synthGain);
        }
      }

      this.stepCount = (this.stepCount + 1) % 32;
    }, 240);
  }

  private playRadioTone(
    freq: number,
    time: number,
    dur: number,
    vol: number,
    dest: AudioNode,
    wave: OscillatorType = 'sine'
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playVoiceCadenceBurst(time: number, basePitch: number, dest: AudioNode) {
    if (!this.ctx) return;
    // Simulates short squelch-gated dispatcher syllables without fake TTS
    const syllables = [0, 0.11, 0.24, 0.34];
    syllables.forEach((offset, i) => {
      if (!this.ctx) return;
      const t = time + offset;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(basePitch + (i % 2 === 0 ? 18 : -10), t);

      const formant = this.ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(850 + i * 240, t);
      formant.Q.value = 3.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

      osc.connect(formant);
      formant.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  public dispose() {
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.customNodes.forEach((n) => n.audio.pause());
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}

export const walkieAudio = new WalkieAudioEngine();
