import Carousel from 'components/Carousel';
import { Line } from 'components/Chart';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import {
	Button,
	ChartBox,
	Jp,
	Page,
	Segmented,
	Stack,
	StatusPlate,
	type StatusTone,
	Surface,
	TextField,
} from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { calcFft, type FlickerRisk, flickerRisk, ieee1789 } from 'lib/flicker';
import { useGlobalState } from 'lib/global';
import { RefreshCw } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';

/** Sampling resolution: number of samples to read for each setting. */
const sampling = { low: 146, medium: 25, high: 11 } as const;
type Sampling = keyof typeof sampling;

function SamplingControl({ onChange }: { onChange: (n: number) => void }) {
	const [value, setValue] = useState<Sampling>('low');

	return (
		<Segmented<Sampling>
			label="Sampling"
			value={value}
			onValueChange={(v) => {
				setValue(v);
				onChange(sampling[v]);
			}}
			options={[
				{ value: 'low', label: 'Low' },
				{ value: 'medium', label: 'Medium' },
				{ value: 'high', label: 'High' },
			]}
		/>
	);
}

function Control({ n }: { n: number }) {
	const [lm3] = useGlobalState('lm3');
	const [meas] = useGlobalState('res_lm_freq');
	const [working, setWorking] = useState(false);

	useEffect(() => {
		setWorking(!lm3);
	}, [meas, lm3]);

	return (
		<Button
			variant="primary"
			icon={<RefreshCw />}
			aria-label="Measure flicker"
			disabled={working}
			onClick={() => {
				setWorking(true);
				lm3.readFreq(0, n);
			}}
		>
			Measure
		</Button>
	);
}

type TypedArray =
	| Int8Array
	| Uint8Array
	| Uint8ClampedArray
	| Int16Array
	| Uint16Array
	| Int32Array
	| Uint32Array
	| Float32Array
	| Float64Array;
//| BigInt64Array
//| BigUint64Array;

function typedArrayMax(arr: TypedArray): number {
	let max: number = arr.length > 0 ? arr[0] : -Infinity;

	for (const v of arr) {
		if (v > max) {
			max = v;
		}
	}

	return max;
}

/**
 * A chart on the scope with a caption above it, English and Japanese as on the CRI phase plot,
 * and an optional status at the right of the caption row.
 */
function ScopeChart({
	caption,
	jp,
	status,
	children,
}: {
	caption: string;
	jp: string;
	status?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="olm-chart-frame">
			<div className="olm-chart-head">
				<span className="olm-chart-cap">
					{caption}
					<Jp className="olm-chart-cap-jp">{jp}</Jp>
				</span>
				{status}
			</div>
			<ChartBox>{children}</ChartBox>
		</div>
	);
}

const FFT = ({ wave, freqDiv, setFc }: { wave: readonly number[]; freqDiv: number; setFc: (fc: number) => void }) => {
	const data: Float32Array = useMemo(() => calcFft(wave), [wave]);
	const unitMul = freqDiv > 26 ? 1 : 1 / 1000;
	useEffect(() => setFc((1e3 * data.indexOf(typedArrayMax(data.subarray(1)))) / freqDiv), [freqDiv, setFc, data]);

	return (
		<ScopeChart caption="Spectrum" jp="周波数分析">
			<Line
				data={{
					labels: Array.from({ length: data?.length || 0 }, (_, i) => i),
					datasets: [
						{
							label: 'Dataset',
							data: data,
							fill: false,
							borderColor: chartColors.live,
							borderWidth: 1,
							pointRadius: 0,
						},
					],
				}}
				options={{
					maintainAspectRatio: false,
					plugins: {
						legend: {
							display: false,
						},
						datalabels: {
							display: false,
						},
					},
					scales: {
						x: {
							display: true,
							grid: {
								display: true,
							},
							title: {
								display: true,
								text: unitMul === 1 ? 'Frequency [Hz]' : 'Frequency [kHz]',
								color: chartColors.muted,
							},
							ticks: {
								display: true,
								color: chartColors.muted,
								callback: (tickValue, index, ticks) =>
									unitMul === 1
										? Math.round((1e3 * Number(tickValue)) / freqDiv)
										: (((1e3 * Number(tickValue)) / freqDiv) * unitMul).toFixed(2),
							},
						},
						y: {
							display: true,
							grid: {
								display: true,
							},
							title: {
								display: true,
								text: 'Mag [Lux]',
								color: chartColors.muted,
							},
							ticks: {
								display: true,
								color: chartColors.muted,
							},
						},
					},
				}}
			/>
		</ScopeChart>
	);
};

