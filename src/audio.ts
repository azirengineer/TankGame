import type { GameEvent } from './game.ts';
import { settings } from './settings.ts';

let ctx: AudioContext | null = null;
// iOS chỉ cho phát tiếng sau khi người chơi chạm màn hình.
export function unlockAudio() { ctx ??= new AudioContext(); void ctx.resume(); }

function tone(from: number, to: number, time: number, type: OscillatorType, volume: number, delay = 0) {
  if (!ctx || settings.volume === 0) return;
  volume *= settings.volume / 8;
  const at = ctx.currentTime + delay, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + time);
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + time);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at); osc.stop(at + time);
}

export function playSound(type: GameEvent['type']) {
  switch (type) {
    case 'shoot': return tone(880, 330, 0.08, 'triangle', 0.12);
    case 'hit': return tone(260, 160, 0.05, 'triangle', 0.1);
    case 'bounce': return tone(700, 950, 0.05, 'sine', 0.06);
    case 'wall': return tone(1500, 2100, 0.09, 'sine', 0.08);
    case 'kill': return tone(300, 45, 0.28, 'sawtooth', 0.12);
    case 'hurt': return tone(190, 60, 0.35, 'square', 0.12);
    case 'beacon': tone(620, 310, 0.3, 'sine', 0.2); return tone(655, 325, 0.3, 'sine', 0.15);
    case 'pulse': return tone(140, 1200, 0.45, 'sine', 0.2);
    case 'charge': return tone(110, 520, 0.9, 'sawtooth', 0.1);
    case 'boom': tone(120, 35, 0.5, 'sawtooth', 0.2); return tone(420, 60, 0.25, 'square', 0.08);
    case 'warp': return tone(400, 1300, 0.16, 'sine', 0.1);
    case 'pickup': tone(660, 880, 0.09, 'triangle', 0.14); return tone(990, 1320, 0.14, 'triangle', 0.14, 0.08);
    case 'win': return [392, 494, 659, 880].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.15, i * 0.11));
    case 'lose': return [330, 277, 208].forEach((f, i) => tone(f, f * 0.9, 0.35, 'triangle', 0.15, i * 0.22));
  }
}
