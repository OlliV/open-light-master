/**
 * The WB page's views besides the chromaticity diagram: the CCT–Duv chart with the ANSI
 * C78.377 bins, the colour match in MacAdam steps, the filter correction to a target white, and
 * the trend of CCT and Duv over time.
 */

import type { Chart, Plugin, Scale } from 'chart.js';
import { Line, Scatter } from 'components/Chart';
import { graphHelp } from 'components/graphHelp';
import ScopeChart from 'components/ScopeChart';
import { PanelButton, StatusPlate, type StatusTone, Toggle } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { cameraFilters, ccForDuv, suggestGels, suggestionText } from 'lib/gels';
import { useGlobalState } from 'lib/global';
import planckian_xy from 'lib/planckian';
import {
	ansiBinOf,
	ansiBins,
	correction,
	daylightXy,
	duvOfXy,
	fullCtb,
	fullCto,
	gelText,
	mired,
	nearestAnsiBin,
	sdcmStep,
	xy2upvp,
} from 'lib/wb';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

/** A white-balance reading: the live one, or a recalled one. */
export type WbPoint = { label: string; Ex: number; Ey: number; CCT: number; Duv: number };

/** Whether a reading has a white point at all: CCT is 0 before the first measurement. */
export const hasReading = (p: { CCT: number; Ex: number; Ey: number }) =>
	Number.isFinite(p.CCT) && p.CCT > 0 && Number.isFinite(p.Ex) && Number.isFinite(p.Ey) && p.Ex + p.Ey > 0;

const signed = (v: number, digits: number) => `${v < 0 ? '−' : v > 0 ? '+' : '±'}${Math.abs(v).toFixed(digits)}`;

/** A row of small keys under a chart's caption: choose what the chart compares against. */
function KeyRow({ children }: { children: ReactNode }) {
	return <div className="olm-cursor-keys">{children}</div>;
}

const noData = (
	<StatusPlate tone="neutral" jp="未測定">
		No data
	</StatusPlate>
);

/** Shared chart options: no legend, no data labels, no easing between readings. */
const quiet = {
	maintainAspectRatio: false,
	animation: false as const,
	plugins: { legend: { display: false }, datalabels: { display: false } },
};

const CCT_TICKS = [2500, 3000, 3500, 4000, 5000, 6500, 8000];
/** The bins span 2580–7040 K: a little either side, so the boxes get the width. */
const CCT_LO = 2300;
const CCT_HI = 8000;

/** The Planckian locus and the daylight locus on the CCT–Duv plane, against mired. */
const planckLine = [CCT_LO, CCT_HI].map((T) => ({ x: mired(T), y: 0 }));
const daylightLine = Array.from({ length: 21 }, (_, i) => 4000 + i * 200).map((T) => ({
	x: mired(T),
	y: duvOfXy(...daylightXy(T)),
}));

/**
 * CCT against Duv, as in lighting specifications: CCT on a mired scale (equal steps look about
 * equally different), the Planckian locus flat at Duv 0, the daylight locus just above it, and
 * the ANSI C78.377 bins of solid-state lighting as boxes.
 */
