import type { Chart } from 'chart.js';
import { graphHelp } from 'components/graphHelp';
import { ChartBox, playSfx, Toggle } from 'components/ui';
import calcCCT from 'lib/cct';
import { chartColors } from 'lib/chartTheme';
import { fmt } from 'lib/format';
import { ansiEllipses, type Ellipse, ellipsePoints, macadam1942, nearestAnsiEllipse } from 'lib/macadam';
import planckianCalc_xy from 'lib/planckian';
import { xy2upvp } from 'lib/wb';
import { useEffect, useRef, useState } from 'react';
import { Scatter as cScatter } from 'react-chartjs-2';
import { makeChartTitle, pointRotationAuto, Scatter, type ScatterDataset } from './Chart';
import { graticule, phosphor, type ScaleRanges, slewScales } from './phosphor';

const spectral = [
	[0.1741, 0.005],
	[0.174, 0.005],
	[0.1738, 0.0049],
	[0.1736, 0.0049],
	[0.1733, 0.0048],
	[0.173, 0.0048],
	[0.1726, 0.0048],
	[0.1721, 0.0048],
	[0.1714, 0.0051],
	[0.1703, 0.0058],
	[0.1689, 0.0069],
	[0.1669, 0.0086],
	[0.1644, 0.0109],
	[0.1611, 0.0138],
	[0.1566, 0.0177],
	[0.151, 0.0227],
	[0.144, 0.0297],
	[0.1355, 0.0399],
	[0.1241, 0.0578],
	[0.1096, 0.0868],
	[0.0913, 0.1327],
	[0.0687, 0.2007],
	[0.0454, 0.295],
	[0.0235, 0.4127],
	[0.0082, 0.5384],
	[0.0039, 0.6548],
	[0.0139, 0.7502],
	[0.0389, 0.812],
	[0.0743, 0.8338],
	[0.1142, 0.8262],
	[0.1547, 0.8059],
	[0.1929, 0.7816],
	[0.2296, 0.7543],
	[0.2658, 0.7243],
	[0.3016, 0.6923],
	[0.3373, 0.6589],
	[0.3731, 0.6245],
	[0.4087, 0.5896],
	[0.4441, 0.5547],
	[0.4788, 0.5202],
	[0.5125, 0.4866],
	[0.5448, 0.4544],
	[0.5752, 0.4242],
	[0.6029, 0.3965],
	[0.627, 0.3725],
	[0.6482, 0.3514],
	[0.6658, 0.334],
	[0.6801, 0.3197],
	[0.6915, 0.3083],
	[0.7006, 0.2993],
	[0.7079, 0.292],
	[0.714, 0.2859],
	[0.719, 0.2809],
	[0.723, 0.277],
	[0.726, 0.274],
	[0.7283, 0.2717],
	[0.73, 0.27],
	[0.7311, 0.2689],
	[0.732, 0.268],
	[0.7327, 0.2673],
	[0.7334, 0.2666],
	[0.734, 0.266],
	[0.7344, 0.2656],
	[0.7346, 0.2654],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.737, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.7347, 0.2653],
	[0.1741, 0.005],
].map(([x, y]) => ({ x, y }));

const markers = [
	{ x: 0.1738, y: 0.0049, wl: 390 },
	{ x: 0.144, y: 0.0297, wl: 460 },
	{ x: 0.1241, y: 0.0578, wl: 470 },
	{ x: 0.0913, y: 0.1327, wl: 480 },
	{ x: 0.0454, y: 0.295, wl: 490 },
	{ x: 0.0082, y: 0.5384, wl: 500 },
	{ x: 0.0139, y: 0.7502, wl: 510 },
	{ x: 0.0743, y: 0.8338, wl: 520 },
	{ x: 0.2296, y: 0.7543, wl: 540 },
	{ x: 0.3731, y: 0.6245, wl: 560 },
	{ x: 0.5125, y: 0.4866, wl: 580 },
	{ x: 0.627, y: 0.3725, wl: 600 },
	{ x: 0.6915, y: 0.3083, wl: 620 },
	{ x: 0.7347, y: 0.2653, wl: 700 },
];

function planckianXYT(T: number) {
	const [x, y] = planckianCalc_xy(T);
	return { x, y, T };
}

const CCTMarkers = [
	planckianXYT(1500),
	planckianXYT(2000),
	planckianXYT(2500),
	planckianXYT(3000),
	planckianXYT(4000),
	planckianXYT(6000),
	planckianXYT(10000),
];

