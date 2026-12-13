import Carousel from 'components/Carousel';
import { Bar, makeChartTitle, Scatter } from 'components/Chart';
import { graphHelp } from 'components/graphHelp';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, Exportable, Overline, Page, Segmented, Select, Surface, Text, TextField } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { fmt, fmtUnit } from 'lib/format';
import { useGlobalState, useRefIlluminants } from 'lib/global';
import { lm3NormSPD } from 'lib/lm3calc';
import {
	alphaOpicNames,
	alphaOpics,
	blueLimit,
	mediAdvice,
	mediThresholds,
	type NonVisual,
	nonVisual,
} from 'lib/melanopic';
import { alphaOpicActionSpectra, blueLightHazard } from 'lib/melanopicData';
import { interpolateSPD } from 'lib/spd';
import wlMap from 'lib/wlmap';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

type Source = 'live' | 'sim';

/** 380-780 nm in 5 nm steps from the LM3's six channels; the spline may dip below zero at the ends. */
function lm3Spd(meas: Parameters<typeof lm3NormSPD>[0]) {
	return Float64Array.from(interpolateSPD(lm3NormSPD(meas)), ({ v }) => Math.max(0, v));
}

const DEFAULT_SIM_LUX = 500;

/** The α-opic EDIs as bars, with the illuminance as a line: for D65 every bar reaches it. */
function EdiBars({ res, lux }: { res?: NonVisual; lux: number }) {
	return (
		<Bar
			data={{
				labels: alphaOpics.map((a) => alphaOpicNames[a]),
				datasets: [
					{
						label: 'α-opic EDI',
						datalabels: { display: false },
						borderWidth: 1,
						borderColor: chartColors.live,
						backgroundColor: alphaOpics.map((a) => (a === 'mel' ? chartColors.live : chartColors.liveFill)),
						data: alphaOpics.map((a) => res?.edi[a] ?? 0),
					},
				],
			}}
			options={{
				maintainAspectRatio: false,
				scales: {
					x: { grid: { display: false } },
					y: { min: 0, title: { display: true, text: 'EDI [lx]' } },
				},
				plugins: {
					title: makeChartTitle('α-opic EDI'),
					legend: { display: false },
					annotation: {
						annotations: {
							lux:
								res && Number.isFinite(lux)
									? {
											type: 'line',
											yMin: lux,
											yMax: lux,
											borderColor: chartColors.ink,
											borderDash: [6, 4],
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

/** The relative spectrum under the melanopic and blue-light hazard curves. */
function SpectrumCurves({ spd }: { spd: Float64Array }) {
	const peak = Math.max(...spd) || 1;
	const line = (values: ArrayLike<number>) => wlMap((l, i) => ({ x: l, y: values[i] }));
	return (
		<Scatter
			data={{
				datasets: [
					{
						label: 'Spectrum',
						borderColor: chartColors.live,
						backgroundColor: chartColors.liveFill,
						fill: true,
						data: line(spd.map((v) => v / peak)),
					},
					{
						label: 'Melanopic',
						borderColor: chartColors.blue,
						backgroundColor: chartColors.blue,
						data: line(alphaOpicActionSpectra.map((r) => r[4])),
					},
					{
						label: 'Blue-light hazard B(λ)',
						borderColor: chartColors.muted,
						backgroundColor: chartColors.muted,
						borderDash: [6, 4],
						data: line(blueLightHazard),
					},
				],
			}}
			options={{
				maintainAspectRatio: false,
				plugins: {
					title: makeChartTitle('Spectrum and action spectra'),
					legend: { display: true, position: 'bottom' },
					datalabels: { display: false },
				},
				scales: {
					x: { min: 380, max: 780, title: { display: true, text: 'λ [nm]' } },
					y: { min: 0, max: 1.05 },
				},
				showLine: true,
				elements: { point: { pointStyle: false } },
			}}
		/>
	);
}

/**
 * Melanopic EDI on a log scale from 0.1 to 10,000 lx against the Brown et al. (2022) day,
 * evening and sleep levels. Drawn as an SVG so it scales with the screen and exports like the graphs.
 */
function MediGauge({ medi, notes }: { medi?: number; notes: readonly string[] }) {
	const w = 520;
	const h = 300;
	const x0 = 30;
	const x1 = w - 30;
	const min = -1;
	const max = 4;
	const x = (lx: number) =>
		x0 + ((Math.log10(Math.min(10 ** max, Math.max(10 ** min, lx))) - min) / (max - min)) * (x1 - x0);
	const barY = 130;
	const barH = 36;
	const zones = [
		{
			from: 10 ** min,
			to: mediThresholds.night,
			label: 'Sleep',
			note: `≤ ${mediThresholds.night} lx`,
			fill: '#1e2440',
		},
		{
			from: mediThresholds.night,
			to: mediThresholds.evening,
			label: 'Evening',
			note: `≤ ${mediThresholds.evening} lx`,
			fill: '#3a3550',
		},
		{ from: mediThresholds.evening, to: mediThresholds.day, label: '', note: '', fill: chartColors.card2 },
		{ from: mediThresholds.day, to: 10 ** max, label: 'Day', note: `≥ ${mediThresholds.day} lx`, fill: '#5c4d2a' },
	];
	const ticks = [0.1, 1, 10, 100, 1000, 10000];
	const ok = medi !== undefined && Number.isFinite(medi);
	return (
		<Exportable name="Melanopic EDI gauge" notes={notes} help={graphHelp.mediGauge} className="olm-mel-gauge">
			<svg
				viewBox={`0 0 ${w} ${h}`}
				role="img"
				aria-label={`Melanopic EDI ${ok ? `${fmt(medi)} lx` : 'no reading'}`}
			>
				<text className="olm-mel-title" x={w / 2} y={40}>
					{ok ? `${fmt(medi, medi < 10 ? 1 : 0)} lx` : '—'}
				</text>
				<text className="olm-mel-sub" x={w / 2} y={72}>
					{ok ? mediAdvice(medi) : 'melanopic EDI'}
				</text>
				{zones.map((z) => (
					<g key={z.from}>
						<rect x={x(z.from)} y={barY} width={x(z.to) - x(z.from)} height={barH} fill={z.fill} />
						<text className="olm-mel-zone" x={(x(z.from) + x(z.to)) / 2} y={barY - 26}>
							{z.label}
						</text>
						<text className="olm-mel-tick" x={(x(z.from) + x(z.to)) / 2} y={barY - 10}>
							{z.note}
						</text>
					</g>
				))}
				<rect x={x0} y={barY} width={x1 - x0} height={barH} fill="none" stroke={chartColors.line2} />
				{ticks.map((t) => (
					<g key={t}>
						<line x1={x(t)} x2={x(t)} y1={barY + barH} y2={barY + barH + 6} stroke={chartColors.line2} />
						<text className="olm-mel-tick" x={x(t)} y={barY + barH + 22}>
							{t >= 1000 ? `${t / 1000}k` : t}
						</text>
					</g>
				))}
				<text className="olm-mel-tick" x={w / 2} y={barY + barH + 48}>
					melanopic EDI [lx], log scale
				</text>
				{ok && (
					<g>
						<line
							x1={x(medi)}
							x2={x(medi)}
							y1={barY - 4}
							y2={barY + barH + 4}
							stroke={chartColors.live}
							strokeWidth={4}
						/>
						<polygon
							points={`${x(medi) - 8},${barY - 14} ${x(medi) + 8},${barY - 14} ${x(medi)},${barY - 4}`}
							fill={chartColors.live}
						/>
					</g>
				)}
			</svg>
		</Exportable>
	);
}

export default function Circadian() {
	const [meas] = useGlobalState('res_lm_measurement');
	const refIlluminants = useRefIlluminants();
	const [isClient, setIsClient] = useState(false);
	// Memory comes from localStorage, which the server doesn't have.
	useEffect(() => {
		setIsClient(true);
	}, []);

	// The light: the LM3, or one of the user's standard illuminants at an illuminance of choice.
	const [source, setSource] = useState<Source>('live');
	const illuminants = isClient ? refIlluminants : [];
	const [simCreated, setSimCreated] = useState<string>();
	const sim = illuminants.find((m) => `${m.created}` === simCreated) ?? illuminants[0];
	const simulating = source === 'sim' && !!sim;
	const [simLuxStr, setSimLuxStr] = useState(`${DEFAULT_SIM_LUX}`);
	const simLux = Number.parseFloat(simLuxStr);

	const liveSpd = useMemo(() => lm3Spd(meas), [meas]);
	const spd = simulating ? Float64Array.from(sim.meas.SPD) : liveSpd;
	const lux = simulating ? simLux : meas.Lux;
	const res = useMemo(() => (lux > 0 ? nonVisual(spd, lux) : undefined), [spd, lux]);

	const testName = simulating ? `${sim.name} (simulated)` : 'Live';
	const blueTime =
		res && Number.isFinite(res.blueMaxTime)
			? `limit in ${fmt(res.blueMaxTime, res.blueMaxTime < 10 ? 1 : 0)} s`
			: res
				? `under ${blueLimit.irradiance} W/m²`
				: ' ';
	// as the readouts show them; printed under every exported view
	const exportNotes = [
		`mEDI ${fmtUnit(res?.edi.mel, 'lx')} · EML ${fmt(res?.eml)} · mel-DER ${fmt(res?.der.mel, 3)} · ${fmtUnit(lux, 'lx')}`,
		`E_B ${fmtUnit(res && res.blueHazard * 1000, 'mW/m²', 1)} · K_B,v ${fmtUnit(res?.blueEfficacy, 'mW/lm', 3)} · ${testName}`,
	];

	return (
		<Page data-fit="">
			<MyHead />
			<Title jp="非視覚的作用">OLM - Circadian</Title>
			<Surface pad={false} className="olm-instrument" data-panel="circadian">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<TextField
							label="Melanopic EDI"
							readOnly
							width="12ch"
							value={fmt(res?.edi.mel)}
							end="lx"
							helperText={res ? mediAdvice(res.edi.mel) : ' '}
						/>
						<TextField
							label="EML"
							readOnly
							width="12ch"
							value={fmt(res?.eml)}
							helperText={meas.eml > 0 && !simulating ? `LM3: ${fmt(meas.eml)}` : ' '}
						/>
						<TextField
							label="Mel-DER"
							readOnly
							width="12ch"
							value={fmt(res?.der.mel, 3)}
							helperText="D65 = 1"
						/>
						<TextField
							label="Blue hazard E_B"
							readOnly
							width="12ch"
							error={!!res && res.blueHazard > blueLimit.irradiance}
							value={fmt(res && res.blueHazard * 1000, 1)}
							end="mW/m²"
							helperText={blueTime}
						/>
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<MediGauge medi={res?.edi.mel} notes={exportNotes} />
								<ChartBox
									exportName="α-opic EDI"
									exportNotes={exportNotes}
									help={graphHelp.alphaOpicEdi}
								>
									<EdiBars res={res} lux={lux} />
								</ChartBox>
								<ChartBox
									exportName="Melanopic and blue-light action spectra"
									exportNotes={exportNotes}
									help={graphHelp.nonVisualSpectrum}
								>
									<SpectrumCurves spd={spd} />
								</ChartBox>
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<div className="olm-tl-controls">
							<Overline>Light</Overline>
							<Segmented<Source>
								label="Light source"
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
									<TextField
										label="Illuminance"
										value={simLuxStr}
										onValueChange={setSimLuxStr}
										inputMode="decimal"
										error={!(simLux > 0)}
										end="lx"
									/>
								</div>
							)}
						</div>
						<Memory />
					</div>
				</div>
			</Surface>
		</Page>
	);
}