export function CctDuvChart({ live, recalls, readings }: { live: WbPoint; recalls: WbPoint[]; readings: string }) {
	const valid = hasReading(live);
	const bin = valid ? ansiBinOf(live.CCT, live.Duv) : undefined;
	const near = valid ? nearestAnsiBin(live.CCT, live.Duv) : undefined;
	const summary = !valid
		? undefined
		: bin
			? `In the ANSI ${bin.nominal} K bin: ${signed(live.CCT - bin.cct, 0)} K, Duv ${signed(live.Duv - bin.duv, 4)} from its centre`
			: `Outside the ANSI bins; nearest ${near.nominal} K: ${signed(live.CCT - near.cct, 0)} K, Duv ${signed(live.Duv - near.duv, 4)}`;
	const plate = !valid ? (
		noData
	) : bin ? (
		<StatusPlate tone="ok" jp="規格内">{`ANSI ${bin.nominal} K`}</StatusPlate>
	) : (
		<StatusPlate tone="warn" jp="規格外">
			Outside bins
		</StatusPlate>
	);
	const points = (p: WbPoint) => ({ x: mired(p.CCT), y: p.Duv });

	return (
		<ScopeChart
			caption="CCT–Duv · ANSI C78.377"
			help={graphHelp.cctDuv}
			jp="色度範囲"
			status={plate}
			note={<p>{summary ?? 'Boxes: the ANSI C78.377 bins for LED lighting, 2700–6500 K.'}</p>}
			exportPrefix="WB"
			exportNotes={[readings, ...(summary ? [summary] : [])]}
		>
			<Scatter
				data={{
					datasets: [
						{
							label: 'Planckian locus',
							data: planckLine,
							showLine: true,
							borderColor: chartColors.line2,
							borderWidth: 1,
							pointRadius: 0,
						},
						{
							label: 'Daylight locus',
							data: daylightLine,
							showLine: true,
							borderColor: chartColors.muted,
							borderDash: [4, 3],
							borderWidth: 1,
							pointRadius: 0,
						},
						{
							label: 'Recalled',
							data: recalls.filter(hasReading).map(points),
							borderColor: chartColors.blueDim,
							backgroundColor: chartColors.blueDim,
							pointRadius: 3,
						},
						{
							label: 'Live',
							data: valid ? [points(live)] : [],
							borderColor: chartColors.live,
							backgroundColor: chartColors.live,
							pointRadius: 4,
						},
					],
				}}
				options={{
					...quiet,
					plugins: {
						...quiet.plugins,
						tooltip: {
							callbacks: {
								label: (item) =>
									`${item.dataset.label}: ${Math.round(1e6 / item.parsed.x)} K, Duv ${item.parsed.y.toFixed(4)}`,
							},
						},
						annotation: {
							annotations: Object.fromEntries(
								ansiBins.map((b, i) => [
									`bin${b.nominal}`,
									{
										type: 'box' as const,
										drawTime: 'beforeDatasetsDraw' as const,
										xMin: mired(b.cct + b.cctTol),
										xMax: mired(b.cct - b.cctTol),
										yMin: b.duv - b.duvTol,
										yMax: b.duv + b.duvTol,
										borderColor: b === bin ? chartColors.live : chartColors.muted,
										borderWidth: b === bin ? 2 : 1,
										backgroundColor: b === bin ? 'rgba(213, 180, 101, 0.12)' : 'transparent',
										label: {
											display: true,
											content: `${b.nominal}`,
											// alternately above and below: neighbouring boxes are narrow
											position: {
												x: 'center' as const,
												y: i % 2 ? ('end' as const) : ('start' as const),
											},
											yAdjust: i % 2 ? 14 : -14,
											color: b === bin ? chartColors.live : chartColors.muted,
											font: { size: 10 },
											padding: 2,
										},
									},
								])
							),
						},
					},
					scales: {
						x: {
							type: 'linear',
							min: mired(CCT_HI),
							max: mired(CCT_LO),
							// warm on the left, cool on the right, as CCT reads
							reverse: true,
							afterBuildTicks: (scale: Scale) => {
								scale.ticks = CCT_TICKS.map((T) => ({ value: mired(T) }));
							},
							ticks: { color: chartColors.muted, callback: (v) => `${Math.round(1e6 / Number(v))}` },
							title: { display: true, text: 'CCT [K], mired scale', color: chartColors.muted },
						},
						y: {
							min: -0.02,
							max: 0.02,
							ticks: { color: chartColors.muted, stepSize: 0.005, callback: (v) => Number(v).toFixed(3) },
							title: { display: true, text: 'Duv', color: chartColors.muted },
						},
					},
				}}
			/>
		</ScopeChart>
	);
}

/** The steps drawn around the target: 1, 3 and 5 are the usual limits of a matched set of lamps. */
const SDCM_RINGS = [1, 2, 3, 4, 5, 7];
/** Half the plotted width, in units of 0.001 Δu′. */
const MATCH_HALF = 9;

const ring = (n: number) =>
	Array.from({ length: 73 }, (_, i) => {
		const a = (i / 72) * 2 * Math.PI;
		return { x: n * sdcmStep * 1e3 * Math.cos(a), y: n * sdcmStep * 1e3 * Math.sin(a) };
	});

