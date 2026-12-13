import type { Chart, Plugin, Scale } from 'chart.js';
import Carousel from 'components/Carousel';
import CCT from 'components/CCT';
import { Bar, Scatter } from 'components/Chart';
import Duv from 'components/Duv';
import { EvaPhasePlot } from 'components/evangelion/sync/phase-plot';
import { graphHelp } from 'components/graphHelp';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import { phosphor, slewScales } from 'components/phosphor';
import Title from 'components/Title';
import {
	ChartBox,
	Exportable,
	GraphHelpButton,
	Overline,
	Page,
	Segmented,
	Select,
	Stack,
	Surface,
	Text,
	TextField,
	Toggle,
} from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { calcCRI } from 'lib/cri';
import { type MemoryItem, useGlobalState, useMemoryRecall, useRefIlluminants } from 'lib/global';
import lm3CalcCRI from 'lib/lm3calc';
import Link from 'next/link';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';

type CRI = ReturnType<typeof calcCRI>;
/** One recalled memory item to compare the live measurement against. */
type RecallCri = { name: string; cri: CRI };

function memoryToCri({ type, meas }: MemoryItem): CRI | null {
	// @ts-expect-error meas is LM3Measurement for 'LM3' and RefMeasurement for 'ref'
	if (type === 'LM3') return lm3CalcCRI(meas);
	// @ts-expect-error see above
	if (type === 'ref') return calcCRI(meas.CCT, meas.SPD);
	return null;
}

const outline = chartColors.line2;
const swatch = [
	'rgb(242, 185, 158)',
	'rgb(206, 177, 82)',
	'rgb(128, 186, 76)',
	'rgb(0, 168, 166)',
	'rgb(0, 159, 222)',
	'rgb(0, 134, 205)',
	'rgb(165, 148, 198)',
	'rgb(233, 155, 193)',
	'rgb(230, 0, 54)',
	'rgb(255, 255, 255)',
	'rgb(0, 137, 94)',
	'rgb(0, 60, 149)',
	'rgb(244, 232, 219)',
	'rgb(0, 96, 68)',
];
/** CRI readouts as compact tiles: R1-R14 with the test colour's swatch and the recalled value. */
function CriTiles({
	cri,
	recall,
	reserve,
	screen,
}: {
	cri: CRI;
	recall?: RecallCri;
	reserve?: boolean;
	/** Fill the scope's screen (a carousel slide) instead of a strip beside it. */
	screen?: boolean;
}) {
	return (
		<dl className="olm-rtiles" data-screen={screen ? '' : undefined}>
			{cri.R.slice(1).map((r, j) => {
				const i = j + 1;
				return (
					<div
						key={`cri${i}`}
						className="olm-rtile"
						style={{ '--olm-swatch': swatch[j] } as CSSProperties}
						title={`R${i}${recall ? ` · ${recall.name}: ${Math.round(recall.cri.R[i])}` : ''}`}
					>
						<dt>R{i}</dt>
						<dd data-bloom="text">{`${Math.round(r)}`}</dd>
						{(recall || reserve) && (
							<dd className="olm-rtile-recall">{recall ? `${Math.round(recall.cri.R[i])}` : ''}</dd>
						)}
					</div>
				);
			})}
		</dl>
	);
}

