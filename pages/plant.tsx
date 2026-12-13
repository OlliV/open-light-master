import Carousel from 'components/Carousel';
import { Bar, makeChartTitle } from 'components/Chart';
import { graphHelp } from 'components/graphHelp';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, Page, Surface, TextField } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { fmt, fmtUnit } from 'lib/format';
import { type LM3Measurement, type RefMeasurement, useGlobalState, useMemoryRecall } from 'lib/global';
import { lm3Spd } from 'lib/lm3calc';
import { bandShares, dli, type PlantMetrics, plantBands, plantMetrics } from 'lib/plant';
import wavelengthToColor from 'lib/wl2rgb';
import wlMap from 'lib/wlmap';
import { useMemo, useState } from 'react';

const DEFAULT_PHOTOPERIOD = 16;

const wavelengths = wlMap((l) => l);
const [parFrom, parTo] = plantBands.par;
const inPar = (l: number) => l >= parFrom && l <= parTo;
/** each bin in its own colour inside PAR, grey outside it */
const binColors = wavelengths.map((l) => (inPar(l) ? wavelengthToColor(l)[0] : chartColors.card2));

/** The photon flux of the live light per 5 nm, in µmol m⁻² s⁻¹ nm⁻¹, PAR in colour. */
function PhotonSpectrum({ m }: { m: PlantMetrics }) {
	return (
		<Bar
			width={1}
			height={1}
			data={{
				labels: wavelengths,
				datasets: [
					{
						label: 'current',
						data: Array.from(m.photonSpd),
						backgroundColor: binColors,
						borderWidth: 0,
						barPercentage: 1,
						categoryPercentage: 1,
					},
				],
			}}
			options={{
				maintainAspectRatio: false,
				plugins: {
					title: makeChartTitle('Photon flux (µmol m⁻² s⁻¹ nm⁻¹)'),
					legend: { display: false },
					datalabels: { display: false },
				},
				scales: {
					x: {
						title: { display: true, text: 'nm' },
						ticks: {
							autoSkip: false,
							callback: (_v, i) => (wavelengths[i] % 50 === 0 ? wavelengths[i] : ''),
						},
					},
					y: { min: 0 },
				},
			}}
		/>
	);
}

type Shares = { name: string; shares: ReturnType<typeof bandShares> };

const bandLabels = ['Blue 400–500', 'Green 500–600', 'Red 600–700'];
const bandFill = [wavelengthToColor(450)[0], wavelengthToColor(540)[0], wavelengthToColor(650)[0]];
const shareArray = ({ blue, green, red }: Shares['shares']) => [blue, green, red];

/** Each band's share of PPFD, the live light filled, recalled readings as outlines. */
function BandShares({ live, recall }: { live: Shares['shares']; recall: Shares[] }) {
	return (
		<Bar
			width={1}
			height={1}
			data={{
				labels: bandLabels,
				datasets: [
					{
						label: 'current',
						data: shareArray(live),
						backgroundColor: bandFill,
						datalabels: {
							display: (c) => Number.isFinite(c.dataset.data[c.dataIndex] as number),
							anchor: 'end',
							align: 'end',
							color: chartColors.ink,
							formatter: (v: number) => `${v.toFixed(0)} %`,
						},
					},
					...recall.map((r) => ({
						label: r.name,
						data: shareArray(r.shares),
						borderWidth: 1,
						borderColor: chartColors.blue,
						backgroundColor: 'rgba(0,0,0,0)',
						datalabels: { display: false },
					})),
				],
			}}
			options={{
				maintainAspectRatio: false,
				plugins: {
					title: makeChartTitle('Share of PPFD (%)'),
					legend: { display: false },
				},
				scales: {
					y: { min: 0, max: 100 },
				},
			}}
		/>
	);
}

export default function Plant() {
	const [meas] = useGlobalState('res_lm_measurement');
	const recall = useMemoryRecall();
	const [hoursStr, setHoursStr] = useState(`${DEFAULT_PHOTOPERIOD}`);
	const hours = Number(hoursStr);
	const hoursValid = hoursStr.trim() !== '' && Number.isFinite(hours) && hours >= 0 && hours <= 24;

	const spd = lm3Spd(meas);
	const m = plantMetrics(spd, meas.Lux);
	const live = bandShares(spd);
	const recallShares = useMemo<Shares[]>(
		() =>
			recall
				.filter((r) => ['ref', 'LM3'].includes(r.type))
				.map(({ name, type, meas }) => ({
					name,
					shares: bandShares(type === 'ref' ? (meas as RefMeasurement).SPD : lm3Spd(meas as LM3Measurement)),
				})),
		[recall]
	);

	return (
		// Fills the viewport with the same panel layout as WB: readouts, square scope, controls.
		<Page data-fit="">
			<MyHead />
			<Title jp="植物育成">OLM - Plant</Title>
			<Surface pad={false} className="olm-instrument" data-panel="plant">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<TextField
							label="PPFD"
							readOnly
							value={fmt(m.ppfd, m.ppfd < 100 ? 1 : 0)}
							end="µmol/m²/s"
							helperText={
								Number.isFinite(m.parIrradiance) ? `PAR ${fmtUnit(m.parIrradiance, 'W/m²', 1)}` : ' '
							}
						/>
						<TextField
							label="DLI"
							readOnly
							value={hoursValid ? fmt(dli(m.ppfd, hours), 1) : fmt(NaN)}
							end="mol/m²/d"
							helperText={hoursValid ? `${hours} h a day` : ' '}
						/>
						<TextField
							label="B:R"
							readOnly
							value={fmt(m.blueRed, 2)}
							helperText={
								Number.isFinite(m.ppfdPerKlux) ? fmtUnit(m.ppfdPerKlux, 'µmol/s/m² per klx', 1) : ' '
							}
						/>
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<ChartBox exportName="Photon flux" help={graphHelp.plantPhotonSpd}>
									<PhotonSpectrum m={m} />
								</ChartBox>
								<ChartBox exportName="PPFD bands" help={graphHelp.plantBands}>
									<BandShares live={live} recall={recallShares} />
								</ChartBox>
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<TextField
							label="Photoperiod"
							value={hoursStr}
							onValueChange={setHoursStr}
							inputMode="decimal"
							end="h"
							error={!hoursValid}
							helperText={hoursValid ? undefined : '0–24 hours'}
						/>
						<Memory />
					</div>
				</div>
			</Surface>
		</Page>
	);
}
