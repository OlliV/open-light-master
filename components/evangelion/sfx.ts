/**
 * Subtle synthesized 1995 command-console Web Audio SFX (off by default,
 * toggled in the top bar like Materia UI). Zero audio assets required.
 */

type SfxKind = "click" | "select" | "confirm" | "alert" | "cut";

let audioCtx: AudioContext | null = null;
let sfxEnabled = false;

export function setSfxEnabled(on: boolean) {
  sfxEnabled = on;
}

export function playSfx(kind: SfxKind = "click") {
  if (!sfxEnabled || typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (kind === "click") {
      osc.type = "square";
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.032);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      osc.start(now);
      osc.stop(now + 0.04);
    } else if (kind === "select") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1240, now);
      osc.frequency.setValueAtTime(1560, now + 0.028);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (kind === "confirm") {
      osc.type = "square";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1320, now + 0.045);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === "alert") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.setValueAtTime(480, now + 0.06);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else {
      // hard cut pulse
      osc.type = "square";
      osc.frequency.setValueAtTime(760, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      osc.start(now);
      osc.stop(now + 0.03);
    }
  } catch {
    // Ignore autoplay / audio context restrictions gracefully
  }
}
