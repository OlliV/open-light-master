"use client";

import { useEffect, useMemo, useRef, useState } from "react";
// Pages Router: global CSS may only be imported from pages/_app, so the
// stylesheet is imported there instead.
// import "../styles/evangelion-sync.css";

/**
 * The shared model behind the sync parts.
 *
 * `useSyncModel(channels, options)` owns one requestAnimationFrame clock that
 * eases every channel's phase offset between scenarios (or follows controlled
 * offsets), steps each channel's state with a little hysteresis, and keeps a
 * short offset history. Parts read it two ways:
 *
 * - `model.reading`: React state, refreshed a few times a second and at once
 *   when any stepped state changes. Text readouts and state attributes use it.
 * - `model.subscribe(fn)`: every frame, for the parts that draw paths
 *   (phase plot, scope, offset strips). They write SVG attributes directly so
 *   the 60 fps work never goes through React.
 *
 * Time comes from requestAnimationFrame and performance.now(), so a harness
 * that fakes the clock can step it. The loop stops when every observed element
 * is offscreen and while the tab is hidden; under prefers-reduced-motion it
 * draws still frames and scenario changes jump to their end.
 */

/* ---- public types --------------------------------------------------------- */
export type SyncScenario = "locked" | "drifting" | "lost";
export type SyncAlert = "standby" | "contact" | "critical" | "berserk";
export type SyncState = "lock" | "drift" | "out";

export interface SyncChannel {
  id: string;
  /** shown at the left of its row, e.g. "LINK 03" */
  label: string;
  /** Hz; defaults to the reference frequency. Only changes the trace's shape and the ms conversion. */
  frequency?: number;
  /** 0..1 of the scope's half height; default 1 */
  amplitude?: number;
  /** fixed offset from the reference, degrees, in every scenario; default 0 */
  phase?: number;
  /** jitter on the offset, degrees; default 1.2 */
  noise?: number;
  /** offset the channel eases to when the scenario is "drifting" or "lost", degrees; default 0 */
  target?: number;
  /** slip rate once the scenario is "lost", degrees per second; default 0 */
  drift?: number;
}

export interface SyncReading {
  /** 0..100: the mean of max(0, cos offset) over the channels */
  ratio: number;
  /** the channel furthest from the reference */
  worst: { id: string; label: string; offset: number; ms: number };
  /** the fastest-moving channel's offset change over the last second, degrees per second */
  drift: number;
  /** the channel the drift rate belongs to */
  fastest: { id: string; label: string };
  /** ids past the limit */
  out: string[];
  /** the worst channel state */
  state: SyncState;
  /** stepped state by id */
  states: Record<string, SyncState>;
  /** current offsets by id, degrees in -180..180 */
  offsets: Record<string, number>;
}

export interface SyncModelOptions {
  /** where the channels are heading; every change starts a new transition from where they are now */
  scenario?: SyncScenario;
  /** how long a scenario change takes, ms */
  duration?: number;
  /** controlled mode: exact offsets by channel id, degrees. Overrides scenario and noise. */
  offsets?: Record<string, number>;
  /** the limit, degrees: past it a channel is out; past half of it, drifting */
  threshold?: number;
  /** the offset scale runs from -range to +range degrees */
  range?: number;
  /** reference frequency, Hz (used for the ms readout and the scope) */
  frequency?: number;
  /** seconds of offset history kept */
  history?: number;
  /** freeze on the current frame */
  paused?: boolean;
  /** scales how far the channels fan apart (targets and slip); 1 is the
   *  channels' own offsets, 2.5 pulls the scope traces into distinct waves.
   *  Read live, so a change takes effect on the next frame. Default 1. */
  spread?: number;
  /** called when the stepped state changes: any channel's state, or the aggregate */
  onStateChange?: (reading: SyncReading) => void;
  /** false: no clock runs (a part handed a model passes this to its own fallback) */
  enabled?: boolean;
}