/**
 * The captured waveform: magnitude against time. The FFT bins are spaced 1e3 / freqDiv Hz over
 * the 1024 samples, so the capture spans freqDiv ms and each sample is freqDiv / 1024 ms apart.
 */
const Wave = ({ wave, freqDiv }: { wave: readonly number[]; freqDiv: number }) => {
	const data = useMemo(() => {
		const dt = freqDiv / wave.length;
		return wave.map((y, i) => ({ x: i * dt, y }));
	}, [wave, freqDiv]);

	return (
		<ScopeChart caption="Waveform" jp="波形">
			<Line
				data={{
					datasets: [
						{
							label: 'Wave',
							data,
							fill: false,
							borderColor: chartColors.live,
							borderWidth: 1,
							pointRadius: 0,
						},
					],
				}}
				options={{
					maintainAspectRatio: false,
					plugins: {
						legend: {
							display: false,
						},
						datalabels: {
							display: false,
						},
					},
					scales: {
						x: {
							type: 'linear',
							display: true,
							min: 0,
							max: data.length ? freqDiv : undefined,
							grid: {
								display: true,
							},
							title: {
								display: true,
								text: 'Time [ms]',
								color: chartColors.muted,
							},
							ticks: {
								display: true,
								color: chartColors.muted,
							},
						},
						y: {
							display: true,
							beginAtZero: true,
							grid: {
								display: true,
							},
							title: {
								display: true,
								text: 'Mag [Lux]',
								color: chartColors.muted,
							},
							ticks: {
								display: true,
								color: chartColors.muted,
							},
						},
					},
				}}
			/>
		</ScopeChart>
	);
};

/** IEEE 1789 risk zones: the plate tone, its label, and the zone's line and fill on the chart. */
const riskZones: Record<FlickerRisk, { tone: StatusTone; label: string; jp: string; line: string; fill: string }> = {
	none: { tone: 'ok', label: 'No risk', jp: '影響なし', line: chartColors.muted, fill: 'rgba(159, 159, 169, 0.12)' },
	low: { tone: 'warn', label: 'Low risk', jp: '低リスク', line: chartColors.live, fill: 'rgba(213, 180, 101, 0.14)' },
	high: {
		tone: 'alert',
		label: 'High risk',
		jp: '高リスク',
		line: chartColors.alert,
		fill: 'rgba(224, 54, 28, 0.14)',
	},
};

const riskModMin = 0.01; // %
const riskModMax = 100; // %
const riskFreqMin = 1; // Hz

/**
 * IEEE 1789 risk chart: the measured modulation depth against the flicker frequency, on the
 * standard's log-log plane with its no-observable-effect and low-risk boundaries.
 */
