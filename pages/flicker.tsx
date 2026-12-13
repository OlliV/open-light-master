import Carousel from 'components/Carousel';
import { Line } from 'components/Chart';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import {
	Button,
	ChartBox,
	IconButton,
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
import downloadBlob from 'lib/download_blob';
import {
	calcFft,
	type FlickerResult,
	type FlickerRisk,
	type FlickerWarning,
	flickerRisk,
	ieee1789,
	measureFlickerAuto,
	nyquist,
	type SamplingMode,
	samplingModes,
} from 'lib/flicker';
import { useGlobalState } from 'lib/global';
import { Download, RefreshCw } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

type Mode = 'auto' | SamplingMode;

const modeLabels: Record<number, string> = {
	[samplingModes.low]: 'Low',
	[samplingModes.medium]: 'Medium',
	[samplingModes.high]: 'High',
};

function SamplingControl({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
	return (
		<Segmented<Mode>
			label="Sampling"
			value={value}
			onValueChange={onChange}
			options={[
				{ value: 'auto', label: 'Auto' },
				{ value: 'low', label: 'Low' },
				{ value: 'medium', label: 'Medium' },
				{ value: 'high', label: 'High' },
			]}
		/>
	);
}

function Control({ mode, onError }: { mode: Mode; onError: (message: string | null) => void }) {
	const [lm3] = useGlobalState('lm3');
	const [, setResult] = useGlobalState('res_lm_freq');
	const [working, setWorking] = useState(false);

	const measure = async () => {
		setWorking(true);
		onError(null);
		try {
			const capture = (n: number): Promise<FlickerResult> => lm3.readFreq(0, n);
			setResult(await (mode === 'auto' ? measureFlickerAuto(capture) : capture(samplingModes[mode])));
		} catch (e) {
			onError(e instanceof Error ? e.message : String(e));
		} finally {
			setWorking(false);
		}
	};

	return (
		<Button
			variant="primary"
			icon={<RefreshCw />}
			aria-label="Measure flicker"
			disabled={!lm3 || working}
			onClick={measure}
		>
			Measure
		</Button>
	);
}

/**
 * Save the latest measurement's raw captures (ADC counts before the dark offset and lux scaling)
 * as JSON, with the results computed from them: data for checking offsets and noise.
 */
function DownloadRaw() {
	const [result] = useGlobalState('res_lm_freq');
	const { raw, wave, ...summary } = result;

	return (
		<IconButton
			label="Download raw capture data"
			disabled={raw.length === 0}
			onClick={() => {
				const exported = new Date().toISOString();
				const json = JSON.stringify({ exported, result: summary, captures: raw });
				const stamp = exported.replace(/[:.]/g, '-');
				downloadBlob(new Blob([json], { type: 'application/json' }), `flicker-raw-${stamp}.json`);
			}}
		>
			<Download />
		</IconButton>
	);
}

/** What each warning means for the reading, and what to do about it. */
const warningTexts: Record<FlickerWarning, (r: FlickerResult) => string> = {
	'few-cycles': (r) =>
		`Only ${r.cycles.toFixed(1)} cycles captured: fc and the flicker index are rough.${advice(r, 'low')}`,
	'too-slow': (r) =>
		`The flicker is slower than ${Math.round(r.fcBelow)} Hz: this capture is too short to time it.${advice(r, 'low')}`,
	'near-nyquist': (r) =>
		`fc is near this mode's ${(nyquist(r.freqDiv) / 1e3).toFixed(1)} kHz limit: the light may flicker faster.${advice(r, 'high')}`,
	'modes-disagree': () => 'Low and Medium disagree on fc: the light flickers above 3.4 kHz. Showing Medium.',
};

/**
 * Which mode to try instead: only after a manual reading in another mode. Auto has already
 * picked the best mode it could, and the mode named is the one that was used.
 */
function advice(r: FlickerResult, better: SamplingMode) {
	return r.auto || r.n === samplingModes[better] ? '' : ` Use Auto or ${modeLabels[samplingModes[better]]}.`;
}

/** Whether a reading shows flicker, shows none, or is too dark to tell (or there is none yet). */
type Verdict = 'idle' | 'flicker' | 'no-flicker' | 'too-dark';

function verdictOf(r: FlickerResult): Verdict {
	if (r.wave.length === 0) return 'idle';
	if (r.detected) return 'flicker';
	// the detection limit is meaningless when hardly any light reaches the sensor
	return r.modLimit < 99.5 ? 'no-flicker' : 'too-dark';
}

/** How the reading was taken: the mode (and that Auto chose it), its range, and what it found. */
function captureSummary(r: FlickerResult) {
	const mode = modeLabels[r.n] ?? `n=${r.n}`;
	const range = nyquist(r.freqDiv) / 1e3;
	const found = {
		idle: '',
		'too-dark': 'too dark to judge flicker',
		'no-flicker': `no flicker above ${r.modLimit.toFixed(r.modLimit < 1 ? 2 : 1)} %`,
		flicker:
			r.fcMethod === 'none'
				? `slower than ${Math.round(r.fcBelow)} Hz`
				: `${r.cycles.toFixed(1)} cycles${r.fcMethod === 'crossings' ? ', timed' : ''}`,
	}[verdictOf(r)];
	return `${r.auto ? 'Auto → ' : ''}${mode} · up to ${range.toFixed(range < 10 ? 1 : 0)} kHz · ${found}`;
}

/**
 * A short manual capture can fall between the switches of slow flicker: say so when one finds
 * none. Auto always looks with Low as well.
 */
function shortCaptureHint(r: FlickerResult) {
	return verdictOf(r) === 'no-flicker' && !r.auto && r.n !== samplingModes.low
		? 'Slow flicker can fall between the switches in a capture this short. Use Auto or Low to be sure.'
		: null;
}

/**
 * A chart on the scope with a caption above it, English and Japanese as on the CRI phase plot,
 * and an optional status at the right of the caption row.
 */
function ScopeChart({
	caption,
	jp,
	status,
	note,
	children,
}: {
	caption: string;
	jp: string;
	status?: ReactNode;
	/** lines under the caption row: how the reading was taken, and any caveats */
	note?: ReactNode;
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
			{note && <div className="olm-chart-note">{note}</div>}
			<ChartBox>{children}</ChartBox>
		</div>
	);
}

const FFT = ({ wave, freqDiv }: { wave: readonly number[]; freqDiv: number }) => {
	const data: Float32Array = useMemo(() => calcFft(wave), [wave]);
	const unitMul = freqDiv > 26 ? 1 : 1 / 1000;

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
const FlickerRiskChart = ({
	verdict,
	fc,
	fcBelow,
	mod,
	note,
	unsure,
}: {
	verdict: Verdict;
	fc: number;
	/** flicker too slow to time is below this frequency [Hz] */
	fcBelow: number;
	mod: number;
	note?: ReactNode;
	unsure: boolean;
}) => {
	const measured = verdict === 'flicker' && Number.isFinite(fc) && Number.isFinite(mod) && fc > 0;
	// High sampling resolves flicker well above 10 kHz: widen the axis to the next decade.
	const freqMax = measured && fc > 1e4 ? 10 ** Math.ceil(Math.log10(fc)) : 1e4;
	const clampMod = (v: number) => Math.min(Math.max(v, riskModMin), riskModMax);
	// The limits are straight lines on this plane with a step at 90 Hz: their corners are enough.
	const corners = [riskFreqMin, 90, 90, 1250, 3000, freqMax];
	const boundary = (limit: (f: number) => number) =>
		corners.map((f, i) => ({ x: f, y: clampMod(limit(i === 1 ? 89.999 : f)) }));
	const noel = boundary(ieee1789.noel);
	const lowRisk = boundary(ieee1789.lowRisk);
	// Slower flicker only has stricter limits: if it is high risk at the bound, it is high risk.
	const riskBelow = verdict === 'flicker' && Number.isFinite(fcBelow) ? flickerRisk(fcBelow, mod) : undefined;
	const risk = measured ? flickerRisk(fc, mod) : riskBelow === 'high' ? riskBelow : undefined;

	return (
		<ScopeChart
			caption="Risk · IEEE 1789"
			jp="明滅危険度"
			status={
				verdict !== 'idle' && (
					<span className="olm-chart-plates">
						{verdict === 'no-flicker' && (
							<StatusPlate tone="ok" jp="明滅なし">
								No flicker
							</StatusPlate>
						)}
						{verdict === 'too-dark' && (
							<StatusPlate tone="neutral" jp="暗すぎ">
								Too dark
							</StatusPlate>
						)}
						{verdict === 'flicker' && unsure && (
							<StatusPlate tone="warn" jp="要確認">
								Check
							</StatusPlate>
						)}
						{risk && (
							<StatusPlate tone={riskZones[risk].tone} jp={riskZones[risk].jp}>
								{riskZones[risk].label}
							</StatusPlate>
						)}
					</span>
				)
			}
			note={note}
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

function Readouts({ r }: { r: FlickerResult }) {
	const verdict = verdictOf(r);
	const flicker = verdict === 'flicker';
	// Without detected flicker the computed modulation is the noise's: give the limit instead.
	const mod = flicker
		? reading(r.fluDepth, 1)
		: verdict === 'no-flicker'
			? `<${reading(r.modLimit, r.modLimit < 1 ? 2 : 1)}`
			: '—';
	const fc = !flicker ? '—' : Number.isFinite(r.fc) ? reading(r.fc, r.fc < 100 ? 1 : 0) : `<${reading(r.fcBelow)}`;
	return (
		<>
			<TextField label="CCT" readOnly value={reading(verdict === 'idle' ? Number.NaN : r.CCT)} end="K" />
			<TextField label="Illuminance" readOnly value={reading(verdict === 'idle' ? Number.NaN : r.Lux)} end="lx" />
			{/* a ratio from 0 to 1: rounding it to an integer would only ever show 0 or 1 */}
			<TextField label="Flicker index" readOnly value={flicker ? reading(r.flickerIndex, 3) : '—'} />
			<TextField label="Mod. depth" readOnly value={mod} end="%" />
			<TextField label="fc" readOnly value={fc} end="Hz" />
		</>
	);
}

export default function Flicker() {
	const [data] = useGlobalState('res_lm_freq');
	const [mode, setMode] = useState<Mode>('auto');
	const [error, setError] = useState<string | null>(null);
	const verdict = verdictOf(data);
	const hint = shortCaptureHint(data);
	const note = error ? (
		<p data-tone="alert">{error}</p>
	) : (
		verdict !== 'idle' && (
			<>
				<p>{captureSummary(data)}</p>
				{hint && <p>{hint}</p>}
				{data.warnings.map((w) => (
					<p key={w} data-tone="warn">
						{warningTexts[w](data)}
					</p>
				))}
			</>
		)
	);

	return (
		// Fills the viewport with the same panel layout as WB: readouts, square scope (the FFT),
		// and the sampling controls where the other pages have Save/Recall.
		<Page data-fit="">
			<MyHead />
			<Title jp="明滅">OLM - Flicker</Title>
			<Surface pad={false} className="olm-instrument" data-panel="flicker">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<Readouts r={data} />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<FlickerRiskChart
									verdict={verdict}
									fc={data.fc}
									fcBelow={data.fcBelow}
									mod={data.fluDepth}
									note={note}
									unsure={data.warnings.length > 0}
								/>
								<Wave wave={data.wave} freqDiv={data.freqDiv} />
								<FFT wave={data.wave} freqDiv={data.freqDiv} />
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<Stack direction="row" gap={8} align="flex-end" role="group" aria-label="Flicker measurement">
							<SamplingControl value={mode} onChange={setMode} />
							<Control mode={mode} onError={setError} />
							<DownloadRaw />
						</Stack>
					</div>
				</div>
			</Surface>
		</Page>
	);
}