export type ResolvedSyncChannel = Required<SyncChannel>;

/** one frame of the clock, handed to subscribers */
export interface SyncFrame {
  /** seconds, performance.now() / 1000 */
  t: number;
  /** offsets by channel index, degrees in -180..180 */
  offsets: number[];
  /** stepped state by channel index */
  states: SyncState[];
  /** 0..1: how far into the "lost" scenario the channels are (tangles the scope) */
  loss: number;
  /** true when the offsets are controlled (no noise) */
  controlled: boolean;
  /** per channel, oldest to newest, one sample every SYNC_STEP seconds */
  history: Float32Array[];
}

export interface SyncModel {
  channels: ResolvedSyncChannel[];
  threshold: number;
  range: number;
  frequency: number;
  /** seconds of history */
  history: number;
  controlled: boolean;
  /** live readings, refreshed a few times a second and on every state change */
  reading: SyncReading;
  /** every frame; called at once with the latest frame if there is one */
  subscribe: (fn: (frame: SyncFrame) => void) => () => void;
  /** run the clock only while at least one observed element is on screen */
  observe: (el: Element | null) => () => void;
}

/* ---- presets --------------------------------------------------------------- */
const LINKS = ["LINK 01", "LINK 02", "LINK 03", "LINK 04", "LINK 05", "LINK 06"];

/** per alert: target offsets, slip rates, noise */
const PRESET_TABLE: Record<SyncAlert, { target: number[]; drift: number[]; noise: number; scenario: SyncScenario }> = {
  standby: { target: [6, -9, 14, -7, 11, 8], drift: [6, -9, 14, -5, 11, -8], noise: 0.9, scenario: "locked" },
  contact: { target: [5, -9, 21, -12, 17, 7], drift: [6, -9, 14, -5, 11, -8], noise: 1.2, scenario: "drifting" },
  critical: { target: [9, -17, 47, -24, 36, 13], drift: [8, -12, 18, -7, 15, -10], noise: 1.6, scenario: "drifting" },
  berserk: { target: [58, -84, 126, -42, 104, -146], drift: [14, -22, 31, -9, 26, -18], noise: 3, scenario: "lost" },
};

const AMPS = [1, 0.94, 0.97, 0.9, 0.96, 0.92];
const FREQ_SKEW = [0, 0.01, -0.015, 0.02, -0.01, 0.015];

/**
 * Channels, scenario and limit for an alert level: all locked; slightly
 * drifting, every channel inside the limit; drifting with two channels past
 * the limit; lost, every channel slipping.
 */
export function syncPreset(alert: SyncAlert): {
  channels: SyncChannel[];
  scenario: SyncScenario;
  threshold: number;
  duration: number;
} {
  const row = PRESET_TABLE[alert];
  return {
    channels: LINKS.map((label, i) => ({
      id: `l${i + 1}`,
      label,
      frequency: 1 + FREQ_SKEW[i],
      amplitude: AMPS[i],
      noise: row.noise,
      target: row.target[i],
      drift: row.drift[i],
    })),
    scenario: row.scenario,
    threshold: 30,
    duration: alert === "berserk" ? 3000 : 6000,
  };
}

/* ---- maths ----------------------------------------------------------------- */
/** history sample period, s */
export const SYNC_STEP = 0.05;
const TEXT_EVERY = 0.12; // readings update rate, s

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrapDeg = (d: number) => {
  const r = ((((d + 180) % 360) + 360) % 360) - 180;
  return r === -180 ? 180 : r;
};
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** integral of ease from 0 to u */
const easeInt = (u: number) => {
  const x = clamp(u, 0, 1);
  return x * x * x - (x * x * x * x) / 2;
};
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** smooth value noise in -1..1 */
export const vnoise = (t: number, seed: number) => {
  const i = Math.floor(t);
  const f = t - i;
  const a = hash(i + seed * 57.3);
  const b = hash(i + 1 + seed * 57.3);
  return (a + (b - a) * f * f * (3 - 2 * f)) * 2 - 1;
};