const FlickerRiskChart = ({ fc, mod }: { fc: number; mod: number }) => {
	const measured = Number.isFinite(fc) && Number.isFinite(mod) && fc > 0;
	// High sampling resolves flicker well above 10 kHz: widen the axis to the next decade.
	const freqMax = measured && fc > 1e4 ? 10 ** Math.ceil(Math.log10(fc)) : 1e4;
	const clampMod = (v: number) => Math.min(Math.max(v, riskModMin), riskModMax);
	// The limits are straight lines on this plane with a step at 90 Hz: their corners are enough.
	const corners = [riskFreqMin, 90, 90, 1250, 3000, freqMax];
	const boundary = (limit: (f: number) => number) =>
		corners.map((f, i) => ({ x: f, y: clampMod(limit(i === 1 ? 89.999 : f)) }));
	const noel = boundary(ieee1789.noel);
	const lowRisk = boundary(ieee1789.lowRisk);
	const risk = measured ? flickerRisk(fc, mod) : undefined;

	return (
		<ScopeChart
			caption="Risk · IEEE 1789"
			jp="明滅危険度"
			status={
				risk && (
					<StatusPlate tone={riskZones[risk].tone} jp={riskZones[risk].jp}>
						{riskZones[risk].label}
					</StatusPlate>
				)
			}
		>
			<Line
				data={{
					datasets: [
						{
							label: riskZones.none.label,
							data: noel,
							borderColor: riskZones.none.line,
							backgroundColor: riskZones.none.fill,
							borderWidth: 1.5,
							pointRadius: 0,
							fill: 'start',
						},
						{
							label: riskZones.low.label,
							data: lowRisk,
							borderColor: riskZones.low.line,
							backgroundColor: riskZones.low.fill,
							borderWidth: 1.5,
							pointRadius: 0,
							fill: '-1',
						},
						{
							// the high-risk zone: above the low-risk line, which the dataset before draws
							label: riskZones.high.label,
							data: lowRisk,
							borderColor: riskZones.high.line,
							backgroundColor: riskZones.high.fill,
							borderWidth: 0,
							pointRadius: 0,
							fill: 'end',
						},
						{
							label: 'Measured',
							data: measured ? [{ x: Math.min(fc, freqMax), y: clampMod(mod) }] : [],
							borderColor: chartColors.card,
							backgroundColor: chartColors.ink,
							borderWidth: 2,
							pointRadius: 6,
							pointHoverRadius: 7,
							showLine: false,
						},
					],
				}}
				options={{
					maintainAspectRatio: false,
					animation: false,
					plugins: {
						legend: {
							display: true,
							position: 'top',
							align: 'start',
							labels: {
								boxWidth: 12,
								boxHeight: 3,
								color: chartColors.muted,
								// the zone swatches, not the measurement
								filter: (item) => item.datasetIndex < 3,
								// the high-risk zone's own line is hidden: show its colour in the key
								generateLabels: (chart) =>
									chart.data.datasets.map((ds, i) => ({
										text: ds.label,
										datasetIndex: i,
										fillStyle: [riskZones.none, riskZones.low, riskZones.high][i]?.line,
										strokeStyle: 'transparent',
										lineWidth: 0,
										fontColor: chartColors.muted,
									})),
							},
							onClick: () => {},
						},
						datalabels: {
							display: false,
						},
						tooltip: {
							filter: (item) => item.datasetIndex === 3,
							callbacks: {
								label: () => [`f ${Math.round(fc)} Hz`, `Mod. ${mod.toFixed(1)} %`],
							},
						},
					},
					scales: {
						x: {
							type: 'logarithmic',
							min: riskFreqMin,
							max: freqMax,
							title: {
								display: true,
								text: 'Frequency [Hz]',
								color: chartColors.muted,
							},
							ticks: {
								color: chartColors.muted,
								// decades only
								callback: (v) => (Number.isInteger(Math.log10(Number(v))) ? Number(v) : null),
							},
						},
						y: {
							type: 'logarithmic',
							min: riskModMin,
							max: riskModMax,
							title: {
								display: true,
								text: 'Modulation [%]',
								color: chartColors.muted,
							},
							ticks: {
								color: chartColors.muted,
								callback: (v) => (Number.isInteger(Math.log10(Number(v))) ? `${Number(v)}%` : null),
							},
						},
					},
				}}
			/>
		</ScopeChart>
	);
};

/** A reading, or a dash before the first measurement. */
function reading(v: number, digits = 0) {
	return Number.isFinite(v) ? v.toFixed(digits) : '—';
}

function Readouts({ CCT, Lux, flickerIndex, fluDepth, fc }) {
	return (
		<>
			<TextField label="CCT" readOnly value={reading(CCT)} end="K" />
			<TextField label="Illuminance" readOnly value={reading(Lux)} end="lx" />
			{/* a ratio from 0 to 1: rounding it to an integer would only ever show 0 or 1 */}
			<TextField label="Flicker index" readOnly value={reading(flickerIndex, 3)} />
			<TextField label="Mod. depth" readOnly value={reading(fluDepth, 1)} end="%" />
			<TextField label="fc" readOnly value={reading(fc)} end="Hz" />
		</>
	);
}

export default function Flicker() {
	const [data] = useGlobalState('res_lm_freq');
	const [n, setN] = useState(146);
	const [fc, setFc] = useState(0);

	return (
		// Fills the viewport with the same panel layout as WB: readouts, square scope (the FFT),
		// and the sampling controls where the other pages have Save/Recall.
		<Page data-fit="">
			<MyHead />
			<Title jp="明滅">OLM - Flicker</Title>
			<Surface pad={false} className="olm-instrument" data-panel="flicker">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<Readouts
							CCT={data.CCT}
							Lux={data.Lux}
							flickerIndex={data.flickerIndex}
							fluDepth={data.fluDepth}
							// no dominant frequency before there is a wave to analyse
							fc={data.wave.length ? fc : Number.NaN}
						/>
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<FlickerRiskChart fc={data.wave.length ? fc : Number.NaN} mod={data.fluDepth} />
								<Wave wave={data.wave} freqDiv={data.freqDiv} />
								<FFT wave={data.wave} freqDiv={data.freqDiv} setFc={setFc} />
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<Stack direction="row" gap={8} align="flex-end" role="group" aria-label="Flicker measurement">
							<SamplingControl onChange={setN} />
							<Control n={n} />
						</Stack>
					</div>
				</div>
			</Surface>
		</Page>
	);
}
