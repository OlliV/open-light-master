import Carousel from 'components/Carousel';
import { Bar } from 'components/Chart';
import { graphHelp } from 'components/graphHelp';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, Exportable, Overline, Page, Segmented, Select, Surface, Text, TextField } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { fmt } from 'lib/format';
import { type MemoryItem, useGlobalState, useMemoryRecall, useRefIlluminants } from 'lib/global';
import { lm3NormSPD } from 'lib/lm3calc';
import { interpolateSPD } from 'lib/spd';
import { adviceText, cctOf, patchNames, type TlResult, tlci, tlmf } from 'lib/tlci';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

type Mode = 'tlci' | 'tlmf';
type Source = 'live' | 'sim';
type Spd = Float64Array;

/** 380-780 nm in 5 nm steps from the LM3's six channels; the spline may dip below zero at the ends. */
function lm3Spd(meas: Parameters<typeof lm3NormSPD>[0]): Spd {
	return Float64Array.from(interpolateSPD(lm3NormSPD(meas)), ({ v }) => Math.max(0, v));
}

function memorySpd({ type, meas }: MemoryItem): Spd | undefined {
	// @ts-expect-error meas is LM3Measurement for 'LM3' and RefMeasurement for 'ref'
	if (type === 'LM3') return lm3Spd(meas);
	// @ts-expect-error see above
	if (type === 'ref') return Float64Array.from(meas.SPD);
	return undefined;
}

/** A dark or missing SPD gives no result rather than NaNs. */
const hasLight = (spd: Spd | undefined): spd is Spd => !!spd && spd.some((v) => v > 0);
const ok = (n: number | undefined) => n !== undefined && Number.isFinite(n);

/** BT.709 coded camera signal to sRGB coding, 0-255 [60]; clipped for the screen only. */
const css = (rgb: readonly number[]) =>
	`rgb(${rgb.map((v) => Math.round(255 * Math.max(0, Math.min(1, v)))).join(' ')})`;

/**
 * The ColorChecker as the notional camera sees it: each patch lit by the reference, with the
 * test luminaire's rendering inset. Patches left out of Qa are outlined with dashes.
 */
function Checker({ res }: { res?: TlResult }) {
	const size = 100;
	const gap = 12;
	const w = 6 * size + 7 * gap;
	const h = 4 * size + 5 * gap;
	return (
		<svg viewBox={`0 0 ${w} ${h}`} className="olm-tl-checker" role="img" aria-label="ColorChecker rendering">
			<rect width={w} height={h} fill="rgb(20 20 20)" rx={6} />
			{(res?.patches ?? Array.from({ length: 24 }, () => undefined)).map((p, i) => {
				const x = gap + (i % 6) * (size + gap);
				const y = gap + Math.floor(i / 6) * (size + gap);
				const inset = size * 0.25;
				return (
					<g key={patchNames[i]}>
						<title>
							{p
								? `${i + 1} ${p.name}: ΔE ${p.de.dE.toFixed(2)}${p.used ? '' : p.test.clipped || p.ref.clipped ? ' (clipped, left out)' : ' (not counted)'}`
								: `${i + 1}`}
						</title>
						<rect x={x} y={y} width={size} height={size} fill={p ? css(p.ref.rgb) : 'rgb(40 40 40)'} />
						{p && (
							<rect
								x={x + inset}
								y={y + inset}
								width={size - 2 * inset}
								height={size - 2 * inset}
								fill={css(p.test.rgb)}
							/>
						)}
						{p && !p.used && (
							<rect
								x={x + 1}
								y={y + 1}
								width={size - 2}
								height={size - 2}
								fill="none"
								stroke="rgb(140 140 140)"
								strokeWidth={2}
								strokeDasharray="6 5"
							/>
						)}
					</g>
				);
			})}
		</svg>
	);
}