const CCT_MIN = 1000;
const CCT_MAX = 25000;
const CCT_STEP = 100;

const locus = Array.from({ length: (CCT_MAX - CCT_MIN) / CCT_STEP }, (_, i) => CCT_MIN + i * CCT_STEP).map(
	planckianXYT
);

const locusDuv = (Tmin: number, Tmax: number, Duv: number) =>
	Array.from({ length: (Tmax - Tmin) / CCT_STEP }, (_, i) => Tmin + i * CCT_STEP).map((T) => {
		const [x, y] = planckianCalc_xy(T, Duv);
		return { x, y, T };
	});

function toolTipTitle(datasetIndex: number, dataIndex: number, defaultLabel: any) {
	switch (datasetIndex) {
		case 0:
			return 'locus';
		case 1:
			return `${markers[dataIndex].wl} nm`;
		default:
			return `${defaultLabel}`;
	}
}

const datasetSpectralLocus: ScatterDataset = {
	label: 'Spectral locus',
	data: spectral,
	animation: false,
	tension: 0.3,
	showLine: true,
	borderColor: chartColors.ink,
	borderWidth: 1,
	pointRadius: 0,
	datalabels: { display: false },
};
const datasetSpectralMarkers: ScatterDataset = {
	data: markers as { x: number; y: number }[],
	animation: false,
	borderColor: chartColors.ink,
	pointStyle: 'line',
	borderWidth: 2,
	pointRadius: 5,
	pointRotation: (ctx) => pointRotationAuto(ctx),
	datalabels: {
		labels: {
			value: {
				align: 'top',
				formatter: (_value, context) => markers[context.dataIndex].wl,
			},
		},
	},
};
const datasetLocus: ScatterDataset = {
	label: 'Planckian locus',
	data: locus.map(({ x, y }) => ({ x, y })),
	animation: false,
	showLine: true,
	borderColor: chartColors.ink,
	borderWidth: 1,
	pointRadius: 0,
	datalabels: { display: false },
	tooltip: {
		callbacks: {
			beforeLabel: () => 'Planckian locus',
			label: (tooltipItem) =>
				`xy: ${tooltipItem.formattedValue} CCT: ${calcCCT(tooltipItem.parsed.x, tooltipItem.parsed.y).toFixed(0)} K`,
		},
	},
};

const makeTempLineDataset = (Tmin: number, Tmax: number, Duv: number): ScatterDataset => {
	return {
		label: 'Duv limit',
		data: locusDuv(Tmin, Tmax, Duv).map(({ x, y }) => ({ x, y })),
		animation: false,
		showLine: true,
		borderColor: chartColors.muted,
		borderWidth: 1,
		pointRadius: 0,
		datalabels: { display: false },
		tooltip: {
			callbacks: {
				beforeLabel: () => `Duv ${Duv}`,
				label: (tooltipItem) =>
					`xy: ${tooltipItem.formattedValue} CCT: ${calcCCT(tooltipItem.parsed.x, tooltipItem.parsed.y).toFixed(0)} K`,
			},
		},
	};
};
/** The tolerance drawn around each ANSI C78.376 centre, as in ENERGY STAR's lamp templates. */
const ANSI_STEPS = 7;
/** MacAdam's 1942 ellipses are a few thousandths across: drawn ten times larger, as he plotted them. */
const MACADAM_SCALE = 10;

const ellipseDataset = (e: Ellipse, n: number, label: string, color: string, width = 1): ScatterDataset => ({
	label,
	data: ellipsePoints(e, n),
	animation: false,
	showLine: true,
	borderColor: color,
	borderWidth: width,
	pointRadius: 0,
	pointHitRadius: 2,
	datalabels: { display: false },
	tooltip: { callbacks: { label: () => `centre x ${e.x.toFixed(3)}, y ${e.y.toFixed(3)}` } },
});
const datasetsMacadam1942 = macadam1942.map((e) =>
	ellipseDataset(e, MACADAM_SCALE, `${e.label} (×${MACADAM_SCALE})`, chartColors.muted)
);

const datasetTempLinesm2 = makeTempLineDataset(2600, CCT_MAX, -0.02);
const datasetTempLines2 = makeTempLineDataset(CCT_MIN, CCT_MAX, 0.02);

/**
 * The graticule is fixed like one printed on the tube, so both deflection settings split
 * the plot into the same divisions; only the value of a division changes (×2 zoom).
 */
