import type { Chart } from 'chart.js';
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';

export type CursorSlot = 0 | 1;

/**
 * Two cursors on a chart's trace, as on an oscilloscope or a spectrum analyser: each sits on a
 * sample of the trace. Drag one, or click or tap the plot to bring the nearer one there. From the
 * keyboard, the slot keys choose a cursor and the arrow keys move it a sample at a time (ten with
 * Shift); `onKey` takes any other key first.
 *
 * Spread `plotProps` on the element wrapping the chart (focusable while `live`) and pass
 * `chartRef` to the chart. Pointer
 * events stop there: the carousel holding the charts would take a horizontal drag for a swipe.
 */
export function useTraceCursors({
	length,
	enabled,
	initial,
	slotKeys,
	toValue,
	fromValue,
	onKey,
}: {
	/** samples on the trace */
	length: number;
	enabled: boolean;
	initial: readonly [number, number];
	/** keys that choose cursor 0 and cursor 1 */
	slotKeys: readonly [string, string];
	/** a sample's position on the chart's x scale, and back */
	toValue: (i: number) => number;
	fromValue: (v: number) => number;
	/** handles a key the cursors do not; returns whether it did */
	onKey?: (key: string, active: CursorSlot) => boolean;
}) {
	const [pos, setPos] = useState<readonly [number, number]>(initial);
	const [active, setActive] = useState<CursorSlot>(0);
	const chartRef = useRef<Chart<'line'>>(null);
	const dragging = useRef<CursorSlot | null>(null);
	const live = enabled && length > 0;

	const clamp = (i: number) => Math.min(Math.max(Math.round(i), 0), length - 1);
	const place = (slot: CursorSlot, i: number) =>
		setPos((p) => {
			const c = clamp(i);
			if (p[slot] === c) return p;
			return slot === 0 ? [c, p[1]] : [p[0], c];
		});

	/** The sample under a pointer, and the cursor nearest to it with its distance [px]. */
	const hit = (clientX: number) => {
		const chart = chartRef.current;
		const x = clientX - chart.canvas.getBoundingClientRect().left;
		const d = pos.map((i) => Math.abs(chart.scales.x.getPixelForValue(toValue(i)) - x));
		const near: CursorSlot = d[0] <= d[1] ? 0 : 1;
		return { i: clamp(fromValue(chart.scales.x.getValueForPixel(x))), x, near, d: d[near] };
	};

	const plotProps = {
		'data-cursors': live ? '' : undefined,
		onPointerDown: (e: PointerEvent<HTMLElement>) => {
			const chart = chartRef.current;
			if (!live || !chart) return;
			const { i, x, near, d } = hit(e.clientX);
			const { left, right } = chart.chartArea;
			if (x < left - 12 || x > right + 12) return; // on the axis: not ours
			// grab the cursor under the pointer (fingers get more room), or bring the nearer one here
			dragging.current = near;
			setActive(near);
			if (d > (e.pointerType === 'mouse' ? 8 : 20)) place(near, i);
			e.currentTarget.setPointerCapture(e.pointerId);
			e.stopPropagation();
			e.preventDefault();
		},
		onPointerMove: (e: PointerEvent<HTMLElement>) => {
			if (dragging.current === null) return;
			place(dragging.current, hit(e.clientX).i);
			e.stopPropagation();
		},
		onPointerUp: (e: PointerEvent<HTMLElement>) => {
			if (dragging.current === null) return;
			dragging.current = null;
			e.stopPropagation();
		},
		onPointerCancel: (e: PointerEvent<HTMLElement>) => {
			dragging.current = null;
			e.stopPropagation();
		},
		onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
			if (!live) return;
			const key = e.key.toLowerCase();
			const slot = slotKeys.indexOf(key);
			if (slot >= 0) {
				setActive(slot as CursorSlot);
			} else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				const step = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1);
				place(active, pos[active] + step);
			} else if (!onKey?.(key, active)) {
				return;
			}
			e.preventDefault();
			e.stopPropagation();
		},
	};

	return { pos, active, setActive, place, chartRef, live, plotProps };
}

/** Cursor line and level-dot annotations (chartjs-plugin-annotation) for the cursors at `values`. */
export function cursorAnnotations({
	labels,
	colors,
	x,
	y,
	active,
	labelColor,
	dotBorder,
}: {
	labels: readonly [string, string];
	colors: readonly [string, string];
	/** each cursor's position on the x scale */
	x: readonly [number, number];
	/** the trace's level at each cursor */
	y: readonly [number, number];
	active: CursorSlot;
	/** label box fill, and the dot's outline: the card colours */
	labelColor: string;
	dotBorder: string;
}) {
	return Object.fromEntries(
		([0, 1] as const).flatMap((slot) => [
			[
				`cursor-${slot}`,
				{
					type: 'line' as const,
					scaleID: 'x',
					value: x[slot],
					borderColor: colors[slot],
					borderWidth: slot === active ? 2 : 1,
					borderDash: slot === 1 ? [5, 3] : undefined,
					label: {
						display: true,
						content: labels[slot],
						position: 'start' as const,
						// the second label a row lower: cursors close together keep both labels readable
						yAdjust: slot === 1 ? 20 : 0,
						color: colors[slot],
						backgroundColor: labelColor,
						font: { size: 11, weight: 'bold' as const },
						padding: 3,
					},
				},
			],
			[
				`cursor-${slot}-level`,
				{
					type: 'point' as const,
					xValue: x[slot],
					yValue: y[slot],
					radius: 4,
					backgroundColor: colors[slot],
					borderColor: dotBorder,
					borderWidth: 1,
				},
			],
		])
	);
}