/**
 * Keeps a plot's units square, so the rings are round: after each layout, reports the y half-range
 * that the plot area's shape asks for, given the x range. The chart is drawn again with it.
 */
function squarePlot(onHalfY: (half: number) => void): Plugin {
	return {
		id: 'squarePlot',
		afterLayout(chart: Chart) {
			const { width, height } = chart.chartArea ?? {};
			if (width > 0 && height > 0) onHalfY((MATCH_HALF * height) / width);
		},
	};
}

/** How close a colour difference in MacAdam steps is to a match. */
function matchPlate(steps: number) {
	const tone: StatusTone = steps <= 3 ? 'ok' : steps <= 7 ? 'warn' : 'alert';
	const jp = steps <= 1 ? '一致' : steps <= 3 ? '近似' : '差異';
	return <StatusPlate tone={tone} jp={jp}>{`${steps.toFixed(1)}-step`}</StatusPlate>;
}

/**
 * How closely the light matches a target white, in MacAdam steps (SDCM): u′v′ around the target,
 * with rings at 1 to 7 steps. The target is a recalled reading, to match lamps against each
 * other, or the centre of the nearest ANSI bin.
 */
export function ColourMatchChart({ live, recalls, readings }: { live: WbPoint; recalls: WbPoint[]; readings: string }) {
	const valid = hasReading(live);
	const usable = recalls.filter(hasReading);
	const [pick, setPick] = useState<string>('auto');
	const [halfY, setHalfY] = useState(MATCH_HALF);
	// only a change of a few per cent redraws: the y tick labels' width moves the plot area a little
	const square = useMemo(() => squarePlot((h) => setHalfY((old) => (Math.abs(h - old) / old > 0.02 ? h : old))), []);
	const recall = usable.find((r) => r.label === pick) ?? (pick === 'ansi' ? undefined : usable[0]);
	const bin = nearestAnsiBin(valid ? live.CCT : 5000, valid ? live.Duv : 0);
	const target: WbPoint = recall ?? {
		label: `ANSI ${bin.nominal} K`,
		CCT: bin.cct,
		Duv: bin.duv,
		...(() => {
			const [x, y] = planckian_xy(bin.cct, bin.duv);
			return { Ex: x, Ey: y };
		})(),
	};
	const [tu, tv] = xy2upvp(target.Ex, target.Ey);
	const rel = (p: WbPoint) => {
		const [u, v] = xy2upvp(p.Ex, p.Ey);
		return { x: (u - tu) * 1e3, y: (v - tv) * 1e3 };
	};
	const d = valid ? rel(live) : undefined;
	const duv = d ? Math.hypot(d.x, d.y) / 1e3 : Number.NaN;
	const steps = duv / sdcmStep;
	const summary = d
		? `vs ${target.label}: Δu′v′ ${duv.toFixed(4)} ≈ ${steps.toFixed(1)} MacAdam steps (Δu′ ${signed(d.x / 1e3, 4)}, Δv′ ${signed(d.y / 1e3, 4)})`
		: undefined;

	return (
		<ScopeChart
			caption="Colour match · SDCM"
			help={graphHelp.colourMatch}
			jp="色差"
			status={d ? matchPlate(steps) : noData}
			note={
				<>
					<KeyRow>
						{usable.slice(0, 3).map((r) => (
							<Toggle
								key={r.label}
								size="small"
								led
								pressed={recall === r}
								onPressedChange={() => setPick(r.label)}
								title={`Compare with the recalled ${r.label}`}
							>
								{r.label}
							</Toggle>
						))}
						<Toggle
							size="small"
							led
							pressed={!recall}
							onPressedChange={() => setPick('ansi')}
							title="Compare with the centre of the nearest ANSI C78.377 bin"
						>
							ANSI centre
						</Toggle>
					</KeyRow>
					<p>{summary ?? `Target: ${target.label}. Rings: 1–7 MacAdam steps (Δu′v′ = n × ${sdcmStep}).`}</p>
				</>
			}
			exportPrefix="WB"
			exportNotes={[
				readings,
				...(summary ? [summary] : []),
				`Rings: n × Δu′v′ ${sdcmStep} (MacAdam step, circle approximation)`,
			]}
		>
			<Scatter
				plugins={[square]}
				data={{
					datasets: [
						...SDCM_RINGS.map((n) => ({
							label: `${n}-step`,
							data: ring(n),
							showLine: true,
							borderColor: n === 3 ? chartColors.line2 : chartColors.line,
							borderWidth: n === 3 ? 1.5 : 1,
							pointRadius: 0,
						})),
						{
							label: target.label,
							data: [{ x: 0, y: 0 }],
							pointStyle: 'crossRot',
							borderColor: chartColors.ink,
							borderWidth: 2,
							pointRadius: 7,
						},
						{
							label: 'Recalled',
							data: usable.filter((r) => r !== recall).map(rel),
							borderColor: chartColors.blueDim,
							backgroundColor: chartColors.blueDim,
							pointRadius: 3,
						},
						{
							label: 'Live',
							data: d ? [d] : [],
							borderColor: chartColors.live,
							backgroundColor: chartColors.live,
							pointRadius: 4,
						},
					],
				}}
				options={{
					...quiet,
					plugins: {
						...quiet.plugins,
						tooltip: {
							callbacks: {
								label: (item) =>
									`${item.dataset.label}: ${(Math.hypot(item.parsed.x, item.parsed.y) / 1e3 / sdcmStep).toFixed(1)} steps`,
							},
						},
						annotation: {
							annotations: Object.fromEntries(
								[1, 3, 5, 7].map((n) => [
									`r${n}`,
									{
										type: 'label' as const,
										xValue: n * sdcmStep * 1e3 * Math.SQRT1_2,
										yValue: n * sdcmStep * 1e3 * Math.SQRT1_2,
										content: `${n}`,
										color: chartColors.muted,
										font: { size: 10 },
									},
								])
							),
						},
					},
					scales: {
						x: {
							type: 'linear',
							min: -MATCH_HALF,
							max: MATCH_HALF,
							ticks: { color: chartColors.muted, stepSize: 3 },
							title: { display: true, text: 'Δu′ ×10⁻³', color: chartColors.muted },
						},
						y: {
							type: 'linear',
							min: -halfY,
							max: halfY,
							// the range follows the plot's shape: no ticks at its odd ends
							ticks: { color: chartColors.muted, stepSize: 3, includeBounds: false },
							title: { display: true, text: 'Δv′ ×10⁻³', color: chartColors.muted },
						},
					},
				}}
			/>
		</ScopeChart>
	);
}