function DeBars({ res }: { res?: TlResult }) {
	const patches = res?.patches ?? [];
	return (
		<Bar
			data={{
				labels: patches.map((p, i) => `${i + 1} ${p.name}`),
				datasets: [
					{
						label: 'ΔE*00',
						datalabels: { display: false },
						borderWidth: 1,
						borderColor: chartColors.line2,
						backgroundColor: patches.map((p) => (p.used ? css(p.ref.rgb) : 'rgba(0,0,0,0)')),
						data: patches.map((p) => p.de.dE),
					},
				],
			}}
			options={{
				maintainAspectRatio: false,
				scales: {
					x: { ticks: { callback: (_v, i) => `${i + 1}` }, grid: { display: false } },
					y: { min: 0, suggestedMax: 6, title: { display: true, text: 'ΔE*00' } },
				},
				plugins: {
					legend: { display: false },
					annotation: {
						annotations: {
							watershed: {
								type: 'line',
								yMin: 3.16,
								yMax: 3.16,
								borderColor: chartColors.blue,
								borderDash: [6, 4],
								borderWidth: 1,
							},
							mean:
								res && ok(res.dEa)
									? {
											type: 'line',
											yMin: res.dEa,
											yMax: res.dEa,
											borderColor: chartColors.live,
											borderWidth: 1,
										}
									: { type: 'line', display: false },
						},
					},
				},
			}}
		/>
	);
}

/**
 * The colourist's advice: the correction each hue sector needs, in k/6 steps [2.1]. Drawn as
 * an SVG so it scales with the screen and exports like the other graphs; screen readers get
 * the same values as a table.
 */
