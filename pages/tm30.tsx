import type { Plugin, Scale } from 'chart.js';
import Carousel from 'components/Carousel';
import CCT from 'components/CCT';
import { Bar, Scatter } from 'components/Chart';
import Duv from 'components/Duv';
import { graphHelp } from 'components/graphHelp';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, Overline, Page, Segmented, Select, Stack, Surface, Text, TextField } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { calcCRI } from 'lib/cri';
import { type MemoryItem, useGlobalState, useMemoryRecall, useRefIlluminants } from 'lib/global';
import { lm3Spd } from 'lib/lm3calc';
import { binColours, calcTM30, HUE_BINS, type TM30 } from 'lib/tm30';
import Link from 'next/link';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';

/** One recalled memory item to compare the live measurement against. */
type RecallTm30 = { name: string; tm30: TM30 };

function memoryToSpd({ type, meas }: MemoryItem): Float64Array | null {
	// @ts-expect-error meas is LM3Measurement for 'LM3' and RefMeasurement for 'ref'
	if (type === 'LM3') return lm3Spd(meas);
	// @ts-expect-error see above
	if (type === 'ref') return meas.SPD;
	return null;
}

const binLabels = Array.from({ length: HUE_BINS }, (_, j) => `h${j + 1}`);
/** The test light's line, red as on a TM-30 colour vector graphic. */
const testRed = '#ff4a3d';
const fmt = (v: number | undefined, digits = 0) => (v !== undefined && Number.isFinite(v) ? v.toFixed(digits) : '—');
const pct = (v: number | undefined) =>
	v !== undefined && Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%` : '—';

/** Half the side of the CVG's view, in units of the reference chroma. */
const CVG_HALF = 1.45;

/**
 * Keeps one unit the same length on both axes, centred on the neutral point, with at least
 * ±half each way: the reference stays a circle. The plot area is only known after a layout,
 * so the chart is laid out again once if it changed.
 */
function squareAxes(half: number) {
	const afterDataLimits = (scale: Scale) => {
		const a = scale.chart.chartArea;
		if (!a || a.width <= 0 || a.height <= 0) {
			scale.min = -half;
			scale.max = half;
			return;
		}
		const u = (2 * half) / Math.min(a.width, a.height);
		const span = scale.axis === 'x' ? a.width : a.height;
		scale.min = (-u * span) / 2;
		scale.max = (u * span) / 2;
	};
	let passes = 0;
	const plugin: Plugin<'scatter'> = {
		id: 'squareAxes',
		afterLayout(chart) {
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
 * The CVG's graticule and arrows: the hue-bin wedges, faintly in their colours, the
 * reference circle with rings at ±20 % chroma, and an arrow per bin from the reference to
 * the test light, in the bin's colour.
 */
const cvgGraticule: Plugin<'scatter'> = {
	id: 'cvgGraticule',
	beforeDatasetsDraw(chart) {
		const { ctx, chartArea: a, scales } = chart;
		const ox = scales.x.getPixelForValue(0);
		const oy = scales.y.getPixelForValue(0);
		const r = (v: number) => Math.abs(scales.x.getPixelForValue(v) - ox);
		const step = (2 * Math.PI) / HUE_BINS;
		ctx.save();
		ctx.beginPath();
		ctx.rect(a.left, a.top, a.width, a.height);
		ctx.clip();
		// canvas y points down: angles go clockwise, so negate them
		for (let j = 0; j < HUE_BINS; j++) {
			ctx.fillStyle = binColours[j];
			ctx.globalAlpha = 0.13;
			ctx.beginPath();
			ctx.moveTo(ox, oy);
			ctx.arc(ox, oy, r(CVG_HALF * 1.5), -j * step, -(j + 1) * step, true);
			ctx.closePath();
			ctx.fill();
		}
		ctx.globalAlpha = 1;
		ctx.lineWidth = 1;
		ctx.strokeStyle = chartColors.line;
		for (let j = 0; j < HUE_BINS; j++) {
			ctx.beginPath();
			ctx.moveTo(ox, oy);
			ctx.lineTo(ox + r(CVG_HALF * 1.5) * Math.cos(j * step), oy - r(CVG_HALF * 1.5) * Math.sin(j * step));
			ctx.stroke();
		}
		ctx.setLineDash([3, 3]);
		for (const ring of [0.8, 1.2]) {
			ctx.beginPath();
			ctx.arc(ox, oy, r(ring), 0, 2 * Math.PI);
			ctx.stroke();
		}
		ctx.setLineDash([]);
		// the reference: a circle
		ctx.strokeStyle = chartColors.ink;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(ox, oy, r(1), 0, 2 * Math.PI);
		ctx.stroke();
		// bin numbers just inside the edge
		const mono = getComputedStyle(chart.canvas).getPropertyValue('--eva-mono').trim() || 'monospace';
		ctx.font = `500 9px ${mono}`;
		ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const lr = Math.min(a.width, a.height) / 2 - 9;
		for (let j = 0; j < HUE_BINS; j++) {
			const th = (j + 0.5) * step;
			ctx.fillText(`${j + 1}`, ox + lr * Math.cos(th), oy - lr * Math.sin(th));
		}
		ctx.restore();
	},
	afterDatasetsDraw(chart) {
		const opts = (chart.options.plugins as Record<string, unknown> | undefined)?.cvgGraticule as
			| { arrows?: { ref: [number, number]; test: [number, number] }[] }
			| undefined;
		const arrows = opts?.arrows;
		if (!arrows) return;
		const { ctx, chartArea: a, scales } = chart;
		ctx.save();
		ctx.beginPath();
		ctx.rect(a.left, a.top, a.width, a.height);
		ctx.clip();
		ctx.lineWidth = 2;
		arrows.forEach(({ ref, test }, j) => {
			const x0 = scales.x.getPixelForValue(ref[0]);
			const y0 = scales.y.getPixelForValue(ref[1]);
			const x1 = scales.x.getPixelForValue(test[0]);
			const y1 = scales.y.getPixelForValue(test[1]);
			if (![x0, y0, x1, y1].every(Number.isFinite)) return;
			const len = Math.hypot(x1 - x0, y1 - y0);
			ctx.strokeStyle = binColours[j];
			ctx.fillStyle = binColours[j];
			ctx.beginPath();
			ctx.moveTo(x0, y0);
			ctx.lineTo(x1, y1);
			ctx.stroke();
			if (len > 4) {
				const ang = Math.atan2(y1 - y0, x1 - x0);
				const head = Math.min(7, len * 0.6);
				ctx.beginPath();
				ctx.moveTo(x1, y1);
				ctx.lineTo(x1 - head * Math.cos(ang - 0.45), y1 - head * Math.sin(ang - 0.45));
				ctx.lineTo(x1 - head * Math.cos(ang + 0.45), y1 - head * Math.sin(ang + 0.45));
				ctx.closePath();
				ctx.fill();
			}
		});
		ctx.restore();
	},
};

/** The ANSI/IES TM-30-18 colour vector graphic. */
function CvgChart({ tm30, recall }: { tm30: TM30 | null; recall?: RecallTm30 }) {
	const square = useMemo(() => squareAxes(CVG_HALF), []);
	const closed = (t: TM30) => [...t.cvg, t.cvg[0]].map(({ test }) => ({ x: test[0], y: test[1] }));
	const axis = {
		afterDataLimits: square.afterDataLimits,
		ticks: { display: false },
		grid: { display: false },
		border: { display: false },
	};
	return (
		<Scatter
			data={{
				datasets: [
					{
						label: 'Test',
						data: tm30 ? closed(tm30) : [],
						showLine: true,
						borderColor: testRed,
						backgroundColor: testRed,
						borderWidth: 2,
						pointRadius: 0,
						pointHitRadius: 10,
						datalabels: { display: false },
					},
					...(recall
						? [
								{
									label: recall.name,
									data: closed(recall.tm30),
									showLine: true,
									borderColor: chartColors.blue,
									backgroundColor: chartColors.blue,
									borderDash: [5, 4],
									borderWidth: 1.5,
									pointRadius: 0,
									pointHitRadius: 10,
									datalabels: { display: false },
								},
							]
						: []),
				],
			}}
			options={{
				maintainAspectRatio: false,
				animation: false,
				plugins: {
					legend: { display: false },
					// @ts-expect-error options of a local plugin
					cvgGraticule: { arrows: tm30?.cvg },
					tooltip: {
						filter: (item) => item.dataIndex < HUE_BINS,
						callbacks: {
							title: (items) => `Hue bin ${(items[0]?.dataIndex ?? 0) + 1}`,
							label: (item) => {
								const t = item.datasetIndex === 0 ? tm30 : recall?.tm30;
								const j = item.dataIndex;
								if (!t) return '';
								return `${item.dataset.label}: Rcs ${pct(t.Rcsh[j])}  Rhs ${fmt(t.Rhsh[j], 2)}  Rf,h ${fmt(t.Rfh[j])}`;
							},
						},
					},
				},
				scales: { x: axis, y: axis },
			}}
			plugins={[square.plugin, cvgGraticule]}
		/>
	);
}

function BinBars({
	values,
	recall,
	min,
	max,
	unit,
}: {
	values: number[];
	recall?: { name: string; values: number[] };
	min: number;
	max: number;
	unit: string;
}) {
	return (
		<Bar
			data={{
				labels: binLabels,
				datasets: [
					{
						label: unit,
						datalabels: { display: false },
						borderWidth: 1,
						borderColor: chartColors.line2,
						backgroundColor: binColours as string[],
						data: values,
					},
					...(recall
						? [
								{
									label: recall.name,
									datalabels: { display: false },
									borderWidth: 1.5,
									borderColor: chartColors.blue,
									backgroundColor: 'rgba(0,0,0,0)',
									data: recall.values,
								},
							]
						: []),
				],
			}}
			options={{
				maintainAspectRatio: false,
				animation: false,
				scales: {
					x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0, font: { size: 9 } } },
					y: { suggestedMin: min, suggestedMax: max, grid: { display: true } },
				},
				plugins: { legend: { display: false } },
			}}
		/>
	);
}

/** Rf against Rg, with Rg = 100 (no change in average saturation) marked. */
function RfRgPlane({ tm30, recall }: { tm30: TM30 | null; recall?: RecallTm30 }) {
	return (
		<Scatter
			data={{
				datasets: [
					{
						label: 'Rg = 100',
						data: [
							{ x: 50, y: 100 },
							{ x: 100, y: 100 },
						],
						showLine: true,
						borderColor: chartColors.line2,
						borderDash: [4, 4],
						borderWidth: 1,
						pointRadius: 0,
						pointHitRadius: 0,
						datalabels: { display: false },
					},
					...(recall
						? [
								{
									label: recall.name,
									data: [{ x: recall.tm30.Rf, y: recall.tm30.Rg }],
									borderColor: chartColors.blue,
									backgroundColor: chartColors.blueDim,
									pointRadius: 6,
									datalabels: { display: false },
								},
							]
						: []),
					{
						label: 'Live',
						data: tm30 ? [{ x: tm30.Rf, y: tm30.Rg }] : [],
						borderColor: chartColors.live,
						backgroundColor: chartColors.live,
						pointRadius: 6,
						datalabels: { display: false },
					},
				],
			}}
			options={{
				maintainAspectRatio: false,
				animation: false,
				plugins: {
					legend: { display: false },
					tooltip: {
						filter: (item) => item.dataset.label !== 'Rg = 100',
						callbacks: {
							label: (item) =>
								`${item.dataset.label}: Rf ${fmt(item.parsed.x)}  Rg ${fmt(item.parsed.y)}`,
						},
					},
				},
				scales: {
					x: { min: 50, max: 100, title: { display: true, text: 'Rf' }, ticks: { stepSize: 10 } },
					y: { min: 60, max: 140, title: { display: true, text: 'Rg' }, ticks: { stepSize: 10 } },
				},
			}}
		/>
	);
}

/** Local chroma shift of each hue bin as tiles, in the bin's colour, with the recalled value. */
function BinTiles({
	tm30,
	recall,
	reserve,
	screen,
}: {
	tm30: TM30 | null;
	recall?: RecallTm30;
	reserve?: boolean;
	screen?: boolean;
}) {
	return (
		<dl className="olm-rtiles" data-bins="" data-screen={screen ? '' : undefined}>
			{binLabels.map((label, j) => (
				<div
					key={label}
					className="olm-rtile"
					style={{ '--olm-swatch': binColours[j] } as CSSProperties}
					title={`${label}: Rcs ${pct(tm30?.Rcsh[j])}, Rhs ${fmt(tm30?.Rhsh[j], 2)}, Rf,h ${fmt(tm30?.Rfh[j])}${recall ? ` · ${recall.name}: Rcs ${pct(recall.tm30.Rcsh[j])}` : ''}`}
				>
					<dt>{label}</dt>
					<dd data-bloom="text">{pct(tm30?.Rcsh[j])}</dd>
					{(recall || reserve) && (
						<dd className="olm-rtile-recall">{recall ? pct(recall.tm30.Rcsh[j]) : ''}</dd>
					)}
				</div>
			))}
		</dl>
	);
}

type Source = 'live' | 'sim';

/** As on the CRI page: on a small panel the tiles become a screen of the scope's carousel. */
function useCompactPanel() {
	const ref = useRef<HTMLElement>(null);
	const [compact, setCompact] = useState(false);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const ro = new ResizeObserver(([entry]) => {
			const { width: w, height: h } = entry.contentRect;
			setCompact(w / h < 5 / 4 ? h - 420 < 0.7 * w : h < 600);
		});
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	return [ref, compact] as const;
}

export default function Tm30() {
	const [meas] = useGlobalState('res_lm_measurement');
	const liveSpd = useMemo(() => lm3Spd(meas), [meas]);
	const liveTm30 = useMemo(() => calcTM30(liveSpd), [liveSpd]);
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
	const simTm30 = useMemo(() => sim && calcTM30(sim.meas.SPD), [sim]);
	const simulating = source === 'sim' && !!sim;
	const subject = simulating
		? { Duv: sim.meas.Duv, spd: sim.meas.SPD, tm30: simTm30 ?? null }
		: { Duv: meas.Duv, spd: liveSpd, tm30: liveTm30 };
	const tm30 = subject.tm30;
	const ra = useMemo(() => (tm30 ? calcCRI(tm30.CCT, subject.spd).R[0] : Number.NaN), [tm30, subject.spd]);

	// Compare against a single entry: the CVG gets unreadable with more.
	const recalled = (isClient ? memoryRecall : []).filter((m) => m.type === 'LM3' || m.type === 'ref');
	// Never compare a simulated illuminant with itself.
	const candidates = recalled.filter((m) => !(simulating && m.created === sim.created));
	const [pickedCreated, setPickedCreated] = useState<string>();
	const picked = candidates.find((m) => `${m.created}` === pickedCreated) ?? candidates[0];
	const recall = useMemo<RecallTm30 | undefined>(() => {
		const spd = picked && memoryToSpd(picked);
		const t = spd && calcTM30(spd);
		return t ? { name: picked.name, tm30: t } : undefined;
	}, [picked]);
	const blank = Array<number>(HUE_BINS).fill(Number.NaN);
	// as the readouts beside the scope show them; printed under every exported view
	const exportNotes = [
		`CCT ${fmt(tm30?.CCT)} K · Duv ${fmt(subject.Duv, 3)} · Rf ${fmt(tm30?.Rf)} · Rg ${fmt(tm30?.Rg)} · Ra ${fmt(ra)}`,
		...(simulating ? [`Simulated: ${sim.name}`] : []),
		...(recall ? [`${recall.name}: Rf ${fmt(recall.tm30.Rf)} · Rg ${fmt(recall.tm30.Rg)}`] : []),
	];
	const reserveHelper = recalled.length > 0 ? ' ' : undefined;

	return (
		// Fills the viewport like the CRI page: see .olm-instrument[data-panel="tm30"] in ui.css.
		<Page data-fit="">
			<MyHead />
			<Title jp="演色性評価">OLM - TM-30</Title>
			<Surface ref={panelRef} pad={false} className="olm-instrument" data-panel="tm30">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-side" data-side="start">
						<div className="olm-instrument-readouts">
							<CCT value={tm30?.CCT ?? Number.NaN} />
							<Duv value={subject.Duv} />
							<TextField
								label="Rf"
								readOnly
								value={fmt(tm30?.Rf)}
								helperText={recall ? `${recall.name}: ${fmt(recall.tm30.Rf)}` : reserveHelper}
							/>
							<TextField
								label="Rg"
								readOnly
								value={fmt(tm30?.Rg)}
								helperText={recall ? `${recall.name}: ${fmt(recall.tm30.Rg)}` : reserveHelper}
							/>
							<TextField label="Ra" readOnly value={fmt(ra)} helperText={reserveHelper} />
						</div>
						{/* Keeps its size in either mode, so switching the source moves nothing. */}
						<div className="olm-cri-source">
							<Stack direction="row" gap={12}>
								<Overline>Source</Overline>
								<Segmented<Source>
									label="TM-30 source"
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
									exportName="TM-30 colour vector graphic"
									exportNotes={exportNotes}
									help={graphHelp.tm30Cvg}
								>
									<CvgChart tm30={tm30} recall={recall} />
								</ChartBox>
								<ChartBox
									exportName="TM-30 local chroma shift"
									exportNotes={exportNotes}
									help={graphHelp.tm30Rcs}
								>
									<BinBars
										values={tm30 ? tm30.Rcsh.map((v) => v * 100) : blank}
										recall={
											recall && {
												name: recall.name,
												values: recall.tm30.Rcsh.map((v) => v * 100),
											}
										}
										min={-30}
										max={30}
										unit="Rcs,h [%]"
									/>
								</ChartBox>
								<ChartBox
									exportName="TM-30 local fidelity"
									exportNotes={exportNotes}
									help={graphHelp.tm30Rfh}
								>
									<BinBars
										values={tm30?.Rfh ?? blank}
										recall={recall && { name: recall.name, values: recall.tm30.Rfh }}
										min={0}
										max={100}
										unit="Rf,h"
									/>
								</ChartBox>
								<ChartBox exportName="TM-30 Rf-Rg" exportNotes={exportNotes} help={graphHelp.tm30RfRg}>
									<RfRgPlane tm30={tm30} recall={recall} />
								</ChartBox>
								{compact && (
									<BinTiles tm30={tm30} recall={recall} reserve={recalled.length > 0} screen />
								)}
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-side" data-side="end">
						<div className="olm-cri-rgrid">
							<div className="olm-cri-rgrid-head">
								<Overline>Rcs,h1–h16</Overline>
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
							{!compact && <BinTiles tm30={tm30} recall={recall} reserve={recalled.length > 0} />}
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