/* ---- formatting ------------------------------------------------------------ */
/** "+1.2", "−3.4", "0.0" (true minus sign) */
export const signed = (v: number, digits = 1) => {
  const r = v.toFixed(digits);
  if (Number(r) === 0) return (0).toFixed(digits);
  return v > 0 ? `+${r}` : r.replace("-", "−");
};
/** "±0", "+30", "−30" */
export const tickLabel = (v: number) => (v === 0 ? "±0" : v > 0 ? `+${v}` : `−${-v}`);

/* ---- simulation ------------------------------------------------------------ */
const LEVEL: Record<SyncScenario, { s: number; l: number }> = {
  locked: { s: 0, l: 0 },
  drifting: { s: 1, l: 0 },
  lost: { s: 1, l: 1 },
};

type Seg = { t0: number; T: number; s0: number; s1: number; l0: number; l1: number; w0: number[] };

const levels = (seg: Seg, t: number) => {
  const e = seg.T > 0 ? ease((t - seg.t0) / seg.T) : t >= seg.t0 ? 1 : 0;
  return { s: seg.s0 + (seg.s1 - seg.s0) * e, l: seg.l0 + (seg.l1 - seg.l0) * e, e };
};
const lossInt = (seg: Seg, t: number) => {
  const d = Math.max(0, t - seg.t0);
  const tail = seg.T > 0 ? seg.T * easeInt(d / seg.T) + Math.max(0, d - seg.T) : d;
  return seg.l0 * d + (seg.l1 - seg.l0) * tail;
};
/** accumulated slip of channel k (unwrapped degrees) */
const slipAt = (seg: Seg, ch: ResolvedSyncChannel, k: number, t: number, e: number) =>
  seg.l1 > 0 ? (seg.w0[k] ?? 0) + ch.drift * lossInt(seg, t) : (seg.w0[k] ?? 0) * (1 - e);

type Sim = {
  ch: ResolvedSyncChannel[];
  seg: Seg;
  scenario: SyncScenario;
  hist: Float32Array[];
  /** time of the newest history sample, s */
  lastT: number;
  st: SyncState[];
  agg: SyncState;
  lastText: number;
};

function offsetAt(sim: Sim, k: number, t: number, controlled: Record<string, number> | undefined, spread = 1) {
  const ch = sim.ch[k];
  if (controlled) return wrapDeg(controlled[ch.id] ?? 0);
  const { s, l, e } = levels(sim.seg, t);
  const jitter = ch.noise * (1 + 3 * l) * (0.65 * vnoise(t * 0.7, k + 1) + 0.35 * vnoise(t * 5, k + 11));
  return wrapDeg(ch.phase + spread * (s * ch.target + slipAt(sim.seg, ch, k, t, e)) + jitter);
}

const nowS = () => performance.now() / 1000;

const resolve = (list: SyncChannel[], frequency: number): ResolvedSyncChannel[] =>
  list.map((c) => ({
    id: c.id,
    label: c.label,
    frequency: c.frequency ?? frequency,
    amplitude: c.amplitude ?? 1,
    phase: c.phase ?? 0,
    noise: c.noise ?? 1.2,
    target: c.target ?? 0,
    drift: c.drift ?? 0,
  }));

