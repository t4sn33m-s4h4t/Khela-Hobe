/**
 * Tiny WebAudio sound effects — no audio files to ship.
 * The AudioContext is created lazily on the first user gesture (startGame /
 * any button tap) so browser autoplay rules are respected.
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.08, delay = 0): void {
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  /** Call from a user gesture so the context is allowed to start. */
  init(): void {
    getCtx();
  },
  click(): void {
    tone(820, 0.05, 'sine', 0.05);
  },
  deal(): void {
    tone(440, 0.06, 'triangle', 0.06);
  },
  play(): void {
    tone(520, 0.07, 'triangle', 0.08);
    tone(660, 0.06, 'triangle', 0.05, 0.05);
  },
  vote(): void {
    tone(660, 0.05, 'sine', 0.07);
  },
  win(): void {
    tone(523, 0.12, 'triangle', 0.08);
    tone(784, 0.16, 'triangle', 0.08, 0.09);
  },
  round(): void {
    tone(392, 0.1, 'triangle', 0.07);
    tone(523, 0.14, 'triangle', 0.07, 0.08);
  },
  lose(): void {
    tone(220, 0.14, 'sine', 0.06);
  },
};