/** Target whites for the correction: tungsten, halogen, fluorescent, daylight, D65. */
const TARGETS = [2700, 3200, 4300, 5600, 6500];
const CORR_MIRED = 200;
const CORR_DUV = 15;

/**
 * The filter that brings the light to a target white, as on a camera's white-balance shift grid:
 * amber–blue across in mired (CTO warms, CTB cools), green–magenta up and down in Duv.
 */
export function CorrectionChart({ live, readings }: { live: WbPoint; readings: string }) {
	const valid = hasReading(live);
	const [target, setTarget] = useState(5600);
	const c = valid ? correction(live.CCT, live.Duv, target) : undefined;
	const green = c
		? Math.abs(c.duv) < 0.0005
			? 'no green/magenta correction'
			: `Duv ${signed(c.duv, 4)} (${c.duv < 0 ? 'minus green, toward magenta' : 'plus green'})`
		: '';
	const summary = c ? `To ${target} K: ${signed(c.mired, 0)} mired ≈ ${gelText(c.mired)}; ${green}` : undefined;
	const [gelBrand] = useGlobalState('gelBrand');
	// magenta (minus green) is positive CC, and lowers Duv
	const cc = c ? ccForDuv(c.duv, target) : 0;
	const brandGels = c ? suggestGels(c.mired, cc, gelBrand) : [];
	const gelLinesText = brandGels.map((b) => `${b.brand}: ${suggestionText(b)}`);
	const lens = c ? cameraFilters(c.mired, cc) : undefined;
	const lensText = lens
		? `Lens: ${lens.lb}${lens.wratten ? ` (Wratten ${lens.wratten})` : ''} · ${lens.cc}`
		: undefined;
	const gelLines = [-1, -0.5, -0.25, 0.25, 0.5, 1].map((f) => ({
		f,
		x: f > 0 ? f * fullCto : -f * fullCtb,
		label: `${Math.abs(f) === 1 ? 'Full ' : Math.abs(f) === 0.5 ? '½ ' : '¼ '}${f > 0 ? 'CTO' : 'CTB'}`,
	}));

	return (
		<ScopeChart
			caption="Correction · filter"
			help={graphHelp.correction}
			jp="補正"
			status={
				c ? (
					<StatusPlate tone="neutral" jp="フィルター">
						{brandGels.length
							? suggestionText(brandGels[0]) === 'none'
								? 'none'
								: `${brandGels[0].brand} ${suggestionText(brandGels[0])}`
							: gelText(c.mired)}
					</StatusPlate>
				) : (
					noData
				)
			}
			note={
				<>
					<KeyRow>
						{TARGETS.map((T) => (
							<Toggle
								key={T}
								size="small"
								led
								pressed={target === T}
								onPressedChange={() => setTarget(T)}
								title={`Correct to ${T} K on the Planckian locus`}
							>
								{`${T} K`}
							</Toggle>
						))}
					</KeyRow>
					<p>
						{summary ??
							`Gels: LEE 204 full CTO ${signed(fullCto, 0)} mired, LEE 201 full CTB ${fullCtb} mired.`}
					</p>
					{gelLinesText.map((t) => (
						<p key={t}>{t}</p>
					))}
					{lensText && <p>{lensText}</p>}
				</>
			}
			exportPrefix="WB"
			exportNotes={[
				readings,
				...(summary ? [summary] : []),
				...gelLinesText,
				...(lensText ? [lensText] : []),
				`Gels as fractions of LEE 204 full CTO (${signed(fullCto, 0)} mired) and LEE 201 full CTB (${fullCtb} mired)`,
			]}
		>
			<Scatter
				data={{
					datasets: [
						{
							label: 'Correction',
							data: c
								? [
										{ x: 0, y: 0 },
										{ x: c.mired, y: c.duv * 1e3 },
									]
								: [],
							showLine: true,
							borderColor: chartColors.live,
							backgroundColor: chartColors.live,
							borderWidth: 1,
							pointRadius: [0, 5],
						},
					],
				}}
				options={{
					...quiet,
					plugins: {
						...quiet.plugins,
						tooltip: {
							callbacks: {
								label: (item) =>
									`${signed(item.parsed.x, 0)} mired (${gelText(item.parsed.x)}), Duv ${signed(item.parsed.y / 1e3, 4)}`,
							},
						},
						annotation: {
							annotations: {
								...Object.fromEntries(
									gelLines.map(({ f, x, label }) => [
										`gel${f}`,
										{
											type: 'line' as const,
											drawTime: 'beforeDatasetsDraw' as const,
											xMin: x,
											xMax: x,
											borderColor: chartColors.line2,
											borderWidth: 1,
											borderDash: Math.abs(f) === 1 ? undefined : [3, 3],
											label: {
												display: true,
												content: label,
												position: 'start' as const,
												color: chartColors.muted,
												backgroundColor: 'transparent',
												font: { size: 10 },
											},
										},
									])
								),
								target: {
									type: 'point' as const,
									xValue: 0,
									yValue: 0,
									pointStyle: 'crossRot',
									radius: 7,
									borderColor: chartColors.ink,
									borderWidth: 2,
									backgroundColor: 'transparent',
								},
							},
						},
					},
					scales: {
						x: {
							type: 'linear',
							min: -CORR_MIRED,
							max: CORR_MIRED,
							ticks: { color: chartColors.muted, stepSize: 50 },
							title: {
								display: true,
								text: '← cooler (CTB) · mired · warmer (CTO) →',
								color: chartColors.muted,
							},
						},
						y: {
							type: 'linear',
							min: -CORR_DUV,
							max: CORR_DUV,
							ticks: { color: chartColors.muted, stepSize: 5 },
							title: {
								display: true,
								text: '← minus green · Duv ×10⁻³ · plus green →',
								color: chartColors.muted,
							},
						},
					},
				}}
			/>
		</ScopeChart>
	);
}