const divisions = { x: 8, y: 9 };
const rangesXy: [ScaleRanges, ScaleRanges] = [
	// the whole diagram: 0.1 per division
	{ x: { min: 0.0, max: 0.8 }, y: { min: 0.0, max: 0.9 } },
	// the Planckian locus and its ±0.02 Duv lines: 0.05 per division
	{ x: { min: 0.2, max: 0.6 }, y: { min: 0.1, max: 0.55 } },
];
/** The same views of the CIE 1976 UCS diagram (u′, v′). */
const rangesUv: [ScaleRanges, ScaleRanges] = [
	// the whole diagram: 0.08 per division
	{ x: { min: 0.0, max: 0.64 }, y: { min: 0.0, max: 0.72 } },
	// the Planckian locus from 1700 K up, and its ±0.02 Duv lines: 0.02 per division
	{ x: { min: 0.17, max: 0.33 }, y: { min: 0.4, max: 0.58 } },
];

/** Which chromaticity diagram: CIE 1931 (x, y), or CIE 1976 UCS (u′, v′), more uniform in colour difference. */
type Space = 'xy' | 'uv';
const spaceNames: Record<Space, { title: string; coords: string; x: string; y: string }> = {
	xy: { title: 'CIE 1931', coords: 'xy', x: 'x', y: 'y' },
	uv: { title: 'CIE 1976 UCS', coords: 'u′v′', x: 'u′', y: 'v′' },
};

/** The CCT markers' angle across the locus in u′v′, where it bends differently than in xy. */
const uvMarkerRotation = CCTMarkers.map(({ T }) => {
	const [u0, v0] = xy2upvp(...(planckianCalc_xy(T * 0.98) as [number, number]));
	const [u1, v1] = xy2upvp(...(planckianCalc_xy(T * 1.02) as [number, number]));
	// screen y runs down; a division is 0.08 both ways, but 1/8 of the width against 1/9 of the height
	const along = (Math.atan2(-(v1 - v0) * 8, (u1 - u0) * 9) * 180) / Math.PI;
	return along + 90;
});

/** Lines whose tooltips work out the CCT from (x, y): in u′v′ they get the plain tooltip. */
const xyTooltipLines = new Set(['Planckian locus', 'Duv limit']);

/** A dataset with its points moved from (x, y) to (u′, v′). */
const toUv = (ds: ScatterDataset): ScatterDataset => ({
	...ds,
	tooltip: xyTooltipLines.has(ds.label) ? undefined : ds.tooltip,
	data: (ds.data as { x: number; y: number }[]).map(({ x, y }) => {
		const [u, v] = xy2upvp(x, y);
		return { x: u, y: v };
	}),
});
/** Room for the y title and a 0.00 tick label, in CSS px. */
const Y_AXIS_WIDTH = 66;
/** Half the widest x tick label, which hangs past the plot area's right edge, in CSS px. */
const X_LABEL_OVERHANG = 16;
const stepOf = (r: { min: number; max: number }, n: number) => (r.max - r.min) / n;

/**
 * Always the same datasets in the same order: the zoomed view hides the spectral locus
 * rather than dropping it. Dropping it would shift every later dataset's index, and a
 * hovered point would then be looked up in the wrong dataset (its tooltip crashed).
 */
const baseDatasets = (hideSpectral: boolean): ScatterDataset[] => [
	{ ...datasetSpectralLocus, hidden: hideSpectral },
	{ ...datasetSpectralMarkers, hidden: hideSpectral },
	datasetLocus,
	datasetTempLinesm2,
	datasetTempLines2,
];

/**
 * The SDCM overlay, always the same number of datasets so the indices never shift (see
 * baseDatasets): the six ANSI ellipses at 7 steps, the one nearest the light also at 3 steps,
 * and MacAdam's 1942 ellipses ×10, which only make sense on the whole diagram.
 */
function sdcmDatasets(show: boolean, wholeDiagram: boolean, nearest: Ellipse | undefined): ScatterDataset[] {
	return [
		...ansiEllipses.map((e) => ({
			...ellipseDataset(
				e,
				ANSI_STEPS,
				`ANSI ${e.label} · ${ANSI_STEPS}-step`,
				e === nearest ? chartColors.ink : chartColors.muted,
				e === nearest ? 1.5 : 1
			),
			hidden: !show,
		})),
		{
			...ellipseDataset(
				nearest ?? ansiEllipses[0],
				3,
				`ANSI ${(nearest ?? ansiEllipses[0]).label} · 3-step`,
				chartColors.ink
			),
			hidden: !show || !nearest,
		},
		...datasetsMacadam1942.map((ds) => ({ ...ds, hidden: !show || !wholeDiagram })),
	];
}

