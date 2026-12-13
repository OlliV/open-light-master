import { graphHelp } from 'components/graphHelp';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { Button, ChartBox, Page, Segmented, Stack, Surface, TextField } from 'components/ui';
import { chartColors, chartFont } from 'lib/chartTheme';
import downloadBlob from 'lib/download_blob';
import { fmt, fmtUnit } from 'lib/format';
import { getGlobalState, useGlobalState } from 'lib/global';
import {
	gridSize,
	hexCentres,
	hexPoints,
	interpolateAt,
	loadSurvey,
	newSurvey,
	nextEmpty,
	referenceLux,
	type Survey,
	type SurveyPoint,
	saveSurvey,
	stopsFrom,
	surveyCsv,
	surveyStats,
	walkOrder,
} from 'lib/survey';
import { Crosshair, Download, Eraser, Grid3x3, Hexagon, Pin, PinOff, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';

type Shown = 'lux' | 'cct' | 'stops';
type Delay = '0' | '3' | '5';

/** Hexagons across one grid cell in the hex view: fine enough to read as a gradient. */
const HEX_PER_CELL = 3;
/** At most this many hexagons, so a big room stays quick to draw. */
const MAX_HEX = 4000;
const VIEW_KEY = 'olm_survey_view';

/** The plan is drawn in centimetres, so text sizes come out in sensible numbers. */
const CM = 100;
/** Room left around the plan for the dimension labels [cm of the plan's scale, per m of room]. */
const MARGIN = 0.09;

const warm = [224, 144, 60];
const cool = [143, 155, 220];
const gold = [213, 180, 101];
const rgba = (c: number[], a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a.toFixed(3)})`;

/** Stops with their sign, to a tenth: "+1.3", "−0.5", "0". */
function fmtStops(v: number) {
	if (!Number.isFinite(v)) return fmt(v);
	const r = Math.round(v * 10) / 10;
	return r === 0 ? '0' : `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}`;
}

type FillScale = { max: number; refLux: number; maxStops: number; meanMired: number; maxDev: number };

/**
 * A cell's fill and whether its text needs to be dark: illuminance as the strength of the live gold;
 * stops gold above the reference and blue below it; CCT warm or cool of the mean, in mired.
 * `weight` (0…1) fades the colour, for an estimate that rests only partly on readings.
 */
function cellFill(
	p: Pick<SurveyPoint, 'lux' | 'cct'> | null,
	shown: Shown,
	scale: FillScale,
	weight = 1
): { fill: string; dark: boolean } {
	if (!p) return { fill: 'rgba(0, 0, 0, 0)', dark: false };
	const none = { fill: rgba([39, 39, 42], weight), dark: false }; // chartColors.card2
	if (shown === 'lux') {
		const t = scale.max > 0 ? Math.min(1, p.lux / scale.max) : 0;
		return { fill: rgba(gold, (0.08 + 0.85 * t) * weight), dark: t > 0.6 };
	}
	if (shown === 'stops') {
		const st = stopsFrom(p.lux, scale.refLux);
		if (!Number.isFinite(st) || !(scale.maxStops > 0)) return none;
		const t = Math.min(1, Math.abs(st) / scale.maxStops);
		return { fill: rgba(st >= 0 ? gold : cool, (0.12 + 0.75 * t) * weight), dark: st > 0 && t > 0.6 };
	}
	if (!(p.cct > 0) || !(scale.maxDev > 0)) return none;
	const dev = 1e6 / p.cct - scale.meanMired; // positive: warmer than the mean
	const t = Math.min(1, Math.abs(dev) / scale.maxDev);
	return { fill: rgba(dev > 0 ? warm : cool, (0.15 + 0.7 * t) * weight), dark: false };
}

/**
 * The hex view's mesh: hexagons a third of a grid cell across, each coloured by the estimate at
 * its centre from the grid points around it (lib/survey interpolateAt): illuminance, and colour
 * temperature in mired, where equal steps look alike. Hexes far from any reading fade to the
 * faint grey of an unmeasured one.
 */
function HexMesh({ s, shown, scale, W, L }: { s: Survey; shown: Shown; scale: FillScale; W: number; L: number }) {
	const hexes = useMemo(() => {
		let r = Math.min(W / s.cols, L / s.rows) / HEX_PER_CELL / Math.sqrt(3);
		// a hexagon covers 1.5·√3·r² of the plan
		r = Math.max(r, Math.sqrt((W * L) / (MAX_HEX * 1.5 * Math.sqrt(3))));
		return hexCentres(W, L, r).map(({ x, y }) => {
			// the plan's y runs down from the far wall, the survey's up from the near wall
			const xm = x / CM;
			const ym = (L - y) / CM;
			const lux = interpolateAt(s, xm, ym, (p) => p.lux);
			const mired = interpolateAt(s, xm, ym, (p) => (p.cct > 0 ? 1e6 / p.cct : NaN));
			const point = Number.isFinite(lux.value) ? { lux: lux.value, cct: 1e6 / mired.value } : null;
			return { points: hexPoints(x, y, r), ...cellFill(point, shown, scale, lux.measured), r };
		});
	}, [s, shown, scale, W, L]);
	// every hexagon, faintly, so the pattern shows before the first reading and where readings are far
	const base = useMemo(() => hexes.map((h) => `M${h.points.replace(/ /g, 'L')}Z`).join(''), [hexes]);
	return (
		<g pointerEvents="none">
			<path
				d={base}
				fill={chartColors.card2}
				fillOpacity={0.55}
				stroke={chartColors.card}
				strokeWidth={(hexes[0]?.r ?? 0) * 0.14}
			/>
			{hexes.map((h) => (
				<polygon
					key={h.points}
					points={h.points}
					fill={h.fill}
					stroke={chartColors.card}
					strokeWidth={h.r * 0.14}
				/>
			))}
		</g>
	);
}

/**
 * The floor plan: one cell per grid point, filled by its reading. Row 0 (the first walked) is at
 * the bottom, along the near wall. The selected cell is outlined; the darkest reading is marked.
 */
function SurveyMap({
	s,
	shown,
	hex,
	selected,
	onSelect,
}: {
	s: Survey;
	shown: Shown;
	/** Draw a smoothed hexagon mesh under the readings instead of a cell per point. */
	hex: boolean;
	selected: number | null;
	onSelect: (i: number) => void;
}) {
	const clipId = `survey-clip-${useId().replace(/[^\w-]/g, '')}`;
	const scale = Math.max(s.width, s.length);
	const pad = MARGIN * scale * CM;
	const W = s.width * CM;
	const L = s.length * CM;
	const cw = W / s.cols;
	const ch = L / s.rows;
	const stats = surveyStats(s);
	const pts = s.points.filter((p): p is SurveyPoint => !!p && p.cct > 0);
	const meanMired = pts.length ? pts.reduce((a, p) => a + 1e6 / p.cct, 0) / pts.length : NaN;
	const maxDev = pts.reduce((m, p) => Math.max(m, Math.abs(1e6 / p.cct - meanMired)), 0);
	const minIndex = stats.n ? s.points.findIndex((p) => p && p.lux === stats.min) : -1;
	const ref = referenceLux(s);
	const maxStops = s.points.reduce((m, p) => (p ? Math.max(m, Math.abs(stopsFrom(p.lux, ref.lux)) || 0) : m), 0);
	const fillScale = useMemo(
		() => ({ max: stats.max, refLux: ref.lux, maxStops, meanMired, maxDev }),
		[stats.max, ref.lux, maxStops, meanMired, maxDev]
	);
	const ring = Math.min(cw, ch) * 0.36;
	const font = Math.min(cw, ch) * 0.26;
	const labelFont = pad * 0.42;
	const order = walkOrder(s);

	return (
		// biome-ignore lint/a11y/useSemanticElements: a <fieldset> can't hold the SVG cells
		<svg
			viewBox={`${-pad} ${-pad * 0.4} ${W + pad * 1.4} ${L + pad * 1.4}`}
			width="100%"
			height="100%"
			role="group"
			aria-label={`Floor plan, ${s.cols} by ${s.rows} grid points`}
			style={{ fontFamily: chartFont, display: 'block' }}
		>
			<defs>
				<clipPath id={clipId}>
					<rect x={0} y={0} width={W} height={L} />
				</clipPath>
			</defs>
			<rect x={0} y={0} width={W} height={L} fill={chartColors.card} />
			{hex && (
				<g clipPath={`url(#${clipId})`}>
					<HexMesh s={s} shown={shown} scale={fillScale} W={W} L={L} />
				</g>
			)}
			{s.points.map((p, i) => {
				const col = i % s.cols;
				const row = Math.floor(i / s.cols);
				const x = col * cw;
				const y = L - (row + 1) * ch;
				const value = !p
					? ''
					: shown === 'lux'
						? fmt(p.lux, p.lux < 100 ? 1 : 0)
						: shown === 'stops'
							? fmtStops(stopsFrom(p.lux, ref.lux))
							: fmt(p.cct, 0);
				const { fill, dark: darkCell } = cellFill(p, shown, fillScale);
				// over the hex mesh the text carries its own dark halo instead
				const dark = darkCell && !hex;
				const cx = x + cw / 2;
				const cy = y + ch / 2;
				const stopsText =
					p && ref.lux > 0 ? `, ${fmtStops(stopsFrom(p.lux, ref.lux))} stops from the reference` : '';
				return (
					// biome-ignore lint/a11y/useSemanticElements: an SVG cell can't be a <button>
					<g
						// biome-ignore lint/suspicious/noArrayIndexKey: a cell is its grid position
						key={i}
						role="button"
						tabIndex={0}
						aria-label={`Point ${order.indexOf(i) + 1}${p ? `, ${fmt(p.lux, 0)} lux${stopsText}` : ', no reading'}${
							i === ref.point ? ', reference' : ''
						}`}
						aria-pressed={selected === i}
						onClick={() => onSelect(i)}
						onKeyDown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								onSelect(i);
							}
						}}
						style={{ cursor: 'pointer', outline: 'none' }}
					>
						<rect
							x={x}
							y={y}
							width={cw}
							height={ch}
							fill={hex ? 'rgba(0, 0, 0, 0)' : fill}
							stroke={hex ? 'none' : chartColors.line}
							strokeWidth={1}
						/>
						{p ? (
							<text
								x={cx}
								y={cy}
								fontSize={font}
								textAnchor="middle"
								dominantBaseline="central"
								fill={dark ? chartColors.card : chartColors.ink}
								stroke={hex ? chartColors.card : undefined}
								strokeWidth={hex ? font * 0.2 : undefined}
								strokeLinejoin="round"
								paintOrder="stroke"
							>
								{value}
							</text>
						) : (
							<circle cx={cx} cy={cy} r={font * 0.15} fill={chartColors.muted} />
						)}
						{i === ref.point && (
							<text
								x={x + cw * 0.08}
								y={y + ch * 0.08}
								fontSize={font * 0.55}
								dominantBaseline="hanging"
								fontWeight={600}
								fill={dark ? chartColors.card : chartColors.live}
							>
								REF
							</text>
						)}
						{i === minIndex && stats.n > 1 && hex && (
							<circle
								cx={cx}
								cy={cy}
								r={ring}
								fill="none"
								stroke={chartColors.alert}
								strokeWidth={2}
								strokeDasharray="6 4"
							/>
						)}
						{i === minIndex && stats.n > 1 && !hex && (
							<rect
								x={x + 3}
								y={y + 3}
								width={cw - 6}
								height={ch - 6}
								fill="none"
								stroke={chartColors.alert}
								strokeWidth={2}
								strokeDasharray="6 4"
							/>
						)}
					</g>
				);
			})}
			{selected != null && selected < s.points.length && hex && (
				<circle
					cx={((selected % s.cols) + 0.5) * cw}
					cy={L - (Math.floor(selected / s.cols) + 0.5) * ch}
					r={ring + 3}
					fill="none"
					stroke={chartColors.live}
					strokeWidth={4}
					pointerEvents="none"
				/>
			)}
			{selected != null && selected < s.points.length && !hex && (
				<rect
					x={(selected % s.cols) * cw + 1.5}
					y={L - (Math.floor(selected / s.cols) + 1) * ch + 1.5}
					width={cw - 3}
					height={ch - 3}
					fill="none"
					stroke={chartColors.live}
					strokeWidth={4}
					pointerEvents="none"
				/>
			)}
			<rect x={0} y={0} width={W} height={L} fill="none" stroke={chartColors.line2} strokeWidth={2} />
			<text x={W / 2} y={L + pad * 0.7} fontSize={labelFont} textAnchor="middle" fill={chartColors.muted}>
				{shown === 'stops'
					? `Stops from ${ref.point != null ? 'the REF point' : `the average, ${fmtUnit(ref.lux, 'lx')}`}`
					: `Width ${fmt(s.width, 1)} m · start bottom left`}
			</text>
			<text
				x={-pad * 0.45}
				y={L / 2}
				fontSize={labelFont}
				textAnchor="middle"
				fill={chartColors.muted}
				transform={`rotate(-90 ${-pad * 0.45} ${L / 2})`}
			>
				{`Length ${fmt(s.length, 1)} m`}
			</text>
		</svg>
	);
}

