// ============================================================================
// SOCIAL SPIN - AUDIO SYSTEM & BACKGROUND MUSIC ENGINE
// Provides streaming background rock loop with seamless looping, graceful
// fallback cascade (external -> local cached -> Web Audio synth), volume control,
// mute/unmute, and UI sound effects.
// ============================================================================

export type MusicState = 'playing' | 'paused' | 'loading' | 'error';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private synthInterval: any = null;
  private isSynthPlaying = false;

  // Background Audio Element
  private audioEl: HTMLAudioElement | null = null;
  private musicState: MusicState = 'paused';
  private primaryMusicUrl = '/audio/rock-loop.mp3';
  private fallbackMusicUrl = '/audio/rock-loop.mp3';
  private triedFallback = false;

  private isMuted = false;
  private volume = 0.5;
  private listeners: Array<() => void> = [];

  constructor() {
    if (typeof window !== 'undefined') {
      const savedMuted = localStorage.getItem('socialspin_muted');
      if (savedMuted !== null) {
        this.isMuted = savedMuted === 'true';
      }
      const savedVol = localStorage.getItem('socialspin_volume');
      if (savedVol !== null) {
        const v = parseFloat(savedVol);
        if (!isNaN(v) && v >= 0 && v <= 1) {
          this.volume = v;
        }
      }

      // Pause music when tab is hidden / page is unloaded; resume when visible again.
      let wasPlayingBeforeHide = false;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          wasPlayingBeforeHide = this.getIsMusicPlaying();
          if (wasPlayingBeforeHide) this.stopMusic();
        } else {
          if (wasPlayingBeforeHide && !this.isMuted) this.startMusic();
        }
      });
      window.addEventListener('pagehide', () => {
        this.stopMusic();
      });
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.warn('SoundEngine listener error:', err);
      }
    });
  }

  private initContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.musicGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume * 0.15, this.ctx.currentTime);
        this.sfxGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume * 0.4, this.ctx.currentTime);

        this.musicGain.connect(this.ctx.destination);
        this.sfxGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private initAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (this.audioEl) return this.audioEl;

    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = this.volume;
    audio.muted = this.isMuted;
    audio.src = this.primaryMusicUrl;

    audio.addEventListener('play', () => {
      this.musicState = 'playing';
      this.notify();
    });

    audio.addEventListener('pause', () => {
      this.musicState = 'paused';
      this.notify();
    });

    audio.addEventListener('waiting', () => {
      this.musicState = 'loading';
      this.notify();
    });

    audio.addEventListener('error', (e) => {
      console.warn('Social Spin audio loading error, trying fallback:', e);
      if (!this.triedFallback) {
        this.triedFallback = true;
        audio.src = this.fallbackMusicUrl;
        audio.load();
        audio.play().catch((err) => {
          console.warn('Fallback audio failed, using synth engine:', err);
          this.startSynthLounge();
        });
      } else {
        this.startSynthLounge();
      }
    });

    this.audioEl = audio;
    return audio;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    try {
      localStorage.setItem('socialspin_muted', String(muted));
    } catch {}

    if (this.audioEl) {
      this.audioEl.muted = muted;
    }

    if (this.ctx && this.musicGain && this.sfxGain) {
      const targetMusic = muted ? 0 : this.volume * 0.15;
      const targetSfx = muted ? 0 : this.volume * 0.4;
      this.musicGain.gain.linearRampToValueAtTime(targetMusic, this.ctx.currentTime + 0.05);
      this.sfxGain.gain.linearRampToValueAtTime(targetSfx, this.ctx.currentTime + 0.05);
    }

    this.notify();
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    try {
      localStorage.setItem('socialspin_volume', String(this.volume));
    } catch {}

    if (this.audioEl) {
      this.audioEl.volume = this.volume;
    }

    if (!this.isMuted && this.ctx && this.musicGain && this.sfxGain) {
      this.musicGain.gain.linearRampToValueAtTime(this.volume * 0.15, this.ctx.currentTime + 0.05);
      this.sfxGain.gain.linearRampToValueAtTime(this.volume * 0.4, this.ctx.currentTime + 0.05);
    }

    this.notify();
  }

  public getVolume(): number {
    return this.volume;
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public getMusicState(): MusicState {
    return this.musicState;
  }

  public getIsMusicPlaying(): boolean {
    return this.musicState === 'playing' || this.isSynthPlaying;
  }

  // Toggle Background Music playback
  public toggleMusic(): boolean {
    this.initContext();
    if (this.getIsMusicPlaying()) {
      this.stopMusic();
      return false;
    } else {
      this.startMusic();
      return true;
    }
  }

  // The admin panel never plays background music.
  private isAdminRoute(): boolean {
    return typeof window !== 'undefined' && /^\/(admin|support)/.test(window.location.pathname);
  }

  // Start background track
  public startMusic() {
    if (this.isAdminRoute()) {
      this.stopMusic();
      return;
    }
    this.initContext();
    const audio = this.initAudioElement();
    if (!audio) return;

    this.stopSynthLounge();

    audio.volume = this.volume;
    audio.muted = this.isMuted;

    audio.play().then(() => {
      if (this.isAdminRoute()) {
        this.stopMusic();
        return;
      }
      this.musicState = 'playing';
      this.notify();
    }).catch((err) => {
      console.warn('Playback error or autoplay policy prevented audio playback, activating synth fallback:', err);
      this.startSynthLounge();
    });
  }

  // Pause / Stop background track
  public stopMusic() {
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.stopSynthLounge();
    this.musicState = 'paused';
    this.notify();
  }

  // Web Audio Synth Lounge Fallback
  private startSynthLounge() {
    if (this.isAdminRoute()) return;
    this.initContext();
    if (!this.ctx || !this.musicGain) return;
    this.stopSynthLounge();
    this.isSynthPlaying = true;
    this.musicState = 'playing';
    this.notify();

    // Ambient chords (cyber wave lounge: Dm7 -> Bbmaj7 -> F -> C)
    const chords = [
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [116.54, 146.83, 174.61, 220.0], // Bbmaj7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [130.81, 164.81, 196.0, 246.94], // C
    ];

    let chordIdx = 0;
    const playNextChord = () => {
      if (!this.isSynthPlaying || !this.ctx || !this.musicGain) return;
      const notes = chords[chordIdx % chords.length];
      chordIdx++;

      notes.forEach((freq) => {
        const osc = this.ctx!.createOscillator();
        const noteGain = this.ctx!.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, this.ctx!.currentTime);

        noteGain.gain.setValueAtTime(0, this.ctx!.currentTime);
        noteGain.gain.linearRampToValueAtTime(0.04, this.ctx!.currentTime + 1.2);
        noteGain.gain.linearRampToValueAtTime(0, this.ctx!.currentTime + 3.8);

        osc.connect(noteGain);
        noteGain.connect(this.musicGain!);

        osc.start();
        osc.stop(this.ctx!.currentTime + 4.0);
      });
    };

    playNextChord();
    this.synthInterval = setInterval(playNextChord, 3800);
  }

  private stopSynthLounge() {
    this.isSynthPlaying = false;
    if (this.synthInterval) {
      clearInterval(this.synthInterval);
      this.synthInterval = null;
    }
  }

  // Sound Effect: Incoming / Outgoing Chat Message Chime
  public playMessageSound() {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.33, this.ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.15); // A5

    g.gain.setValueAtTime(0.3, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.35);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.35);
  }

  // Sound Effect: Button Click / Game Launch
  public playClickSound() {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.08);

    g.gain.setValueAtTime(0.2, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.08);
  }

  // Sound Effect: Points Won / Achievement Jingle
  public playWinSound() {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const startTime = this.ctx!.currentTime + idx * 0.09;

      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, startTime);

      g.gain.setValueAtTime(0.18, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.25);

      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(startTime);
      osc.stop(startTime + 0.25);
    });
  }
}

export const soundEngine = new SoundEngine();