const criBarLabels = ['Ra', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R14'];

function CriBars({ cri, recall, showAll }: { cri: CRI; recall?: RecallCri; showAll: boolean }) {
	const n = showAll ? criBarLabels.length : 9;

	return (
		<Bar
			data={{
				labels: criBarLabels.slice(0, n),
				datasets: [
					{
						label: 'CRI',
						datalabels: { display: false },
						borderWidth: 1,
						borderColor: outline,
						backgroundColor: (c) => (c.dataIndex === 0 ? chartColors.live : swatch[c.dataIndex - 1]),
						data: cri.R.slice(0, n),
					},
					...(recall
						? [
								{
									label: recall.name,
									datalabels: { display: false },
									borderWidth: 1,
									borderColor: chartColors.blue,
									backgroundColor: 'rgba(0,0,0,0)',
									data: recall.cri.R.slice(0, n),
								},
							]
						: []),
				],
			}}
			options={{
				maintainAspectRatio: false,
				indexAxis: 'y',
				elements: {
					bar: {
						borderWidth: 2,
					},
				},
				scales: {
					x: {
						min: 0,
						max: 100,
						grid: {
							display: true,
						},
					},
					y: {
						grid: {
							display: true,
						},
					},
				},
				plugins: {
					legend: {
						display: false,
					},
				},
			}}
		/>
	);
}

/**
 * Half the side of a target box, in U*V* units: the colour difference that gives Ri = 90
 * (Ri = 100 - 4.6 ΔE). A sample whose test point lands inside its box renders at about 90
 * or better, as on a vectorscope where each colour bar's dot should land in its box.
 */
const TARGET_HALF = 10 / 4.6;

/**
 * Draws the shift chart as a vectorscope would: a target box at each
 * sample's reference point with its label, the trace to its test point and a glowing beam
 * dot where it lands. The datasets keep their invisible
 * points so tooltips still work.
 */
const labelOptions = (chart: Chart<'scatter'>) =>
	((chart.options.plugins as Record<string, unknown> | undefined)?.vectorTargets ?? {}) as { labels?: boolean };
const vectorTargets: Plugin<'scatter'> = {
	id: 'vectorTargets',
	// The boxes and labels are part of the graticule: drawn after the phosphor afterglow
	// is captured (list this after `phosphor`), so they never trail or flare.
	afterDraw(chart: Chart<'scatter'>) {
		const { ctx, chartArea: a, scales } = chart;
		const x = scales.x;
		const y = scales.y;
		const hw = Math.abs(x.getPixelForValue(TARGET_HALF) - x.getPixelForValue(0));
		const hh = Math.abs(y.getPixelForValue(TARGET_HALF) - y.getPixelForValue(0));
		ctx.save();
		ctx.beginPath();
		ctx.rect(a.left, a.top, a.width, a.height);
		ctx.clip();
		ctx.lineWidth = 1;
		chart.data.datasets.forEach((ds, i) => {
			if (!chart.isDatasetVisible(i)) return;
			const ref = ds.data[0] as { x: number; y: number };
			const px = x.getPixelForValue(ref.x);
			const py = y.getPixelForValue(ref.y);
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
			ctx.strokeRect(px - hw, py - hh, 2 * hw, 2 * hh);
		});

		if (labelOptions(chart).labels === false) {
			ctx.restore();
			return;
		}
		// Labels sit outside each box, pointing away from the centre, as the colour-bar
		// targets on a vectorscope graticule are labelled (R, Mg, B, Cy, G, Yl). Like the
		// graticule they are printed, so they don't glow. Each label takes the first spot
		// around its box that stays on the screen and clears every box and placed label.
		const ox = x.getPixelForValue(0);
		const oy = y.getPixelForValue(0);
		const mono = getComputedStyle(chart.canvas).getPropertyValue('--eva-mono').trim() || 'monospace';
		const size = 9;
		ctx.font = `500 ${size}px ${mono}`;
		ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
		ctx.textAlign = 'left';
		ctx.textBaseline = 'top';
		type Rect = { x: number; y: number; w: number; h: number };
		const hit = (p: Rect, q: Rect) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
		const inside = (r: Rect) =>
			r.x >= a.left + 1 && r.x + r.w <= a.right - 1 && r.y >= a.top + 1 && r.y + r.h <= a.bottom - 1;
		const shown = chart.data.datasets
			.map((ds, i) => ({ ds, i }))
			.filter(({ i }) => chart.isDatasetVisible(i))
			.map(({ ds }) => {
				const [ref, test] = ds.data as { x: number; y: number }[];
				return {
					label: ds.label ?? '',
					px: x.getPixelForValue(ref.x),
					py: y.getPixelForValue(ref.y),
					tx: x.getPixelForValue(test.x),
					ty: y.getPixelForValue(test.y),
				};
			});
		const taken: Rect[] = [
			...shown.map(({ px, py }) => ({ x: px - hw, y: py - hh, w: 2 * hw, h: 2 * hh })),
			// the beam dots with their halo
			...shown.map(({ tx, ty }) => ({ x: tx - 7, y: ty - 7, w: 14, h: 14 })),
		];
		// the traces, sampled along their length
		const crossesTrace = (r: Rect) =>
			shown.some(({ px, py, tx, ty }) => {
				const n = Math.ceil(Math.hypot(tx - px, ty - py) / 3);
				for (let k = 0; k <= n; k++) {
					const qx = px + ((tx - px) * k) / n;
					const qy = py + ((ty - py) * k) / n;
					if (qx >= r.x && qx <= r.x + r.w && qy >= r.y && qy <= r.y + r.h) return true;
				}
				return false;
			});
		const gap = 3;
		for (const { label, px, py } of shown) {
			const w = ctx.measureText(label).width;
			const h = size;
			const len = Math.hypot(px - ox, py - oy);
			const dx = len > 1 ? (px - ox) / len : 0;
			const dy = len > 1 ? (py - oy) / len : -1;
			// radial first, then the four sides and the corners
			const rx = px + dx * (hw + gap + w / 2);
			const ry = py + dy * (hh + gap + h / 2);
			const centres: [number, number][] = [
				[rx, ry],
				[px, py - hh - gap - h / 2],
				[px, py + hh + gap + h / 2],
				[px + hw + gap + w / 2, py],
				[px - hw - gap - w / 2, py],
				[px + hw + gap + w / 2, py - hh - h / 2],
				[px - hw - gap - w / 2, py - hh - h / 2],
				[px + hw + gap + w / 2, py + hh + h / 2],
				[px - hw - gap - w / 2, py + hh + h / 2],
			];
			const spots = centres.map(([cx, cy]) => ({ x: cx - w / 2, y: cy - h / 2, w, h }));
			const free = (r: Rect) => inside(r) && !taken.some((t) => hit(r, t));
			const spot =
				spots.find((r) => free(r) && !crossesTrace(r)) ?? spots.find(free) ?? spots.find(inside) ?? spots[0];
			taken.push(spot);
			ctx.fillText(label, spot.x, spot.y);
		}
		ctx.restore();
	},
	afterDatasetsDraw(chart: Chart<'scatter'>) {
		const { ctx, chartArea: a, scales } = chart;
		ctx.save();
		ctx.beginPath();
		ctx.rect(a.left, a.top, a.width, a.height);
		ctx.clip();
		ctx.globalCompositeOperation = 'lighter';
		chart.data.datasets.forEach((ds, i) => {
			if (!chart.isDatasetVisible(i)) return;
			const [ref, test] = ds.data as { x: number; y: number }[];
			const x0 = scales.x.getPixelForValue(ref.x);
			const y0 = scales.y.getPixelForValue(ref.y);
			const x1 = scales.x.getPixelForValue(test.x);
			const y1 = scales.y.getPixelForValue(test.y);
			if (![x0, y0, x1, y1].every(Number.isFinite)) return;
			const color = ds.backgroundColor as string;
			// the beam spot: a soft halo, the dot, and a hot centre
			ctx.fillStyle = color;
			ctx.globalAlpha = 0.25;
			ctx.beginPath();
			ctx.arc(x1, y1, 7, 0, 2 * Math.PI);
			ctx.fill();
			ctx.globalAlpha = 1;
			ctx.beginPath();
			ctx.arc(x1, y1, 3.4, 0, 2 * Math.PI);
			ctx.fill();
			ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
			ctx.beginPath();
			ctx.arc(x1, y1, 1.2, 0, 2 * Math.PI);
			ctx.fill();
		});
		ctx.restore();
	},
};

type Range = [number, number];
type Area = { width: number; height: number };

/**
 * The ranges that make a U*V* unit the same length on both axes, centred on the neutral
 * point, with at least ±half on each: a shift looks the same in every direction and the
 * target boxes stay square. The axis with room to spare is widened.
 */
function fitRanges(half: number, area: Area | undefined): Record<'x' | 'y', { min: number; max: number }> {
	if (!area || area.width <= 0 || area.height <= 0)
		return { x: { min: -half, max: half }, y: { min: -half, max: half } };
	const u = (2 * half) / Math.min(area.width, area.height);
	return {
		x: { min: (-u * area.width) / 2, max: (u * area.width) / 2 },
		y: { min: (-u * area.height) / 2, max: (u * area.height) / 2 },
	};
}

/**
 * Keeps the axes at fitRanges(half()). The plot area is only known after a layout, so the
 * ranges use the last one and a frame later the chart is updated once more if the area
 * changed. While the beam slews (slewing()), the ranges slewScales sets are kept instead.
 */
function equalAspect(half: () => number, slewing: () => boolean) {
	const last: Record<string, Range> = {};
	const afterDataLimits = (scale: Scale) => {
		const axis = scale.axis as 'x' | 'y';
		const o = scale.options as { min?: number; max?: number };
		if (slewing()) {
			// React may swap in options without the slew's ranges for a frame: keep the last
			if (typeof o.min === 'number' && typeof o.max === 'number') last[axis] = [o.min, o.max];
		} else {
			const r = fitRanges(half(), scale.chart.chartArea)[axis];
			last[axis] = [r.min, r.max];
		}
		[scale.min, scale.max] = last[axis] ?? [-half(), half()];
	};
	let passes = 0;
	const plugin: Plugin<'scatter'> = {
		id: 'equalAspect',
		afterLayout(chart) {
			if (slewing()) return;
			const { width: w, height: h } = chart.chartArea;
			const ux = (chart.scales.x.max - chart.scales.x.min) / w;
			const uy = (chart.scales.y.max - chart.scales.y.min) / h;
			if (Math.abs(ux / uy - 1) < 0.005) {
				passes = 0;
				return;
			}
			if (passes++ < 3) requestAnimationFrame(() => chart.update('none'));
		},
	};
	return { afterDataLimits, plugin };
}

/**
 * The grid, drawn like a graticule printed on the tube: over the trace and after the
 * phosphor afterglow is captured, so it never trails or flares (list it after `phosphor`).
 * MAG ×2 halves each division around the centre, so the gridlines end where they started;
 * while the beam slews they stay where they were, and only the scale numbers change.
 */
type Grid = { xs: number[]; ys: number[]; x0: number; y0: number };
const frozenGrids = new WeakMap<Chart, Grid>();
function gridOf(chart: Chart): Grid {
	const px = (sc: Scale) => sc.ticks.map((t) => sc.getPixelForValue(t.value));
	return {
		xs: px(chart.scales.x),
		ys: px(chart.scales.y),
		x0: chart.scales.x.getPixelForValue(0),
		y0: chart.scales.y.getPixelForValue(0),
	};
}
const freezeGrid = (chart: Chart) => frozenGrids.set(chart, gridOf(chart));
const scopeGrid: Plugin<'scatter'> = {
	id: 'scopeGrid',
	afterDraw(chart) {
		const c = chart as unknown as Chart;
		const g = frozenGrids.get(c) ?? gridOf(c);
		const { ctx, chartArea: a } = chart;
		ctx.save();
		ctx.lineWidth = 1;
		const line = (x0: number, y0: number, x1: number, y1: number, strong: boolean) => {
			ctx.strokeStyle = strong ? chartColors.line2 : chartColors.line;
			ctx.beginPath();
			ctx.moveTo(x0, y0);
			ctx.lineTo(x1, y1);
			ctx.stroke();
		};
		const snap = (v: number) => Math.round(v) + 0.5;
		for (const x of g.xs)
			if (x > a.left && x < a.right) line(snap(x), a.top, snap(x), a.bottom, Math.abs(x - g.x0) < 0.5);
		for (const y of g.ys)
			if (y > a.top && y < a.bottom) line(a.left, snap(y), a.right, snap(y), Math.abs(y - g.y0) < 0.5);
		ctx.restore();
	},
};

// Centred on the neutral point, as a vectorscope or a TM-30 colour vector graphic is:
// outward is more saturated, inward less. R9's deep red sits far out at about +118.
// MAG ×2 of the R1-R14 view halves each division, so the graticule stays put; R9 falls
// outside and is left out.
const HALF_R1_R8 = 45;
const HALF_ALL = 125;
const HALF_MAG = 62.5;
const R9 = 8;

function CriChart({ cri, showAll, mag }: { cri: CRI; showAll?: boolean; mag?: boolean }) {
	const target = !!(showAll && mag);
	// what the chart shows; it follows `target` once the beam has slewed there
	const [zoom, setZoom] = useState(target);
	const [slewing, setSlewing] = useState(false);
	const chartRef = useRef<Chart<'scatter'>>(null);
	const half = zoom ? HALF_MAG : showAll ? HALF_ALL : HALF_R1_R8;
	const halfRef = useRef(half);
	halfRef.current = half;
	const slewRef = useRef(false);
	const aspect = useMemo(
		() =>
			equalAspect(
				() => halfRef.current,
				() => slewRef.current
			),
		[]
	);
	useEffect(() => {
		const chart = chartRef.current as unknown as Chart | null;
		if (!showAll || !chart) {
			setZoom(target);
			return;
		}
		if (target === zoom || slewRef.current) return;
		freezeGrid(chart);
		slewRef.current = true;
		setSlewing(true);
		slewScales(chart, fitRanges(target ? HALF_MAG : HALF_ALL, chart.chartArea), () => {
			slewRef.current = false;
			frozenGrids.delete(chart);
			setSlewing(false);
			setZoom(target);
		});
	}, [target, showAll]);
	const step = zoom ? 12.5 : showAll ? 25 : 10;
	// the readouts are only valid once the trace has settled
	const hideWhileSlewing = slewing ? { color: 'transparent' } : {};
	return (
		<Scatter
			ref={chartRef}
			// a new chart for the other set of samples
			key={showAll ? 'all' : 'r1-r8'}
			data={{
				datasets: cri.UVPairs.slice(0, showAll ? cri.UVPairs.length : 8).map(({ ref, test }, i) => ({
					label: `R${i + 1}`,
					// R9 slides out of view as the beam slews in, and back in as it slews out
					hidden: zoom && !slewing && i === R9,
					borderColor: swatch[i],
					backgroundColor: swatch[i],
					datalabels: { display: false },
					// the markers are drawn by vectorTargets; the points stay for the tooltips
					pointRadius: 0,
					pointHoverRadius: 0,
					pointHitRadius: 8,
					showLine: true,
					data: [
						{ x: ref[0], y: ref[1] },
						{ x: test[0], y: test[1] },
					],
				})),
			}}
			options={{
				maintainAspectRatio: false,
				// a scope draws the trace where it is; equalAspect's extra layout pass also
				// needs element positions that no running animation overwrites
				animation: false,
				plugins: {
					// the targets are labelled on the graticule
					legend: { display: false },
					// @ts-expect-error options of a local plugin
					vectorTargets: { labels: !slewing },
					tooltip: {
						enabled: !slewing,
						callbacks: {
							title: (_tooltipItems) => `Difference`,
							beforeLabel: (tooltipItem) =>
								`R${tooltipItem.datasetIndex + 1} ${tooltipItem.dataIndex == 0 ? 'Ref' : 'Test'}`,
							label: (tooltipItem) =>
								`U*V*: ${tooltipItem.formattedValue} ${tooltipItem.dataIndex == 0 ? '' : `∆E: ${cri.DE[tooltipItem.datasetIndex].toFixed(3)}`}`,
						},
					},
				},
				// the ranges are set by equalAspect
				scales: {
					x: {
						afterDataLimits: aspect.afterDataLimits,
						// crowded labels are skipped, never turned: a turned label row is taller,
						// which would change the plot area equalAspect sized the axes for
						ticks: {
							stepSize: step,
							includeBounds: false,
							maxRotation: 0,
							autoSkipPadding: 8,
							...hideWhileSlewing,
						},
						// drawn by scopeGrid
						grid: { display: false },
					},
					y: {
						afterDataLimits: aspect.afterDataLimits,
						ticks: { stepSize: step, includeBounds: false, ...hideWhileSlewing },
						// drawn by scopeGrid
						grid: { display: false },
					},
				},
				elements: {
					line: {
						borderWidth: 1.5,
					},
				},
			}}
			plugins={[aspect.plugin, phosphor, vectorTargets, scopeGrid]}
		/>
	);
}

/** ΔRi scale and tolerance of the phase plot: ΔRi 5 is about ΔE 1.1. */
const PHASE_RANGE = 20;
const PHASE_LIMIT = 5;

/**
 * EVA-UI's phase plot as a match meter: one lead per sample, bending down to how far its
 * Ri is from the recalled light's. Two lamps that render colours alike meet at ±0;
 * samples past the band don't match. Beyond the scale a lead is pinned to the edge.
 */
function CriPhase({
	cri,
	recall,
	showAll,
	notes,
}: {
	cri: CRI;
	recall?: RecallCri;
	showAll: boolean;
	notes?: readonly string[];
}) {
	const n = showAll ? 14 : 8;
	const channels = useMemo(() => Array.from({ length: n }, (_, i) => ({ id: `R${i + 1}`, label: `R${i + 1}` })), [n]);
	const deltas = useMemo(
		() => (recall ? cri.R.slice(0, n).map((r, i) => r - recall.cri.R[i]) : []),
		[cri, recall, n]
	);
	const valid = deltas.length === n && deltas.every(Number.isFinite);
	// The model reads offsets as degrees and wraps them at ±180, so pin them to the scale first.
	const offsets = useMemo(
		() => Object.fromEntries(deltas.map((d, i) => [`R${i + 1}`, Math.max(-PHASE_RANGE, Math.min(PHASE_RANGE, d))])),
		[deltas]
	);
	if (!valid) {
		return (
			<div className="olm-phase-empty">
				{recall ? 'No reading to compare' : 'Recall a measurement to compare with'}
				<div className="olm-graph-tools">
					<GraphHelpButton help={graphHelp.criDelta} className="olm-graph-btn olm-help-btn" />
				</div>
			</div>
		);
	}
	const off = deltas.filter((d) => Math.abs(d) > PHASE_LIMIT).length;
	return (
		<Exportable name="CRI delta Ri" notes={notes} help={graphHelp.criDelta} className="olm-phase" data-rows={n}>
			<EvaPhasePlot
				channels={channels}
				offsets={offsets}
				range={PHASE_RANGE}
				threshold={PHASE_LIMIT}
				caption={`ΔRi vs ${recall?.name}`}
				captionJp="演色差"
				unit="ΔRi"
				ariaLabel={`Ri difference from ${recall?.name}: ${off} of ${n} samples beyond ±${PHASE_LIMIT}`}
			/>
		</Exportable>
	);
}

type Source = 'live' | 'sim';

/**
 * On a small panel the R1-R14 tiles would leave the scope too little room, so they move
 * into the scope's carousel as a third screen (the bar chart shows the same values).
 * Portrait: when the tiles would shrink the scope below 70 % of the panel's width
 * (everything but the scope takes about 370 px with them). Side by side: under 600 px tall.
 */
function useCompactPanel() {
	const ref = useRef<HTMLElement>(null);
	const [compact, setCompact] = useState(false);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const ro = new ResizeObserver(([entry]) => {
			const { width: w, height: h } = entry.contentRect;
			setCompact(w / h < 5 / 4 ? h - 370 < 0.7 * w : h < 600);
		});
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	return [ref, compact] as const;
}

export default function Cri() {
	const [meas] = useGlobalState('res_lm_measurement');
	const liveCri = useMemo(() => lm3CalcCRI(meas), [meas]);
	const [chartShowAll, setChartShowAll] = useState(false);
	// MAG ×2 of the R1-R14 shift chart, without R9
	const [chartMag, setChartMag] = useState(false);
	const [panelRef, compact] = useCompactPanel();
	const memoryRecall = useMemoryRecall();
	const refIlluminants = useRefIlluminants();
	const [isClient, setIsClient] = useState(false);
	// Memory comes from localStorage, which the server doesn't have.
	useEffect(() => {
		setIsClient(true);
	}, []);

	// Live: the LM3. Simulated: one of the user's standard illuminants, computed from its SPD.
	const [source, setSource] = useState<Source>('live');
	const illuminants = isClient ? refIlluminants : [];
	const [simCreated, setSimCreated] = useState<string>();
	const sim = illuminants.find((m) => `${m.created}` === simCreated) ?? illuminants[0];
	const simCri = useMemo(() => sim && calcCRI(sim.meas.CCT, sim.meas.SPD), [sim]);
	const simulating = source === 'sim' && !!sim;
	const subject = simulating
		? { CCT: sim.meas.CCT, Duv: sim.meas.Duv, cri: simCri }
		: { CCT: meas.CCT, Duv: meas.Duv, cri: liveCri };

	// Compare against a single entry: the CRI charts get unreadable with more.
	const recalled = (isClient ? memoryRecall : []).filter((m) => m.type === 'LM3' || m.type === 'ref');
	// Never compare a simulated illuminant with itself.
	const candidates = recalled.filter((m) => !(simulating && m.created === sim.created));
	const [pickedCreated, setPickedCreated] = useState<string>();
	const picked = candidates.find((m) => `${m.created}` === pickedCreated) ?? candidates[0];
	const recall = useMemo<RecallCri | undefined>(() => {
		const c = picked && memoryToCri(picked);
		return c ? { name: picked.name, cri: c } : undefined;
	}, [picked]);

	// as the readouts beside the scope show them; printed under every exported view
	const num = (v: number, digits = 0) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
	const exportNotes = [
		`CCT ${num(subject.CCT)} K · Duv ${num(subject.Duv, 3)} · Ra ${num(subject.cri.R[0])}`,
		...(simulating ? [`Simulated: ${sim.name}`] : []),
		...(recall ? [`${recall.name}: Ra ${num(recall.cri.R[0])}`] : []),
	];

	return (
		// Fills the viewport like the WB page: see .olm-instrument[data-panel="cri"] in ui.css.
		<Page data-fit="">
			<MyHead />
			<Title jp="演色評価数">OLM - CRI</Title>
			<Surface ref={panelRef} pad={false} className="olm-instrument" data-panel="cri">
				<div className="olm-instrument-grid">
					{/* The sides are columns of their own on wide panels; elsewhere their items join the grid. */}
					<div className="olm-instrument-side" data-side="start">
						<div className="olm-instrument-readouts">
							<CCT value={subject.CCT} />
							<Duv value={subject.Duv} />
							<TextField
								label="Ra"
								readOnly
								value={`${Math.round(subject.cri.R[0])}`}
								helperText={
									recall
										? `${recall.name}: ${Math.round(recall.cri.R[0])}`
										: recalled.length > 0
											? '\u00a0'
											: undefined
								}
							/>
						</div>
						{/* Keeps its size in either mode, so switching the source moves nothing. */}
						<div className="olm-cri-source">
							<Stack direction="row" gap={12}>
								<Overline>Source</Overline>
								<Segmented<Source>
									label="CRI source"
									value={source}
									onValueChange={setSource}
									options={[
										{ value: 'live', label: 'Live' },
										{ value: 'sim', label: 'Simulated' },
									]}
								/>
							</Stack>
							{source === 'sim' && !sim ? (
								<Text muted>
									No illuminants yet. Add one in{' '}
									<Link href="/setup" style={{ textDecoration: 'underline' }}>
										Setup → Memory → Add Illuminant
									</Link>
									.
								</Text>
							) : (
								<div
									className="olm-reserve olm-select-slot"
									data-hidden={simulating ? undefined : ''}
									inert={!simulating}
								>
									<Select
										label="Illuminant"
										value={sim ? `${sim.created}` : undefined}
										onValueChange={setSimCreated}
										options={illuminants.map((m) => ({ value: `${m.created}`, label: m.name }))}
									/>
								</div>
							)}
						</div>
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<ChartBox
									exportName="CRI colour vectors"
									exportNotes={exportNotes}
									help={graphHelp.criVectors}
								>
									<CriChart cri={subject.cri} showAll={chartShowAll} mag={chartMag} />
								</ChartBox>
								<ChartBox exportName="CRI Ri bars" exportNotes={exportNotes} help={graphHelp.criBars}>
									<CriBars cri={subject.cri} recall={recall} showAll={chartShowAll} />
								</ChartBox>
								<CriPhase
									cri={subject.cri}
									recall={recall}
									showAll={chartShowAll}
									notes={exportNotes}
								/>
								{compact && (
									<CriTiles cri={subject.cri} recall={recall} reserve={recalled.length > 0} screen />
								)}
							</Carousel>
							<div className="olm-chart-panel">
								<Toggle size="small" led pressed={chartShowAll} onPressedChange={setChartShowAll}>
									R9–R14
								</Toggle>
								<Toggle
									size="small"
									led
									disabled={!chartShowAll}
									pressed={chartShowAll && chartMag}
									onPressedChange={setChartMag}
								>
									MAG ×2
								</Toggle>
							</div>
						</div>
					</div>
					<div className="olm-instrument-side" data-side="end">
						<div className="olm-cri-rgrid">
							<div className="olm-cri-rgrid-head">
								<Overline>R1–R14</Overline>
								{recall && <span className="olm-cri-legend">{recall.name}</span>}
								{recalled.length > 1 && (
									<div className="olm-reserve" data-hidden={picked ? undefined : ''} inert={!picked}>
										<Segmented
											label="Recalled measurement to compare with"
											value={picked ? `${picked.created}` : ''}
											onValueChange={setPickedCreated}
											options={(candidates.length ? candidates : recalled).map((m) => ({
												value: `${m.created}`,
												label: m.name,
											}))}
										/>
									</div>
								)}
							</div>
							{!compact && <CriTiles cri={subject.cri} recall={recall} reserve={recalled.length > 0} />}
						</div>
						<div className="olm-instrument-controls">
							<Memory />
						</div>
					</div>
				</div>
			</Surface>
		</Page>
	);
}