const DEFAULT_WIDTH = '5';
const DEFAULT_LENGTH = '4';

const parseSize = (v: string) => {
	const n = Number(v.replace(',', '.'));
	return v.trim() !== '' && Number.isFinite(n) && n > 0 && n <= 1000 ? n : NaN;
};

export default function SurveyPage() {
	const [meas] = useGlobalState('res_lm_measurement');
	const [survey, setSurveyState] = useState<Survey | null>(null);
	const [widthStr, setWidthStr] = useState(DEFAULT_WIDTH);
	const [lengthStr, setLengthStr] = useState(DEFAULT_LENGTH);
	const [selected, setSelected] = useState<number | null>(0);
	const [shown, setShown] = useState<Shown>('lux');
	const [hex, setHexState] = useState(true);
	const setHex = (v: boolean) => {
		setHexState(v);
		localStorage.setItem(VIEW_KEY, v ? 'hex' : 'grid');
	};
	const [delay, setDelay] = useState<Delay>('0');
	const [countdown, setCountdown] = useState<number | null>(null);

	// The saved survey is read after hydration, as lib/global does with the settings.
	useEffect(() => {
		setHexState(localStorage.getItem(VIEW_KEY) !== 'grid');
		const s = loadSurvey() ?? newSurvey(Number(DEFAULT_WIDTH), Number(DEFAULT_LENGTH));
		setSurveyState(s);
		setWidthStr(`${s.width}`);
		setLengthStr(`${s.length}`);
		setSelected(s.points[0] ? nextEmpty(s, 0) : 0);
	}, []);

	const setSurvey = (s: Survey) => {
		setSurveyState(s);
		saveSurvey(s);
	};

	const width = parseSize(widthStr);
	const length = parseSize(lengthStr);
	const sizeValid = Number.isFinite(width) && Number.isFinite(length);
	const planned = sizeValid ? gridSize(width, length) : null;
	const sizeChanged = !!survey && sizeValid && (width !== survey.width || length !== survey.length);
	const stats = useMemo(() => (survey ? surveyStats(survey) : null), [survey]);
	const canCapture = !!survey && selected != null && Number.isFinite(meas.Lux) && meas.Lux > 0;

	const makeGrid = () => {
		if (!sizeValid) return;
		if (stats?.n && !window.confirm(`Start a new grid? The ${stats.n} readings on this one are cleared.`)) return;
		const s = newSurvey(width, length);
		setSurvey(s);
		setSelected(0);
	};

	const capture = () => {
		if (!survey || selected == null) return;
		// the reading as it is now, after any countdown, not as it was when the button was pressed
		const m = getGlobalState('res_lm_measurement');
		if (!(Number.isFinite(m.Lux) && m.Lux > 0)) return;
		const points = survey.points.slice();
		points[selected] = { lux: m.Lux, cct: m.CCT, duv: m.Duv, t: Date.now() };
		const s = { ...survey, points };
		setSurvey(s);
		setSelected(nextEmpty(s, selected) ?? selected);
	};

	// The countdown gives time to step back, so the surveyor's shadow isn't in the reading.
	// biome-ignore lint/correctness/useExhaustiveDependencies: ticks only on the countdown
	useEffect(() => {
		if (countdown == null) return;
		if (countdown <= 0) {
			setCountdown(null);
			capture();
			return;
		}
		const id = setTimeout(() => setCountdown(countdown - 1), 1000);
		return () => clearTimeout(id);
	}, [countdown]);

	const onCapture = () => {
		if (countdown != null) setCountdown(null);
		else if (delay === '0') capture();
		else setCountdown(Number(delay));
	};

	const isRef = !!survey && selected != null && survey.ref === selected;
	const toggleRef = () => {
		if (!survey || selected == null) return;
		setSurvey({ ...survey, ref: isRef ? null : selected });
		setShown('stops');
	};

	const clearPoint = () => {
		if (!survey || selected == null || !survey.points[selected]) return;
		const points = survey.points.slice();
		points[selected] = null;
		setSurvey({ ...survey, points });
	};

	/** Every reading and the REF point go; the room size and grid stay. */
	const eraseAll = () => {
		if (!survey || !stats?.n) return;
		if (!window.confirm(`Erase all ${stats.n} readings? The room size and grid stay.`)) return;
		setCountdown(null);
		setSurvey({ ...survey, points: survey.points.map(() => null), ref: null });
		setSelected(0);
	};

	const exportCsv = () => {
		if (!survey) return;
		const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
		downloadBlob(new Blob([surveyCsv(survey)], { type: 'text/csv' }), `survey-${stamp}.csv`);
	};

	const total = survey ? survey.cols * survey.rows : 0;
	const notes = stats
		? [
				`${fmt(survey.width, 1)} × ${fmt(survey.length, 1)} m, ${survey.cols} × ${survey.rows} points (EN 12464-1), ${stats.n} measured`,
				`Ē ${fmtUnit(stats.avg, 'lx')}, E_min ${fmtUnit(stats.min, 'lx')}, E_max ${fmtUnit(stats.max, 'lx')}, U₀ ${fmt(stats.u0, 2)}`,
				`CCT ${fmt(stats.cctMin)}–${fmtUnit(stats.cctMax, 'K')}, spread ${fmtUnit(stats.miredSpread, 'mired')}`,
			]
		: [];

	return (
		<Page data-fit="">
			<MyHead />
			<Title jp="照度分布">OLM - Survey</Title>
			<Surface pad={false} className="olm-instrument" data-panel="survey">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<TextField
							label="Ē"
							readOnly
							value={fmt(stats?.avg, stats?.avg < 100 ? 1 : 0)}
							end="lx"
							helperText={`${stats?.n ?? 0} / ${total} points`}
						/>
						<TextField
							label="U₀"
							readOnly
							value={fmt(stats?.u0, 2)}
							helperText={stats?.n ? `E_min ${fmtUnit(stats.min, 'lx', stats.min < 100 ? 1 : 0)}` : ' '}
						/>
						<TextField
							label="CCT spread"
							readOnly
							value={fmt(stats?.miredSpread, 0)}
							end="mired"
							helperText={stats?.n ? `${fmt(stats.cctMin)}–${fmtUnit(stats.cctMax, 'K')}` : ' '}
						/>
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<ChartBox
								exportName="Illuminance survey"
								exportNotes={notes}
								help={
									shown === 'lux'
										? graphHelp.surveyLux
										: shown === 'stops'
											? graphHelp.surveyStops
											: graphHelp.surveyCct
								}
							>
								{survey && (
									<SurveyMap
										s={survey}
										shown={shown}
										hex={hex}
										selected={selected}
										onSelect={setSelected}
									/>
								)}
							</ChartBox>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<Stack gap={8}>
							<Stack direction="row" gap={8} align="flex-end" role="group" aria-label="Room">
								<TextField
									label="Width"
									value={widthStr}
									onValueChange={setWidthStr}
									inputMode="decimal"
									end="m"
									error={!Number.isFinite(width)}
								/>
								<TextField
									label="Length"
									value={lengthStr}
									onValueChange={setLengthStr}
									inputMode="decimal"
									end="m"
									error={!Number.isFinite(length)}
									helperText={
										planned
											? `${planned.cols} × ${planned.rows} points, ${fmt(planned.spacing, 2)} m apart`
											: 'a size in metres'
									}
								/>
								<Button disabled={!sizeChanged} onClick={makeGrid}>
									New grid
								</Button>
							</Stack>
							<Stack direction="row" gap={8} align="center" role="group" aria-label="Measure">
								<Segmented<Shown>
									label="Map shows"
									value={shown}
									onValueChange={setShown}
									options={[
										{ value: 'lux', label: 'lx' },
										{ value: 'cct', label: 'K' },
										{ value: 'stops', label: 'EV' },
									]}
								/>
								<Segmented<Delay>
									label="Delay before capture"
									value={delay}
									onValueChange={setDelay}
									options={[
										{ value: '0', label: '0 s' },
										{ value: '3', label: '3 s' },
										{ value: '5', label: '5 s' },
									]}
								/>
								<Button
									variant="primary"
									sfx="confirm"
									icon={<Crosshair />}
									disabled={!canCapture && countdown == null}
									onClick={onCapture}
								>
									{countdown != null ? `${countdown}…` : 'Capture'}
								</Button>
								<Button
									icon={hex ? <Grid3x3 /> : <Hexagon />}
									aria-label={hex ? 'Show a cell per grid point' : 'Show a smoothed hexagon map'}
									onClick={() => setHex(!hex)}
								/>
								<Button
									icon={isRef ? <PinOff /> : <Pin />}
									aria-label={
										isRef
											? 'Measure stops from the average again'
											: 'Measure stops from the selected point'
									}
									disabled={!survey || selected == null || !survey.points[selected]}
									onClick={toggleRef}
								/>
								<Button
									icon={<Eraser />}
									aria-label="Clear the selected point"
									disabled={!survey || selected == null || !survey.points[selected]}
									onClick={clearPoint}
								/>
								<Button
									icon={<Trash2 />}
									aria-label="Erase all readings"
									disabled={!stats?.n}
									onClick={eraseAll}
								/>
								<Button
									icon={<Download />}
									aria-label="Save the survey as CSV"
									disabled={!stats?.n}
									onClick={exportCsv}
								/>
							</Stack>
						</Stack>
					</div>
				</div>
			</Surface>
		</Page>
	);
}
