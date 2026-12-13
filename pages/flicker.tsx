import Carousel from 'components/Carousel';
import { Line } from 'components/Chart';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { type CursorSlot, cursorAnnotations, useTraceCursors } from 'components/TraceCursors';
import {
	Button,
	ChartBox,
	IconButton,
	Jp,
	Page,
	PanelButton,
	Segmented,
	Stack,
	StatusPlate,
	type StatusTone,
	Surface,
	TextField,
	Toggle,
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
	exportNotes,
	children,
}: {
	caption: string;
	jp: string;
	status?: ReactNode;
	/** lines under the caption row: how the reading was taken, and any caveats */
	note?: ReactNode;
	/** text lines printed under the graph when it is exported */
	exportNotes?: readonly string[];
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
			<ChartBox exportName={`Flicker ${caption}`} exportNotes={exportNotes}>
				{children}
			</ChartBox>
		</div>
	);
}

/** Cursor and marker colours: the first the foreground, the second the second-series blue. */
const cursorColors = [chartColors.ink, chartColors.blue] as const;

/** Illuminance to show: whole lux from 100 lx up, one decimal from 1 lx, two figures below. */
const luxText = (v: number) =>
	Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 || v === 0 ? v.toFixed(1) : v.toPrecision(2);

/** A frequency in Hz below 1 kHz, in kHz above. */
const freqText = (f: number) => (Math.abs(f) < 1000 ? `${f.toFixed(1)} Hz` : `${(f / 1e3).toFixed(2)} kHz`);

/** A cursor's or marker's name in its own colour. */
function CursorTag({ slot, children }: { slot: CursorSlot; children: string }) {
	return (
		<span className="olm-cursor-tag" data-slot={slot}>
			{children}
		</span>
	);
}

/**
 * The bins of the spectrum's peaks, tallest first (bin 0, the removed DC, excluded). As a spectrum
 * analyser's peak search, a peak must clear a threshold, 3× (9.5 dB) the spectrum's median, its
 * noise floor, and an excursion: it must stand 3 dB above the dips on either side before the trace
 * climbs higher again. So the searches step to low peaks but not along noise. When none
 * qualifies, the tallest point is the one peak.
 */
function spectrumPeaks(mag: Float32Array) {
	const threshold = 3 * Array.from(mag.subarray(1)).sort((a, b) => a - b)[(mag.length - 1) >> 1];
	const peaks: number[] = [];
	let top = 1;
	for (let k = 1; k < mag.length; k++) {
		if (mag[k] > mag[top]) top = k;
		const isPeak = mag[k] > mag[k - 1] && (k + 1 === mag.length || mag[k] >= mag[k + 1]);
		if (!isPeak || mag[k] <= threshold) continue;
		let left = mag[k];
		for (let j = k - 1; j >= 1 && mag[j] <= mag[k]; j--) left = Math.min(left, mag[j]);
		let right = mag[k];
		for (let j = k + 1; j < mag.length && mag[j] <= mag[k]; j++) right = Math.min(right, mag[j]);
		if (mag[k] >= Math.SQRT2 * Math.max(left, right)) peaks.push(k);
	}
	return peaks.length ? peaks.sort((a, b) => mag[b] - mag[a]) : [top];
}

/**
 * The keys of a pair of cursors or markers: one to choose each (lit when chosen), then any
 * searches. Always shown, and disabled while the cursors are off, so the plot never moves.
 */
function CursorKeys({
	labels,
	active,
	onChoose,
	disabled,
	children,
}: {
	labels: readonly [string, string];
	active: CursorSlot;
	onChoose: (slot: CursorSlot) => void;
	disabled: boolean;
	children?: ReactNode;
}) {
	return (
		<div className="olm-cursor-keys">
			{([0, 1] as const).map((slot) => (
				<Toggle
					key={slot}
					size="small"
					led
					disabled={disabled}
					pressed={!disabled && active === slot}
					onPressedChange={() => onChoose(slot)}
					title={`Choose ${labels[slot]}`}
				>
					<CursorTag slot={slot}>{labels[slot]}</CursorTag>
				</Toggle>
			))}
			{children && <span className="olm-cursor-keys-gap" aria-hidden />}
			{children}
		</div>
	);
}

