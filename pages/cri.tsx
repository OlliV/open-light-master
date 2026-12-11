import Carousel from 'components/Carousel';
import CCT from 'components/CCT';
import { Bar, gridColorAuto, pointRotationAuto, Scatter } from 'components/Chart';
import Duv from 'components/Duv';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, Overline, Page, Segmented, Select, Stack, Surface, Text, TextField, Toggle } from 'components/ui';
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
const swatchBorder = [
	'rgb(242, 185, 158)',
	'rgb(206, 177, 82)',
	'rgb(128, 186, 76)',
	'rgb(0, 168, 166)',
	'rgb(0, 159, 222)',
	'rgb(0, 134, 205)',
	'rgb(165, 148, 198)',
	'rgb(233, 155, 193)',
	'rgb(230, 0, 54)',
	chartColors.muted,
	'rgb(0, 137, 94)',
	'rgb(0, 60, 149)',
	chartColors.muted,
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

function CriChart({ cri, showAll }: { cri: CRI; showAll?: boolean }) {
	return (
		<Scatter
			data={{
				datasets: cri.UVPairs.slice(0, showAll ? cri.UVPairs.length : 8).map(({ ref, test }, i) => ({
					label: `R${i + 1}`,
					borderColor: swatchBorder[i],
					backgroundColor: swatch[i],
					datalabels: { display: false },
					pointRotation: (ctx) => pointRotationAuto(ctx),
					pointRadius: (ctx) => ctx.dataIndex != 0 && 3,
					showLine: true,
					data: [
						{ x: ref[0], y: ref[1] },
						{ x: test[0], y: test[1] },
					],
				})),
			}}
			options={{
				maintainAspectRatio: false,
				plugins: {
					tooltip: {
						enabled: true,
						callbacks: {
							title: (_tooltipItems) => `Difference`,
							beforeLabel: (tooltipItem) =>
								`R${tooltipItem.datasetIndex + 1} ${tooltipItem.dataIndex == 0 ? 'Ref' : 'Test'}`,
							label: (tooltipItem) =>
								`U*V*: ${tooltipItem.formattedValue} ${tooltipItem.dataIndex == 0 ? '' : `∆E: ${cri.DE[tooltipItem.datasetIndex].toFixed(3)}`}`,
						},
					},
				},
				scales: {
					x: {
						min: showAll ? -60 : -40,
						max: showAll ? 120 : 40,
						grid: {
							color: gridColorAuto,
						},
					},
					y: {
						min: showAll ? -50 : -40,
						max: showAll ? 60 : 40,
						grid: {
							color: gridColorAuto,
						},
					},
				},
				elements: {
					line: {
						borderWidth: 2,
					},
					point: {
						pointStyle: 'rect',
						borderWidth: 1,
					},
				},
			}}
		/>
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

	return (
		// Fills the viewport like the WB page: see .olm-instrument[data-panel="cri"] in ui.css.
		<Page data-fit="">
			<MyHead />
			<Title>OLM - CRI</Title>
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
								<ChartBox>
									<CriChart cri={subject.cri} showAll={chartShowAll} />
								</ChartBox>
								<ChartBox>
									<CriBars cri={subject.cri} recall={recall} showAll={chartShowAll} />
								</ChartBox>
								{compact && (
									<CriTiles cri={subject.cri} recall={recall} reserve={recalled.length > 0} screen />
								)}
							</Carousel>
							<div className="olm-chart-panel">
								<Toggle size="small" led pressed={chartShowAll} onPressedChange={setChartShowAll}>
									R9–R14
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
