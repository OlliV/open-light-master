/**
 * Analog CRT scope behaviour for Chart.js: a range change slews like a deflection
 * amplifier (an underdamped step response, with a little overshoot), and the trace
 * leaves a decaying phosphor afterglow while it moves.
 */
import type { Chart, Plugin } from 'chart.js';
import { chartColors } from 'lib/chartTheme';

/** Afterglow time constant. Short, like a P31 phosphor as the eye sees it. */
const PERSIST_TAU_MS = 60;
/** Time for the deflection to settle within 2 % of the new range. */
const SETTLE_MS = 340;
/** Damping ratio of the deflection amplifier: 0.65 overshoots by about 7 %. */
const ZETA = 0.65;
/** How much a fast-moving beam dims: the same light spread over a longer path. */
const WRITING_RATE_DIM = 0.55;

type PhosphorState = {
	ghost?: HTMLCanvasElement;
	last: number;
	until: number;
	/** 0 … 1: beam speed, normalised to the fastest point of the step response. */
	speed: number;
	raf: number;
};

const states = new WeakMap<Chart, PhosphorState>();

function stateOf(chart: Chart): PhosphorState {
	let s = states.get(chart);
	if (!s) {
		s = { last: 0, until: 0, speed: 0, raf: 0 };
		states.set(chart, s);
	}
	return s;
}

/** Underdamped second-order step response, 0 → 1, settled by t = 1. */
const omega = 4 / ZETA; // 2 % settling time = 4 / (ζ ωn), normalised to 1
const omegaD = omega * Math.sqrt(1 - ZETA * ZETA);
function step(t: number): number {
	if (t >= 1) return 1;
	const e = Math.exp(-ZETA * omega * t);
	return 1 - e * (Math.cos(omegaD * t) + (ZETA / Math.sqrt(1 - ZETA * ZETA)) * Math.sin(omegaD * t));
}
/** Its derivative (the beam velocity), and the peak used to normalise it. */
function velocity(t: number): number {
	return (omega / Math.sqrt(1 - ZETA * ZETA)) * Math.exp(-ZETA * omega * t) * Math.sin(omegaD * t);
}
const peakVelocity = velocity(Math.atan(Math.sqrt(1 - ZETA * ZETA) / ZETA) / omegaD);

export const phosphor: Plugin = {
	id: 'phosphor',
	beforeDatasetsDraw(chart) {
		const s = states.get(chart);
		if (!s?.speed) return;
		chart.ctx.save();
		chart.ctx.globalAlpha = 1 - WRITING_RATE_DIM * s.speed;
	},
	afterDatasetsDraw(chart) {
		if (states.get(chart)?.speed) chart.ctx.restore();
	},
	afterDraw(chart) {
		const s = states.get(chart);
		const now = performance.now();
		if (!s || now > s.until) {
			if (s?.ghost) s.ghost = undefined;
			return;
		}
		const { canvas, ctx } = chart;
		// The frame before, faded by the time since, glows under this one.
		if (s.ghost) {
			const { left, top, width, height } = chart.chartArea;
			ctx.save();
			// Only the screen glows: nothing trails outside the plot area.
			ctx.beginPath();
			ctx.rect(left, top, width, height);
			ctx.clip();
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = 'destination-over';
			ctx.globalAlpha = Math.exp(-(now - s.last) / PERSIST_TAU_MS);
			ctx.drawImage(s.ghost, 0, 0);
			ctx.restore();
		} else {
			s.ghost = document.createElement('canvas');
		}
		const g = s.ghost;
		if (g.width !== canvas.width || g.height !== canvas.height) {
			g.width = canvas.width;
			g.height = canvas.height;
		}
		const gctx = g.getContext('2d');
		if (gctx) {
			// Only what the beam drew glows on: the plot area, before the graticule goes on top.
			// Static parts captured here would stack up frame after frame and flare.
			const dpr = chart.currentDevicePixelRatio;
			const { left, top, width, height } = chart.chartArea;
			gctx.clearRect(0, 0, g.width, g.height);
			gctx.save();
			gctx.beginPath();
			gctx.rect(left * dpr, top * dpr, width * dpr, height * dpr);
			gctx.clip();
			gctx.drawImage(canvas, 0, 0);
			gctx.restore();
		}
		s.last = now;
	},
	afterDestroy(chart) {
		const s = states.get(chart);
		if (s) cancelAnimationFrame(s.raf);
		states.delete(chart);
	},
};

/**
 * A graticule printed on a sheet in front of the tube: fixed divisions across the plot
 * area, whatever the scales show, drawn over the trace and never part of its afterglow.
 * List it after `phosphor` in a chart's plugins. Set `plugins.graticule.divisions` to { x, y }.
 */
export const graticule: Plugin = {
	id: 'graticule',
	afterDraw(chart, _args, options: { divisions?: { x: number; y: number } }) {
		const div = options.divisions;
		if (!div) return;
		const { left, top, right, bottom, width, height } = chart.chartArea;
		const { ctx } = chart;
		ctx.save();
		ctx.lineWidth = 1;
		ctx.beginPath();
		for (let i = 1; i < div.x; i++) {
			const x = Math.round(left + (width * i) / div.x) + 0.5;
			ctx.moveTo(x, top);
			ctx.lineTo(x, bottom);
		}
		for (let i = 1; i < div.y; i++) {
			const y = Math.round(top + (height * i) / div.y) + 0.5;
			ctx.moveTo(left, y);
			ctx.lineTo(right, y);
		}
		ctx.strokeStyle = chartColors.line;
		ctx.stroke();
		ctx.strokeStyle = chartColors.line2;
		ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.round(width) - 1, Math.round(height) - 1);
		ctx.restore();
	},
};

type Range = { min: number; max: number };
export type ScaleRanges = Record<string, Range>;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Slew the chart's scales to new ranges like an analog scope, then call `done`
 * (where React catches up with the final ranges) and let the afterglow fade.
 */
export function slewScales(chart: Chart, to: ScaleRanges, done: () => void) {
	const s = stateOf(chart);
	cancelAnimationFrame(s.raf);
	if (reducedMotion()) {
		done();
		return;
	}
	const ids = Object.keys(to);
	const from: ScaleRanges = {};
	for (const id of ids) from[id] = { min: chart.scales[id].min, max: chart.scales[id].max };
	// React may swap the options object while this runs, so look the scales up every frame.
	const setRanges = (k: number) => {
		for (const id of ids) {
			const sc = chart.options.scales?.[id];
			if (!sc) continue;
			sc.min = from[id].min + (to[id].min - from[id].min) * k;
			sc.max = from[id].max + (to[id].max - from[id].max) * k;
		}
	};
	const t0 = performance.now();
	s.last = t0;
	s.until = t0 + SETTLE_MS + 5 * PERSIST_TAU_MS;
	let settled = false;

	const frame = (now: number) => {
		const t = (now - t0) / SETTLE_MS;
		if (t < 1) {
			s.speed = Math.min(1, Math.abs(velocity(t)) / peakVelocity);
			setRanges(step(t));
			chart.update('none');
		} else if (!settled) {
			settled = true;
			s.speed = 0;
			setRanges(1);
			chart.update('none');
			done();
		} else {
			chart.draw(); // only the afterglow is still changing
		}
		if (now < s.until) {
			s.raf = requestAnimationFrame(frame);
		} else {
			s.until = 0;
			chart.draw(); // one clean frame without the afterglow
		}
	};
	s.raf = requestAnimationFrame(frame);
}