/**
 * Spectrum-analyser markers on the spectrum: where they are, and M2 relative to M1. Levels are
 * the amplitude of each frequency component in lux; the ratio is in dB of amplitude.
 */
function markerTexts(f: readonly [number, number], m: readonly [number, number]) {
	const db = m[0] > 0 && m[1] > 0 ? 20 * Math.log10(m[1] / m[0]) : Number.NaN;
	const df = f[1] - f[0];
	return {
		at: [0, 1].map((i) => `${freqText(f[i])} · ${luxText(m[i])} lx`),
		delta: `Δf ${df < 0 ? '−' : ''}${freqText(Math.abs(df))} · M2/M1 ${
			Number.isFinite(db) ? `${db < 0 ? '−' : ''}${Math.abs(db).toFixed(1)} dB` : '—'
		}`,
	};
}

/** The marker readout as text lines, as on screen: for the exported picture. */
const markerLines = (f: readonly [number, number], m: readonly [number, number]) => {
	const { at, delta } = markerTexts(f, m);
	return [`M1 ${at[0]}   M2 ${at[1]}`, delta];
};

function MarkerReadout({ f, m }: { f: readonly [number, number]; m: readonly [number, number] }) {
	const { at, delta } = markerTexts(f, m);
	return (
		<>
			<p>
				<CursorTag slot={0}>M1</CursorTag> {at[0]}
				{'  '}
				<CursorTag slot={1}>M2</CursorTag> {at[1]}
			</p>
			<p>{delta}</p>
		</>
	);
}

/**
 * The spectrum: the amplitude of each frequency component of the flicker, in lux.
 *
 * With markers on, two markers (M1, M2) sit on the trace, as on a spectrum analyser. They start on
 * the two tallest peaks. The M1 and M2 keys choose the marker the searches move: Peak to the
 * tallest peak, ‹ Peak and Peak › to the nearest peak at a lower or higher frequency (an
 * analyser's Next Pk Left and Right). Drag a marker, or click or tap to bring the nearer one there;
 * from the keyboard, 1 and 2 choose it, the arrow keys move it a bin at a time (ten with Shift),
 * and P, [ and ] search.
 */