export default function CIE1931({
	Ex,
	Ey,
	CCT,
	Duv,
	secondaryPoints,
	exportNotes,
}: {
	Ex: number;
	Ey: number;
	CCT: number;
	Duv: number;
	secondaryPoints?: { label: string; Ex: number; Ey: number; CCT: number; Duv: number }[];
	/** text lines printed under the diagram when it is exported */
	exportNotes?: readonly string[];
}) {
	const [space, setSpace] = useState<Space>('xy');
	const names = spaceNames[space];
	const ranges = space === 'uv' ? rangesUv : rangesXy;
	const [zoom, setZoom] = useState(false);
	const [sdcm, setSdcm] = useState(false);
	const valid = Number.isFinite(Ex) && Number.isFinite(Ey) && Ex > 0 && Ey > 0;
	const near = valid ? nearestAnsiEllipse(Ex, Ey) : undefined;
	const sdcmText = near
		? `${near.steps.toFixed(1)} MacAdam steps from the ANSI C78.376 ${near.ellipse.label} centre`
		: undefined;
	// While the scales slew, the whole diagram is drawn: the locus slides in and out of view.
	const [slewTo, setSlewTo] = useState<boolean | null>(null);
	const chartRef = useRef<Chart<'scatter'>>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a slew starts when slewTo is set; the diagram can't change mid-slew (u′v′ is disabled then)
	useEffect(() => {
		const chart = chartRef.current;
		if (slewTo === null || !chart) return;
		slewScales(chart as unknown as Chart, ranges[+slewTo], () => {
			setZoom(slewTo);
			setSlewTo(null);
		});
	}, [slewTo]);
	// The graticule and readouts aren't drawn by the beam: hide them while it slews, so only the trace moves.
	const slewing = slewTo !== null;
	const datasets: ScatterDataset[] = [
		...baseDatasets(zoom && !slewing),
		...sdcmDatasets(sdcm, !zoom || slewing, near?.ellipse),
		{
			data: CCTMarkers.map(({ x, y }) => ({ x, y })),
			animation: false,
			borderColor: chartColors.ink,
			pointStyle: 'line',
			borderWidth: 2,
			pointRadius: 5,
			pointRotation: space === 'uv' ? uvMarkerRotation : [115, 100, 80, 65, 60, 50, 45],
			datalabels: {
				labels: {
					value: {
						align: 'top',
						rotation: 45,
						offset: (context) => context.dataIndex * 2,
						formatter: (_value, context) => `${CCTMarkers[context.dataIndex].T} K`,
					},
				},
			},
			tooltip: {
				callbacks: {
					label: (tooltipItem) =>
						`${names.coords}: ${tooltipItem.formattedValue} CCT: ${CCTMarkers[tooltipItem.dataIndex].T} K`,
				},
			},
		},
		{
			label: 'current',
			data: [{ x: Ex, y: Ey }],
			borderColor: chartColors.live,
			backgroundColor: chartColors.live,
			pointRadius: 3,
			datalabels: { display: false },
			tooltip: {
				callbacks: {
					beforeLabel: () => 'current',
					label: (tooltipItem) =>
						`${names.coords}: ${tooltipItem.formattedValue} CCT: ${fmt(CCT)} K Duv: ${fmt(Duv, 3)}`,
				},
			},
		},
		...(secondaryPoints || []).map((point) => ({
			label: point.label,
			data: [{ x: point.Ex, y: point.Ey }],
			borderColor: chartColors.blueDim,
			backgroundColor: chartColors.blueDim,
			pointRadius: 3,
			datalabels: { display: false },
			tooltip: {
				callbacks: {
					beforeLabel: () => point.label,
					label: (tooltipItem) =>
						`${names.coords}: ${tooltipItem.formattedValue} CCT: ${point.CCT.toFixed(0)} K Duv: ${point.Duv.toFixed(3)}`,
				},
			},
		})),
	];
	const shown = space === 'uv' ? datasets.map(toUv) : datasets;

	return (
		<ChartBox
			exportName={`${names.title} ${names.coords}`}
			exportNotes={sdcm && sdcmText ? [...(exportNotes ?? []), sdcmText] : exportNotes}
			help={space === 'uv' ? graphHelp.cie1976 : graphHelp.cie1931}
		>
			<Scatter
				ref={chartRef}
				plugins={[phosphor, graticule]}
				width={1}
				height={1}
				data={{ datasets: shown }}
				options={{
					aspectRatio: 1,
					layout: { padding: { right: X_LABEL_OVERHANG } },
					plugins: {
						title: makeChartTitle(names.title),
						// @ts-expect-error a local plugin's options aren't in Chart.js's types
						graticule: { divisions },
						legend: {
							display: false,
						},
						datalabels: {
							display: !slewing,
						},
						tooltip: {
							enabled: true,
							callbacks: {
								title: (tooltipItems) =>
									toolTipTitle(
										tooltipItems[0].datasetIndex,
										tooltipItems[0].dataIndex,
										tooltipItems[0].label
									),
								beforeLabel: (tooltipItem) => tooltipItem.dataset.label,
								label: (tooltipItem) => `${names.coords}: ${tooltipItem.formattedValue}`,
							},
						},
					},
					scales: {
						x: {
							...ranges[+zoom].x,
							// Chart.js leaves room for half the last label, which differs between "0.80" and
							// "0.60"; a fixed margin (layout.padding) keeps the right edge in place instead.
							afterFit: (scale) => {
								scale.paddingLeft = 0;
								scale.paddingRight = 0;
							},
							display: true,
							// the graticule plugin draws the grid; it stays put while the scales slew
							grid: { display: false },
							title: {
								display: true,
								text: names.x,
								color: chartColors.ink,
							},
							ticks: {
								display: true,
								stepSize: stepOf(ranges[+zoom].x, divisions.x),
								// Crowded labels mid-slew would otherwise rotate, grow the axis and move the plot area.
								maxRotation: 0,
								// two decimals at both settings, so the labels and the plot area keep their size
								callback: (v) => Number(v).toFixed(2),
								// the readout is only valid once the trace has settled
								...(slewing && { color: 'transparent' }),
							},
						},
						y: {
							...ranges[+zoom].y,
							// Digits in the chart font are proportional, so "0.90" and "0.55" differ in width.
							// A fixed axis width keeps the plot area, and so the graticule, exactly in place.
							afterFit: (scale) => {
								scale.width = Y_AXIS_WIDTH;
							},
							display: true,
							// the graticule plugin draws the grid; it stays put while the scales slew
							grid: { display: false },
							title: {
								display: true,
								text: names.y,
								color: chartColors.ink,
							},
							ticks: {
								display: true,
								stepSize: stepOf(ranges[+zoom].y, divisions.y),
								callback: (v) => Number(v).toFixed(2),
								...(slewing && { color: 'transparent' }),
							},
						},
					},
					onClick() {
						if (slewTo !== null) return;
						setSlewTo(!zoom);
						// the same cue as pressing the MAG ×2 toggle
						playSfx('cut');
					},
				}}
			/>
			{sdcm && (
				<p className="olm-chart-readout">
					{sdcmText ?? 'No reading'}
					<br />
					{`ANSI ellipses: ${ANSI_STEPS} and 3 steps${zoom ? '' : ` · MacAdam 1942 ×${MACADAM_SCALE}`}`}
				</p>
			)}
			<div className="olm-chart-panel">
				<Toggle
					size="small"
					led
					pressed={sdcm}
					onPressedChange={setSdcm}
					title="Show MacAdam ellipses: the ANSI C78.376 white-light tolerances in steps (SDCM), and MacAdam's 1942 ellipses on the whole diagram"
				>
					SDCM
				</Toggle>
				<Toggle
					size="small"
					led
					pressed={space === 'uv'}
					disabled={slewing}
					onPressedChange={(p) => setSpace(p ? 'uv' : 'xy')}
					title="Show the CIE 1976 UCS (u′v′) diagram, where equal distances are closer to equal colour differences"
				>
					u′v′
				</Toggle>
				<Toggle
					size="small"
					led
					// Shows where the trace is heading, so it lights as soon as it is pressed.
					pressed={slewTo ?? zoom}
					onPressedChange={(p) => {
						if (slewTo === null && p !== zoom) setSlewTo(p);
					}}
					title="Magnify the plot ×2 around the Planckian locus (or click the plot)"
				>
					MAG ×2
				</Toggle>
			</div>
		</ChartBox>
	);
}