function Advice({ res, notes }: { res?: TlResult; notes: readonly string[] }) {
	const head = ['Sector', 'Lightness', 'Chroma', 'Hue'];
	const colX = [60, 180, 300, 420];
	const w = 480;
	const headH = 36;
	const rowH = 30;
	const advice = res?.advice ?? [];
	const h = headH + 12 * rowH;
	const cells = (a: (typeof advice)[number]) => [a.sector, adviceText(a.L), adviceText(a.C), adviceText(a.H)];
	return (
		<Exportable
			name={`${res?.kind ?? 'TLCI'} colourist advice`}
			notes={notes}
			help={graphHelp.tlAdvice}
			className="olm-tl-advice"
		>
			<svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
				{head.map((c, i) => (
					<text key={c} className="olm-tl-advice-head" x={colX[i]} y={headH / 2}>
						{c}
					</text>
				))}
				<line className="olm-tl-advice-rule" x1={0} x2={w} y1={headH} y2={headH} />
				{advice.map((a, r) => {
					const y = headH + r * rowH;
					return (
						<g key={a.sector} opacity={a.measured ? undefined : 0.5}>
							{cells(a).map((c, i) => (
								<text
									key={head[i]}
									className={i === 0 ? 'olm-tl-advice-head' : 'olm-tl-advice-cell'}
									x={colX[i]}
									y={y + rowH / 2}
								>
									{c}
								</text>
							))}
							<line className="olm-tl-advice-rule" x1={0} x2={w} y1={y + rowH} y2={y + rowH} />
						</g>
					);
				})}
			</svg>
			<table className="olm-sr">
				<caption>Corrections a colourist would need per hue sector</caption>
				<thead>
					<tr>
						{head.map((c) => (
							<th key={c} scope="col">
								{c}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{advice.map((a) => (
						<tr key={a.sector}>
							{cells(a).map((c, i) =>
								i === 0 ? (
									<th key={head[i]} scope="row">
										{a.measured ? c : `${c} (interpolated)`}
									</th>
								) : (
									<td key={head[i]}>{c}</td>
								)
							)}
						</tr>
					))}
				</tbody>
			</table>
		</Exportable>
	);
}

export default function Tlci() {
	const [meas] = useGlobalState('res_lm_measurement');
	const memoryRecall = useMemoryRecall();
	const refIlluminants = useRefIlluminants();
	const [isClient, setIsClient] = useState(false);
	// Memory comes from localStorage, which the server doesn't have.
	useEffect(() => {
		setIsClient(true);
	}, []);

	const [mode, setMode] = useState<Mode>('tlci');

	// The luminaire under test: the LM3, or one of the user's standard illuminants.
	const [source, setSource] = useState<Source>('live');
	const illuminants = isClient ? refIlluminants : [];
	const [simCreated, setSimCreated] = useState<string>();
	const sim = illuminants.find((m) => `${m.created}` === simCreated) ?? illuminants[0];
	const simulating = source === 'sim' && !!sim;
	const liveSpd = useMemo(() => lm3Spd(meas), [meas]);
	const testSpd = simulating ? Float64Array.from(sim.meas.SPD) : liveSpd;
	const testName = simulating ? sim.name : 'Live';

	// TLMF reference: any recalled measurement, or any standard illuminant.
	const refCandidates = useMemo(() => {
		const seen = new Set<number>();
		return [...(isClient ? memoryRecall : []), ...illuminants].filter(
			(m) => (m.type === 'LM3' || m.type === 'ref') && !seen.has(m.created) && seen.add(m.created)
		);
	}, [isClient, memoryRecall, illuminants]);
	const [refCreated, setRefCreated] = useState<string>();
	const refItem = refCandidates.find((m) => `${m.created}` === refCreated) ?? refCandidates[0];

	const res = useMemo<TlResult | undefined>(() => {
		if (!hasLight(testSpd)) return undefined;
		if (mode === 'tlci') return tlci(testSpd);
		const refSpd = refItem && memorySpd(refItem);
		return hasLight(refSpd) ? tlmf(testSpd, refSpd, refItem.name) : undefined;
	}, [testSpd, mode, refItem]);
	const cct = useMemo(() => (hasLight(testSpd) ? cctOf(testSpd) : undefined), [testSpd]);
	const label = mode === 'tlci' ? 'TLCI' : 'TLMF';
	// as the readouts beside the scope show them; printed under every exported view
	const exportNotes = [
		`${label} Qa ${fmt(res?.Q)} · CCT ${fmt(cct?.CCT)} K · d ${fmt(cct?.d, 2)} · ΔE*a ${fmt(res?.dEa, 2)}`,
		`Test: ${testName}${simulating ? ' (simulated)' : ''} · Reference: ${res?.reference.name ?? '—'}`,
	];

	return (
		<Page data-fit="">
			<MyHead />
			<Title jp="テレビ照明一貫性">OLM - TLCI</Title>
			<Surface pad={false} className="olm-instrument" data-panel="tlci">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<TextField
							label={`${label} Qa`}
							readOnly
							width="12ch"
							value={fmt(res?.Q)}
							helperText={res ? `vs ${res.reference.name}` : ' '}
						/>
						<TextField
							label="CCT"
							readOnly
							width="15ch"
							value={fmt(cct?.CCT)}
							end="K"
							helperText={cct ? `${cct.CCT > 5000 ? 'daylight' : 'Planckian'} locus` : ' '}
						/>
						<TextField
							label="d (JND)"
							readOnly
							width="12ch"
							error={!!cct && Math.abs(cct.d) > 1}
							value={fmt(cct?.d, 2)}
							helperText={cct && Math.abs(cct.d) > 1 ? 'Off the locus' : ' '}
						/>
						<TextField label="ΔE*a" readOnly width="12ch" value={fmt(res?.dEa, 2)} />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<Exportable
									name={`${label} ColorChecker`}
									help={graphHelp.tlChecker}
									className="olm-tl-checker-box"
									notes={exportNotes}
									// the patch colours are the point: a grey picture can't show them
									keepColor
								>
									<Checker res={res} />
								</Exportable>
								<ChartBox
									exportName={`${label} patch ΔE`}
									exportNotes={exportNotes}
									help={graphHelp.tlDelta}
								>
									<DeBars res={res} />
								</ChartBox>
								<Advice res={res} notes={exportNotes} />
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<div className="olm-tl-controls">
							<Segmented<Mode>
								label="Index"
								value={mode}
								onValueChange={setMode}
								options={[
									{ value: 'tlci', label: 'TLCI' },
									{ value: 'tlmf', label: 'TLMF' },
								]}
							/>
							<Overline>Test luminaire</Overline>
							<Segmented<Source>
								label="Test luminaire source"
								value={source}
								onValueChange={setSource}
								options={[
									{ value: 'live', label: 'Live' },
									{ value: 'sim', label: 'Simulated' },
								]}
							/>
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
									className="olm-reserve"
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
							{mode === 'tlmf' &&
								(refCandidates.length ? (
									<Select
										label="Reference luminaire"
										value={refItem ? `${refItem.created}` : undefined}
										onValueChange={setRefCreated}
										options={refCandidates.map((m) => ({ value: `${m.created}`, label: m.name }))}
									/>
								) : (
									<Text muted>Recall a measurement or add an illuminant to match against.</Text>
								))}
						</div>
						<Memory />
					</div>
				</div>
			</Surface>
		</Page>
	);
}