function initialReading(ch: ResolvedSyncChannel[], offsets?: Record<string, number>): SyncReading {
  const off = ch.map((c) => (offsets ? wrapDeg(offsets[c.id] ?? 0) : 0));
  let worst = 0;
  let sum = 0;
  off.forEach((o, k) => {
    sum += Math.max(0, Math.cos((o * Math.PI) / 180));
    if (Math.abs(o) > Math.abs(off[worst])) worst = k;
  });
  const wc = ch[worst];
  return {
    ratio: ch.length ? (sum / ch.length) * 100 : 100,
    worst: { id: wc?.id ?? "", label: wc?.label ?? "", offset: off[worst] ?? 0, ms: wc ? ((off[worst] ?? 0) / 360 / wc.frequency) * 1000 : 0 },
    drift: 0,
    fastest: { id: ch[0]?.id ?? "", label: ch[0]?.label ?? "" },
    out: [],
    state: "lock",
    states: Object.fromEntries(ch.map((c) => [c.id, "lock" as SyncState])),
    offsets: Object.fromEntries(ch.map((c, k) => [c.id, off[k]])),
  };
}

/* ---- the store: stable per configuration, shared by every part ------------- */
type Config = { threshold: number; range: number; frequency: number; history: number };
type Store = Config & {
  channels: ResolvedSyncChannel[];
  subscribe: SyncModel["subscribe"];
  observe: SyncModel["observe"];
  emit: (f: SyncFrame) => void;
  inView: () => boolean;
  /** starts watching the observed elements; returns the cleanup */
  attach: (onChange: () => void) => () => void;
};

function createStore(channels: ResolvedSyncChannel[], cfg: Config): Store {
  const listeners = new Set<(f: SyncFrame) => void>();
  const els = new Set<Element>();
  const shown = new Set<Element>();
  let io: IntersectionObserver | null = null;
  let last: SyncFrame | null = null;
  let changed: (() => void) | null = null;
  return {
    ...cfg,
    channels,
    subscribe(fn) {
      listeners.add(fn);
      if (last) fn(last);
      return () => {
        listeners.delete(fn);
      };
    },
    observe(el) {
      if (!el) return () => {};
      els.add(el);
      io?.observe(el);
      return () => {
        els.delete(el);
        shown.delete(el);
        io?.unobserve(el);
        changed?.();
      };
    },
    emit(f) {
      last = f;
      for (const fn of listeners) fn(f);
    },
    inView: () => els.size === 0 || shown.size > 0,
    attach(onChange) {
      changed = onChange;
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) shown.add(e.target);
            else shown.delete(e.target);
          }
          onChange();
        },
        { threshold: 0.01 },
      );
      for (const el of els) io.observe(el);
      return () => {
        io?.disconnect();
        io = null;
        changed = null;
        shown.clear();
        last = null;
      };
    },
  };
}

