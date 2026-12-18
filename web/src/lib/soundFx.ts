// =============================================================================
// TASTE OF VIETNAM — WEB AUDIO SOUND EFFECTS ENGINE
// Pure synthesized UI & playful culinary sounds (zero external MP3 dependencies,
// offline-ready, respects user mute toggle in localStorage).
// =============================================================================

export type SoundKind = 'wheelTick' | 'shake' | 'boxPop' | 'reveal' | 'notify' | 'tap' | 'danger';

const STORAGE_KEY = 'tov_sound_enabled';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === null ? true : v === '1';
  } catch {
    return true;
  }
}

export function setSoundEnabled(next: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    // ignore
  }
}

function playTone(
  ctx: AudioContext,
  {
    freq,
    endFreq,
    type = 'sine',
    start = 0,
    duration = 0.12,
    gain = 0.08,
  }: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    start?: number;
    duration?: number;
    gain?: number;
  }
) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + Math.min(0.012, duration * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSound(kind: SoundKind): void {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;

  try {
    if (kind === 'tap') {
      playTone(ctx, { freq: 640, endFreq: 420, type: 'triangle', duration: 0.035, gain: 0.045 });
      return;
    }
    if (kind === 'wheelTick') {
      playTone(ctx, { freq: 920, endFreq: 280, type: 'triangle', duration: 0.028, gain: 0.065 });
      return;
    }
    if (kind === 'shake') {
      // Rhythmic woody bamboo stick rattle ("lách cách")
      const hits = [
        { s: 0.0, f: 1450, ef: 820, g: 0.055 },
        { s: 0.055, f: 1850, ef: 980, g: 0.065 },
        { s: 0.12, f: 1280, ef: 740, g: 0.05 },
        { s: 0.175, f: 2100, ef: 1120, g: 0.06 },
      ];
      for (const h of hits) {
        playTone(ctx, { freq: h.f, endFreq: h.ef, type: 'triangle', start: h.s, duration: 0.042, gain: h.g });
      }
      return;
    }
    if (kind === 'boxPop') {
      playTone(ctx, { freq: 290, endFreq: 860, type: 'sine', start: 0, duration: 0.14, gain: 0.09 });
      playTone(ctx, { freq: 1046.5, endFreq: 1318.5, type: 'triangle', start: 0.1, duration: 0.18, gain: 0.07 });
      return;
    }
    if (kind === 'reveal') {
      // Warm Vietnamese pentatonic celebratory chime (C5-D5-E5-G5-C6)
      const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        playTone(ctx, { freq: f, type: 'sine', start: idx * 0.065, duration: 0.28, gain: 0.065 });
      });
      return;
    }
    if (kind === 'notify') {
      playTone(ctx, { freq: 880, type: 'sine', start: 0, duration: 0.14, gain: 0.05 });
      playTone(ctx, { freq: 1174.66, type: 'sine', start: 0.08, duration: 0.22, gain: 0.045 });
      return;
    }
    if (kind === 'danger') {
      playTone(ctx, { freq: 340, endFreq: 260, type: 'triangle', start: 0, duration: 0.11, gain: 0.06 });
      playTone(ctx, { freq: 260, endFreq: 210, type: 'triangle', start: 0.11, duration: 0.14, gain: 0.05 });
    }
  } catch {
    // ignore audio playback restrictions
  }
}