const FFT = ({ wave, freqDiv, info }: { wave: readonly number[]; freqDiv: number; info: readonly string[] }) => {
	const data: Float32Array = useMemo(() => calcFft(wave), [wave]);
	const bins = wave.length ? data.length : 0;
	const binHz = 1e3 / freqDiv;
	const unitMul = freqDiv > 26 ? 1 : 1 / 1000;
	const peaks = useMemo(() => (bins ? spectrumPeaks(data) : []), [data, bins]);
	const [markersOn, setMarkersOn] = useState(false);

	const toPeak = (slot: CursorSlot) => peaks.length && markers.place(slot, peaks[0]);
	// the nearest peak at a lower (-1) or higher (+1) frequency: Next Pk Left and Right
	const toSidePeak = (slot: CursorSlot, side: -1 | 1) => {
		const here = markers.pos[slot];
		const beside = peaks.filter((k) => (k - here) * side > 0);
		if (beside.length) markers.place(slot, side < 0 ? Math.max(...beside) : Math.min(...beside));
	};
	const markers = useTraceCursors({
		length: bins,
		enabled: markersOn,
		initial: [1, 2],
		slotKeys: ['1', '2'],
		toValue: (k) => k,
		fromValue: (v) => v,
		onKey: (key, slot) => {
			if (key === 'p') toPeak(slot);
			else if (key === '[') toSidePeak(slot, -1);
			else if (key === ']') toSidePeak(slot, 1);
			else return false;
			return true;
		},
	});
	const { pos, active, live } = markers;
	const level = (slot: CursorSlot) => (bins ? data[pos[slot]] : 0);

	return (
		<ScopeChart
			caption="Spectrum"
			jp="周波数分析"
			exportNotes={[
				...(live ? markerLines([pos[0] * binHz, pos[1] * binHz], [level(0), level(1)]) : []),
				...info,
			]}
			status={
				<Toggle
					size="small"
					led
					pressed={markersOn}
					disabled={bins === 0}
					onPressedChange={(on) => {
						setMarkersOn(on);
						// markers come on at the two tallest peaks
						if (on && peaks.length) {
							markers.place(0, peaks[0]);
							markers.place(1, peaks[1] ?? peaks[0]);
							markers.setActive(0);
						}
					}}
				>
					Markers
				</Toggle>
			}
			// Keys and readout always take their room (the readout hidden while the markers are off):
			// turning them on must not resize the plot.
			note={
				<>
					<CursorKeys labels={['M1', 'M2']} active={active} onChoose={markers.setActive} disabled={!live}>
						<PanelButton
							disabled={!live}
							title="Marker to the tallest peak (P)"
							onClick={() => toPeak(active)}
						>
							Peak
						</PanelButton>
						<PanelButton
							disabled={!live}
							title="Marker to the nearest peak at a lower frequency ([)"
							onClick={() => toSidePeak(active, -1)}
						>
							‹ Peak
						</PanelButton>
						<PanelButton
							disabled={!live}
							title="Marker to the nearest peak at a higher frequency (])"
							onClick={() => toSidePeak(active, 1)}
						>
							Peak ›
						</PanelButton>
					</CursorKeys>
					<div
						className="olm-reserve olm-cursor-readout"
						data-hidden={live ? undefined : ''}
						aria-hidden={!live}
					>
						<MarkerReadout f={[pos[0] * binHz, pos[1] * binHz]} m={[level(0), level(1)]} />
					</div>
				</>
			}
		>
			<div
				className="olm-trace-plot"
				// the chosen marker is a slider along the frequency axis; off while the markers are hidden
				role="slider"
				aria-disabled={!live}
				tabIndex={live ? 0 : -1}
				aria-label={`Marker ${active + 1} (1 or 2 chooses, P peak, [ and ] peak left and right, Shift moves ten bins)`}
				aria-valuemin={0}
				aria-valuemax={(bins - 1) * binHz}
				aria-valuenow={pos[active] * binHz}
				aria-valuetext={live ? `${freqText(pos[active] * binHz)}, ${luxText(level(active))} lx` : 'Markers off'}
				{...markers.plotProps}
			>
				<Line
					ref={markers.chartRef}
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
						// markers redraw on every move: no easing between positions
						animation: false,
						events: live ? [] : undefined,
						plugins: {
							legend: {
								display: false,
							},
							datalabels: {
								display: false,
							},
							annotation: {
								annotations: live
									? cursorAnnotations({
											labels: ['M1', 'M2'],
											colors: cursorColors,
											x: pos,
											y: [level(0), level(1)],
											active,
											labelColor: chartColors.card2,
											dotBorder: chartColors.card,
										})
									: {},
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
			</div>
		</ScopeChart>
	);
};

/**
 * Oscilloscope-style time cursors on the waveform: where they are, and what lies between them.
 * Times are in ms, levels in lux; Δt and ΔMag run from A to B.
 */
function cursorTexts(t: readonly [number, number], y: readonly [number, number]) {
	const dt = t[1] - t[0];
	return {
		at: [0, 1].map((i) => `${t[i].toFixed(2)} ms · ${luxText(y[i])} lx`),
		delta: `Δt ${dt.toFixed(2)} ms · 1/Δt ${dt === 0 ? '—' : `${(1e3 / Math.abs(dt)).toFixed(1)} Hz`} · ΔMag ${luxText(
			y[1] - y[0]
		)} lx`,
	};
}

/** The cursor readout as text lines, as on screen: for the exported picture. */
const cursorLines = (t: readonly [number, number], y: readonly [number, number]) => {
	const { at, delta } = cursorTexts(t, y);
	return [`A ${at[0]}   B ${at[1]}`, delta];
};

function CursorReadout({ t, y }: { t: readonly [number, number]; y: readonly [number, number] }) {
	const { at, delta } = cursorTexts(t, y);
	return (
		<>
			<p>
				<CursorTag slot={0}>A</CursorTag> {at[0]}
				{'  '}
				<CursorTag slot={1}>B</CursorTag> {at[1]}
			</p>
			<p>{delta}</p>
		</>
	);
}

/**
 * The captured waveform: magnitude against time. The FFT bins are spaced 1e3 / freqDiv Hz over
 * the 1024 samples, so the capture spans freqDiv ms and each sample is freqDiv / 1024 ms apart.
 *
 * With cursors on, two time cursors (A, B) snap to samples and read the waveform there. Drag one,
 * or click or tap to bring the nearer one there; from the keyboard, the arrow keys move the chosen
 * cursor a sample at a time (ten with Shift), and A and B choose it.
 */
const Wave = ({ wave, freqDiv, info }: { wave: readonly number[]; freqDiv: number; info: readonly string[] }) => {
	const N = wave.length;
	const dt = N ? freqDiv / N : 0;
	const data = useMemo(() => wave.map((y, i) => ({ x: i * dt, y })), [wave, dt]);
	const [cursorsOn, setCursorsOn] = useState(false);
	const cursors = useTraceCursors({
		length: N,
		enabled: cursorsOn,
		initial: [256, 768],
		slotKeys: ['a', 'b'],
		toValue: (i) => i * dt,
		fromValue: (v) => v / dt,
	});
	const { pos, active, live } = cursors;
	const level = (slot: CursorSlot) => (N ? wave[pos[slot]] : 0);
	const t = [pos[0] * dt, pos[1] * dt] as const;

	return (
		<ScopeChart
			caption="Waveform"
			jp="波形"
			exportNotes={[...(live ? cursorLines(t, [level(0), level(1)]) : []), ...info]}
			status={
				<Toggle size="small" led pressed={cursorsOn} onPressedChange={setCursorsOn} disabled={N === 0}>
					Cursors
				</Toggle>
			}
			// Keys and readout always take their room (the readout hidden while the cursors are off):
			// turning them on must not resize the plot.
			note={
				<>
					<CursorKeys labels={['A', 'B']} active={active} onChoose={cursors.setActive} disabled={!live} />
					<div
						className="olm-reserve olm-cursor-readout"
						data-hidden={live ? undefined : ''}
						aria-hidden={!live}
					>
						<CursorReadout t={t} y={[level(0), level(1)]} />
					</div>
				</>
			}
		>
			<div
				className="olm-trace-plot"
				// the chosen cursor is a slider along the time axis; off while the cursors are hidden
				role="slider"
				aria-disabled={!live}
				tabIndex={live ? 0 : -1}
				aria-label={`Cursor ${active === 0 ? 'A' : 'B'} (A or B chooses, Shift moves ten samples)`}
				aria-valuemin={0}
				aria-valuemax={freqDiv}
				aria-valuenow={t[active]}
				aria-valuetext={live ? `${t[active].toFixed(2)} ms, ${luxText(level(active))} lx` : 'Cursors off'}
				{...cursors.plotProps}
			>
				<Line
					ref={cursors.chartRef}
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
						// cursors redraw on every move: no easing between positions
						animation: false,
						events: live ? [] : undefined,
						plugins: {
							legend: {
								display: false,
							},
							datalabels: {
								display: false,
							},
							annotation: {
								annotations: live
									? cursorAnnotations({
											labels: ['A', 'B'],
											colors: cursorColors,
											x: t,
											y: [level(0), level(1)],
											active,
											labelColor: chartColors.card2,
											dotBorder: chartColors.card,
										})
									: {},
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
			</div>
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
	info,
}: {
	verdict: Verdict;
	fc: number;
	/** flicker too slow to time is below this frequency [Hz] */
	fcBelow: number;
	mod: number;
	note?: ReactNode;
	unsure: boolean;
	/** the readings and how they were taken, printed under the exported graph */
	info: readonly string[];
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
	const plates: { tone: StatusTone; jp: string; label: string }[] = [
		...(verdict === 'idle' ? [{ tone: 'neutral' as const, jp: '未測定', label: 'No data' }] : []),
		...(verdict === 'no-flicker' ? [{ tone: 'ok' as const, jp: '明滅なし', label: 'No flicker' }] : []),
		...(verdict === 'too-dark' ? [{ tone: 'neutral' as const, jp: '暗すぎ', label: 'Too dark' }] : []),
		...(verdict === 'flicker' && unsure ? [{ tone: 'warn' as const, jp: '要確認', label: 'Check' }] : []),
		...(risk ? [riskZones[risk]] : []),
	];

	return (
		<ScopeChart
			caption="Risk · IEEE 1789"
			jp="明滅危険度"
			status={
				<span className="olm-chart-plates">
					{plates.map((p) => (
						<StatusPlate key={p.label} tone={p.tone} jp={p.jp}>
							{p.label}
						</StatusPlate>
					))}
				</span>
			}
			note={note}
			exportNotes={[`IEEE 1789: ${plates.map((p) => p.label).join(' · ')}`, ...info]}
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

/** The meter readouts: label, value as shown, unit. */
function readings(r: FlickerResult) {
	const verdict = verdictOf(r);
	const flicker = verdict === 'flicker';
	// Without detected flicker the computed modulation is the noise's: give the limit instead.
	const mod = flicker
		? reading(r.fluDepth, 1)
		: verdict === 'no-flicker'
			? `<${reading(r.modLimit, r.modLimit < 1 ? 2 : 1)}`
			: '—';
	const fc = !flicker ? '—' : Number.isFinite(r.fc) ? reading(r.fc, r.fc < 100 ? 1 : 0) : `<${reading(r.fcBelow)}`;
	return [
		{ label: 'CCT', value: reading(verdict === 'idle' ? Number.NaN : r.CCT), unit: 'K' },
		{ label: 'Illuminance', value: reading(verdict === 'idle' ? Number.NaN : r.Lux), unit: 'lx' },
		// a ratio from 0 to 1: rounding it to an integer would only ever show 0 or 1
		{ label: 'Flicker index', value: flicker ? reading(r.flickerIndex, 3) : '—', unit: undefined },
		{ label: 'Mod. depth', value: mod, unit: '%' },
		{ label: 'fc', value: fc, unit: 'Hz' },
	];
}

/** The readouts, how the capture was taken and its caveats, as text lines for an exported graph. */
function infoLines(r: FlickerResult) {
	const verdict = verdictOf(r);
	const values = readings(r)
		.map(({ label, value, unit }) => `${label} ${value}${unit && value !== '—' ? ` ${unit}` : ''}`)
		.join(' · ');
	if (verdict === 'idle') return [values];
	const hint = shortCaptureHint(r);
	return [values, captureSummary(r), ...(hint ? [hint] : []), ...r.warnings.map((w) => warningTexts[w](r))];
}

function Readouts({ r }: { r: FlickerResult }) {
	return (
		<>
			{readings(r).map(({ label, value, unit }) => (
				<TextField key={label} label={label} readOnly value={value} end={unit} />
			))}
		</>
	);
}

export default function Flicker() {
	const [data] = useGlobalState('res_lm_freq');
	const [mode, setMode] = useState<Mode>('auto');
	const [error, setError] = useState<string | null>(null);
	const verdict = verdictOf(data);
	const hint = shortCaptureHint(data);
	const info = useMemo(() => infoLines(data), [data]);
	// The summary line is always there, before the first capture too: it appearing would shrink the plot.
	const note = error ? (
		<p data-tone="alert">{error}</p>
	) : verdict === 'idle' ? (
		<p>No capture yet: press Measure.</p>
	) : (
		<>
			<p>{captureSummary(data)}</p>
			{hint && <p>{hint}</p>}
			{data.warnings.map((w) => (
				<p key={w} data-tone="warn">
					{warningTexts[w](data)}
				</p>
			))}
		</>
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
									info={info}
								/>
								<Wave wave={data.wave} freqDiv={data.freqDiv} info={info} />
								<FFT wave={data.wave} freqDiv={data.freqDiv} info={info} />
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