/* ---- the hook --------------------------------------------------------------- */
export function useSyncModel(channels: SyncChannel[] | null | undefined, options: SyncModelOptions = {}): SyncModel {
  const {
    scenario = "locked",
    duration = 6000,
    offsets,
    threshold = 30,
    range = 90,
    frequency = 1,
    history = 12,
    paused = false,
    spread = 1,
    onStateChange,
    enabled = true,
  } = options;

  const chKey = JSON.stringify(channels ?? []);
  const store = useMemo(
    () => createStore(resolve(JSON.parse(chKey) as SyncChannel[], frequency), { threshold, range, frequency, history }),
    [chKey, threshold, range, frequency, history],
  );
  const [reading, setReading] = useState<SyncReading>(() => initialReading(store.channels, offsets));

  const simRef = useRef<Sim | null>(null);
  /** draws one frame at time t; set by the main effect */
  const frameRef = useRef<((t: number, force?: boolean) => void) | null>(null);
  /** restarts the loop, or draws one still frame when it may not run */
  const startRef = useRef<(() => void) | null>(null);
  const live = useRef({ scenario, duration, offsets, paused, spread, onStateChange });
  useEffect(() => {
    live.current = { scenario, duration, offsets, paused, spread, onStateChange };
  });

  /* ---- the loop ---- */
  useEffect(() => {
    if (!enabled) return;
    const ch = store.channels;
    const N = Math.max(8, Math.round(store.history / SYNC_STEP));
    const t0 = nowS();
    const lv = LEVEL[live.current.scenario];
    const sim: Sim = {
      ch,
      seg: { t0, T: 0, s0: lv.s, s1: lv.s, l0: lv.l, l1: lv.l, w0: ch.map(() => 0) },
      scenario: live.current.scenario,
      hist: ch.map(() => new Float32Array(N)),
      lastT: Math.floor(t0 / SYNC_STEP) * SYNC_STEP,
      st: ch.map(() => "lock"),
      agg: "lock",
      lastText: -1,
    };
    for (let k = 0; k < ch.length; k++) {
      for (let j = 0; j < N; j++) sim.hist[k][j] = offsetAt(sim, k, sim.lastT - (N - 1 - j) * SYNC_STEP, live.current.offsets, live.current.spread);
    }
    simRef.current = sim;

    const { threshold: lim } = store;
    const warn = lim / 2;
    const hyst = Math.max(1, lim * 0.06);

    const advance = (t: number) => {
      const target = Math.floor(t / SYNC_STEP) * SYNC_STEP;
      let steps = Math.round((target - sim.lastT) / SYNC_STEP);
      if (steps <= 0) return;
      if (steps > N) {
        sim.lastT = target - N * SYNC_STEP;
        steps = N;
      }
      for (let k = 0; k < ch.length; k++) {
        const h = sim.hist[k];
        h.copyWithin(0, steps);
        for (let s = 0; s < steps; s++) h[N - steps + s] = offsetAt(sim, k, sim.lastT + (s + 1) * SYNC_STEP, live.current.offsets, live.current.spread);
      }
      sim.lastT = target;
    };

    const draw = (t: number, force = false) => {
      const controlled = live.current.offsets;
      const { l } = controlled ? { l: 0 } : levels(sim.seg, t);
      const off = ch.map((_, k) => offsetAt(sim, k, t, controlled, live.current.spread));

      // states, stepped with hysteresis
      let changed = false;
      for (let k = 0; k < ch.length; k++) {
        const a = Math.abs(off[k]);
        const p = sim.st[k];
        const next: SyncState =
          p === "out"
            ? a > lim - hyst ? "out" : a > warn ? "drift" : "lock"
            : p === "drift"
              ? a > lim ? "out" : a < warn - hyst ? "lock" : "drift"
              : a > lim ? "out" : a > warn ? "drift" : "lock";
        if (next !== p) {
          sim.st[k] = next;
          changed = true;
        }
      }
      const agg: SyncState = sim.st.includes("out") ? "out" : sim.st.includes("drift") ? "drift" : "lock";
      if (agg !== sim.agg) {
        changed = true;
        sim.agg = agg;
      }

      store.emit({ t, offsets: off, states: sim.st.slice(), loss: l, controlled: !!controlled, history: sim.hist });

      // readings, a few times a second so they can be read
      if (force || changed || t - sim.lastText >= TEXT_EVERY || t < sim.lastText) {
        sim.lastText = t;
        let worst = 0;
        let sumCos = 0;
        for (let k = 0; k < ch.length; k++) {
          sumCos += Math.max(0, Math.cos((off[k] * Math.PI) / 180));
          if (Math.abs(off[k]) > Math.abs(off[worst])) worst = k;
        }
        const back = Math.min(N - 1, Math.round(1 / SYNC_STEP));
        let fast = 0;
        let rate = 0;
        for (let k = 0; k < ch.length; k++) {
          const r = wrapDeg(sim.hist[k][N - 1] - sim.hist[k][N - 1 - back]) / (back * SYNC_STEP);
          if (Math.abs(r) > Math.abs(rate)) {
            rate = r;
            fast = k;
          }
        }
        const wc = ch[worst];
        const ms = wc ? (off[worst] / 360 / wc.frequency) * 1000 : 0;
        const reading: SyncReading = {
          ratio: ch.length ? (sumCos / ch.length) * 100 : 100,
          worst: { id: wc?.id ?? "", label: wc?.label ?? "", offset: off[worst] ?? 0, ms },
          drift: rate,
          fastest: { id: ch[fast]?.id ?? "", label: ch[fast]?.label ?? "" },
          out: ch.filter((_, k) => sim.st[k] === "out").map((c) => c.id),
          state: sim.agg,
          states: Object.fromEntries(ch.map((c, k) => [c.id, sim.st[k]])),
          offsets: Object.fromEntries(ch.map((c, k) => [c.id, off[k]])),
        };
        setReading(reading);
        if (changed) live.current.onStateChange?.(reading);
      }
    };

    const frame = (t: number, force = false) => {
      advance(t);
      draw(t, force);
    };
    frameRef.current = frame;

    /* run only when it is worth it */
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = !document.hidden;
    let raf = 0;
    const tick = () => {
      raf = 0;
      if (!store.inView() || !visible || mq.matches || live.current.paused) return;
      frame(nowS());
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (raf || !store.inView() || !visible) return;
      if (mq.matches || live.current.paused) frame(nowS());
      else raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const detach = store.attach(() => {
      if (store.inView()) start();
      else stop();
    });
    frame(nowS(), true);
    const onVis = () => {
      visible = !document.hidden;
      if (visible) start();
      else stop();
    };
    const onMq = () => {
      stop();
      start();
    };
    document.addEventListener("visibilitychange", onVis);
    mq.addEventListener("change", onMq);
    startRef.current = () => {
      stop();
      start();
    };
    start();
    return () => {
      stop();
      detach();
      document.removeEventListener("visibilitychange", onVis);
      mq.removeEventListener("change", onMq);
      frameRef.current = null;
      startRef.current = null;
      simRef.current = null;
    };
  }, [store, enabled]);

  /* ---- a scenario change starts a transition from where the channels are now ---- */
  useEffect(() => {
    const sim = simRef.current;
    if (!sim || sim.scenario === scenario) return;
    const t = nowS();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { s, l, e } = levels(sim.seg, t);
    const w0 = sim.ch.map((c, k) => slipAt(sim.seg, c, k, t, e));
    const lv = LEVEL[scenario];
    sim.seg = { t0: t, T: reduce ? 0 : Math.max(0, duration) / 1000, s0: s, s1: lv.s, l0: l, l1: lv.l, w0 };
    sim.scenario = scenario;
    frameRef.current?.(t);
  }, [scenario, duration]);

  /* controlled offsets and pause: redraw now; the loop resumes or holds */
  useEffect(() => {
    startRef.current?.();
  }, [offsets, paused]);

  const controlled = !!offsets;
  return useMemo<SyncModel>(
    () => ({
      channels: store.channels,
      threshold: store.threshold,
      range: store.range,
      frequency: store.frequency,
      history: store.history,
      controlled,
      reading,
      subscribe: store.subscribe,
      observe: store.observe,
    }),
    [store, reading, controlled],
  );
}

/**
 * A part's model: the one it was handed, or its own when used alone.
 * @internal
 */
export function usePartModel(model: SyncModel | undefined, channels: SyncChannel[] | undefined, options: SyncModelOptions) {
  const own = useSyncModel(model ? null : channels, { ...options, enabled: !model });
  return model ?? own;
}

/** what a part takes: a shared model, or channels and model options to run its own */
export interface SyncSourceProps extends Omit<SyncModelOptions, "enabled"> {
  /** a model from useSyncModel, shared with other parts; when set, channels and the model options are ignored */
  model?: SyncModel;
  /** channels for the part's own model when no model is passed */
  channels?: SyncChannel[];
}

/** splits a part's props into the model it draws from and the rest */
export function pickSource<P extends SyncSourceProps>(props: P) {
  const { model, channels, scenario, duration, offsets, threshold, range, frequency, history, paused, spread, onStateChange, ...rest } = props;
  return { model, channels, options: { scenario, duration, offsets, threshold, range, frequency, history, paused, spread, onStateChange }, rest };
}