/** A reading in the trend: when [ms], CCT [K], Duv. */
type TrendSample = { t: number; CCT: number; Duv: number };
/** An hour at the fastest poll rate, ten minutes at 100 Hz… enough to see a lamp warm up. */
const TREND_MAX = 3600;

/** Keeps every new reading while the page is open, for the trend. */
export function useWbHistory(live: WbPoint, measurement: unknown) {
	const [samples, setSamples] = useState<TrendSample[]>([]);
	const last = useRef<unknown>(null);
	useEffect(() => {
		if (measurement === last.current || !hasReading(live)) return;
		last.current = measurement;
		setSamples((s) => [...s.slice(-(TREND_MAX - 1)), { t: Date.now(), CCT: live.CCT, Duv: live.Duv }]);
	}, [measurement, live]);
	return [samples, () => setSamples([])] as const;
}

const stats = (v: number[]) => {
	const mean = v.reduce((a, b) => a + b, 0) / v.length;
	return { mean, min: Math.min(...v), max: Math.max(...v) };
};

/** CCT and Duv over time while the meter polls: warm-up drift, dimming shifts, stability. */
export function TrendChart({
	samples,
	onClear,
	readings,
}: {
	samples: readonly TrendSample[];
	onClear: () => void;
	readings: string;
}) {
	const t0 = samples[0]?.t ?? 0;
	const span = samples.length ? (samples[samples.length - 1].t - t0) / 1e3 : 0;
	const cct = samples.length ? stats(samples.map((s) => s.CCT)) : undefined;
	const duv = samples.length ? stats(samples.map((s) => s.Duv)) : undefined;
	const summary =
		cct && duv
			? `${samples.length} readings over ${span.toFixed(0)} s · CCT ${cct.mean.toFixed(0)} K (${cct.min.toFixed(0)}–${cct.max.toFixed(0)}) · Duv ${duv.mean.toFixed(4)} (${duv.min.toFixed(4)}–${duv.max.toFixed(4)})`
			: undefined;

	return (
		<ScopeChart
			caption="Trend"
			help={graphHelp.trend}
			jp="推移"
			status={
				<PanelButton disabled={!samples.length} title="Forget the readings so far" onClick={onClear}>
					Clear
				</PanelButton>
			}
			note={<p>{summary ?? 'Start measurements: each reading is added while this page is open.'}</p>}
			exportPrefix="WB"
			exportNotes={[readings, ...(summary ? [summary] : [])]}
		>
			<Line
				data={{
					datasets: [
						{
							label: 'CCT',
							data: samples.map((s) => ({ x: (s.t - t0) / 1e3, y: s.CCT })),
							borderColor: chartColors.live,
							borderWidth: 1,
							pointRadius: 0,
							yAxisID: 'y',
						},
						{
							label: 'Duv',
							data: samples.map((s) => ({ x: (s.t - t0) / 1e3, y: s.Duv })),
							borderColor: chartColors.blue,
							borderDash: [4, 3],
							borderWidth: 1,
							pointRadius: 0,
							yAxisID: 'y1',
						},
					],
				}}
				options={{
					...quiet,
					plugins: {
						...quiet.plugins,
						legend: { display: true, labels: { color: chartColors.muted, boxHeight: 1 } },
					},
					scales: {
						x: {
							type: 'linear',
							min: 0,
							suggestedMax: 10,
							ticks: { color: chartColors.muted },
							title: { display: true, text: 'Time [s]', color: chartColors.muted },
						},
						y: {
							position: 'left',
							ticks: { color: chartColors.muted, callback: (v) => Number(v).toFixed(0) },
							title: { display: true, text: 'CCT [K]', color: chartColors.muted },
						},
						y1: {
							position: 'right',
							grid: { display: false },
							ticks: { color: chartColors.muted, callback: (v) => Number(v).toFixed(4) },
							title: { display: true, text: 'Duv', color: chartColors.muted },
						},
					},
				}}
			/>
		</ScopeChart>
	);
}
