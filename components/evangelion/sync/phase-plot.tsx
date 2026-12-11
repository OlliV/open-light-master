"use client";

import { useEffect, useMemo, useRef } from "react";
import { clamp, pickSource, tickLabel, usePartModel, type SyncSourceProps } from "./model";

/**
 * EvaPhasePlot: phase convergence.
 *
 * One row per channel: a flat lead that bends down to the channel's offset on
 * a signed scale. In phase every line meets at ±0; out of phase they fan out
 * past the limit band. Draws from a shared model or runs its own.
 */

/* geometry, viewBox units; the block lays this beside the scope at 470:480 */
export const PHASE_PLOT_W = 470;
export const PHASE_PLOT_H = 266;
const FX0 = 16;
const FX1 = 470;
const F_AXIS = 226;
const F_ROW0 = 38;
const F_LEAD = 84;

export interface EvaPhasePlotProps extends SyncSourceProps {
  /** caption at the top left; null or "" hides it */
  caption?: string | null;
  /** secondary caption after it */
  captionJp?: string | null;
  /** unit at the top right */
  unit?: string | null;
  /** channel labels at the left of each lead */
  showLabels?: boolean;
  /** tick marks and numbers under the axis */
  showScale?: boolean;
  /** the limit band and its two edges */
  showLimit?: boolean;
  /** accessible name; defaults to a sentence from the caption and limit */
  ariaLabel?: string;
  className?: string;
}

export function EvaPhasePlot(props: EvaPhasePlotProps) {
  const { model: given, channels, options, rest } = pickSource(props);
  const {
    caption = "PHASE CONVERGENCE",
    captionJp = "位相収束",
    unit = "OFFSET Δφ °",
    showLabels = true,
    showScale = true,
    showLimit = true,
    ariaLabel,
    className,
  } = rest;
  const model = usePartModel(given, channels, options);
  const { subscribe, observe, channels: ch, range, threshold, reading } = model;
  const ref = useRef<SVGSVGElement | null>(null);

  const n = ch.length;
  const fanPitch = n > 1 ? Math.min(24, 136 / (n - 1)) : 0;
  const lead = showLabels ? F_LEAD : FX0;

  const ticks = useMemo(() => {
    const step = range <= 60 ? 10 : range <= 120 ? 15 : 30;
    const out: { v: number; major: boolean }[] = [];
    for (let v = -range; v <= range + 1e-9; v += step) {
      const r = Math.round(v);
      out.push({ v: r, major: r % (step * 2) === 0 });
    }
    return out;
  }, [range]);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const fx = (deg: number) => (FX0 + FX1) / 2 + (clamp(deg, -range, range) / range) * ((FX1 - FX0) / 2);
    const lines = Array.from(svg.querySelectorAll<SVGPathElement>("[data-sync-fan]"));
    const ends = Array.from(svg.querySelectorAll<SVGRectElement>("[data-sync-end]"));
    const unobserve = observe(svg);
    const unsubscribe = subscribe((f) => {
      for (let k = 0; k < f.offsets.length; k++) {
        const y = F_ROW0 + k * fanPitch;
        const bend = 150 + k * 6;
        const x = fx(f.offsets[k]);
        lines[k]?.setAttribute("d", `M${lead} ${y.toFixed(1)}H${bend}L${x.toFixed(1)} ${F_AXIS}`);
        ends[k]?.setAttribute("x", (x - 3.5).toFixed(1));
      }
    });
    return () => {
      unsubscribe();
      unobserve();
    };
  }, [subscribe, observe, range, fanPitch, lead, n]);

  const fx = (deg: number) => (FX0 + FX1) / 2 + (clamp(deg, -range, range) / range) * ((FX1 - FX0) / 2);

  return (
    <svg
      ref={ref}
      data-bloom
      className={["eu-sync-svg", "eu-sync-part", "eu-sync-phase", className].filter(Boolean).join(" ")}
      viewBox={`0 0 ${PHASE_PLOT_W} ${PHASE_PLOT_H}`}
      data-state={reading.state}
      role="img"
      aria-label={ariaLabel ?? `${caption || "Phase convergence"}: ${n} channels, limit ±${threshold} degrees`}
    >
      {caption ? (
        <text className="eu-sync-cap" x={0} y={12}>
          {caption}
          {captionJp ? (
            <>
              {" "}
              <tspan className="eu-sync-cap-jp">{captionJp}</tspan>
            </>
          ) : null}
        </text>
      ) : null}
      {showLimit ? (
        <>
          <rect className="eu-sync-band" x={fx(-threshold)} y={F_AXIS - 10} width={fx(threshold) - fx(-threshold)} height={10} />
          <line className="eu-sync-limit" x1={fx(-threshold)} x2={fx(-threshold)} y1={F_AXIS - 10} y2={F_AXIS + 6} />
          <line className="eu-sync-limit" x1={fx(threshold)} x2={fx(threshold)} y1={F_AXIS - 10} y2={F_AXIS + 6} />
        </>
      ) : null}
      {ch.map((c, k) => (
        <g key={c.id} className="eu-sync-fan-row" data-state={reading.states[c.id] ?? "lock"}>
          {showLabels ? (
            <text className="eu-sync-lbl" x={0} y={F_ROW0 + k * fanPitch + 4}>
              {c.label}
            </text>
          ) : null}
          <path className="eu-sync-fan" data-sync-fan="" />
          <rect className="eu-sync-end" data-sync-end="" x={fx(0) - 3.5} y={F_AXIS - 3.5} width={7} height={7} />
        </g>
      ))}
      <line className="eu-sync-axis" x1={FX0} x2={FX1} y1={F_AXIS} y2={F_AXIS} />
      {showScale
        ? ticks.map(({ v, major }) => (
            <g key={v}>
              <line
                className="eu-sync-tick"
                data-major={major ? "" : undefined}
                data-zero={v === 0 ? "" : undefined}
                x1={fx(v)}
                x2={fx(v)}
                y1={F_AXIS}
                y2={F_AXIS + (v === 0 ? 10 : major ? 7 : 4)}
              />
              {major && (
                <text className="eu-sync-num" data-zero={v === 0 ? "" : undefined} x={fx(v)} y={F_AXIS + 22} textAnchor="middle">
                  {tickLabel(v)}
                </text>
              )}
            </g>
          ))
        : null}
      {unit ? (
        <text className="eu-sync-unit" x={FX1} y={12} textAnchor="end">
          {unit}
        </text>
      ) : null}
    </svg>
  );
}
