import Carousel from 'components/Carousel';
import { Bar, makeChartTitle, Scatter } from 'components/Chart';
import { graphHelp } from 'components/graphHelp';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, Page, Surface, TextField } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { fmt } from 'lib/format';
import { type LM3Measurement, type RefMeasurement, useGlobalState, useMemoryRecall } from 'lib/global';
import { lm3NormSPD } from 'lib/lm3calc';
import { interpolateSPD, type SPD } from 'lib/spd';
import { normalize2 } from 'lib/vector';
import wavelengthToColor from 'lib/wl2rgb';
import wlMap from 'lib/wlmap';
import { useMemo } from 'react';

type RecallData = {
	name: string;
	norm: SPD;
	scatter: Array<{ x: number; y: number }>;
};

function refToRecallData(name: string, meas: RefMeasurement): RecallData {
	const normBars = normalize2([
		meas.SPD[14], // 450 nm
		meas.SPD[24], // 500 nm
		meas.SPD[34], // 550 nm
		meas.SPD[38], // 570 nm
		meas.SPD[44], // 600 nm
		meas.SPD[54], // 650 nm
	]);
	const normScatter = normalize2(meas.SPD);

	return {
		name,
		norm: wlMap((l, i) => ({ l, v: normBars[i] }), 5),
		scatter: wlMap((l, i) => ({ x: l, y: normScatter[i] }), 5),
	};
}

function lm3ToRecallData(name: string, meas: LM3Measurement) {
	const norm = lm3NormSPD(meas);

	return {
		name,
		norm,
		scatter: interpolateSPD2Chart(norm),
	};
}

const measToRecallData = Object.freeze({
	ref: refToRecallData,
	LM3: lm3ToRecallData,
});

const barDataLabels = Object.freeze(['450 nm', '500 nm', '550 nm', '570 nm', '600 nm', '650 nm']);

function spd2bar(spd: Readonly<SPD>) {
	return spd.map(({ v }) => v);
}

function spd2color(spd: Readonly<SPD>) {
	return spd.map(({ l }) => wavelengthToColor(l)[0]);
}

function SpectrumBar({ data, recallData }: { data: Readonly<SPD>; recallData: RecallData[] }) {
	return (
		<Bar
			width={1}
			height={1}
			data={{
				// @ts-expect-error
				labels: barDataLabels,
				datasets: [
					...recallData.map((e) => ({
						label: e.name,
						data: spd2bar(e.norm),
						borderWidth: 1,
						borderColor: chartColors.ink,
						backgroundColor: 'rgba(0,0,0,0)',
					})),
					{
						label: 'current',
						data: spd2bar(data),
						backgroundColor: spd2color(data),
					},
				],
			}}
			options={{
				maintainAspectRatio: false,
				plugins: {
					title: makeChartTitle('Measured SPD'),
					legend: {
						display: false,
					},
					datalabels: { display: false },
				},
				scales: {
					x: {
						stacked: true,
					},
					y: {
						min: 0,
						max: 1,
						stacked: false,
					},
				},
			}}
		/>
	);
}

function SpectrumScatter({ data, recallData }: { data: Array<{ x: number; y: number }>; recallData: RecallData[] }) {
	return (
		<Scatter
			data={{
				datasets: [
					{
						label: 'current',
						borderColor: chartColors.live,
						backgroundColor: chartColors.live,
						data: data,
					},
					...recallData.map((m) => ({
						label: m.name,
						borderColor: chartColors.blue,
						backgroundColor: chartColors.blue,
						data: m.scatter,
					})),
				],
			}}
			options={{
				maintainAspectRatio: false,
				plugins: {
					title: makeChartTitle('Interpolated SPD'),
					legend: {
						display: false,
					},
					datalabels: { display: false },
				},
				scales: {
					x: {
						min: 380,
						max: 780,
					},
					y: {
						min: 0,
					},
				},
				showLine: true,
				elements: {
					point: {
						pointStyle: false,
					},
				},
			}}
		/>
	);
}

function interpolateSPD2Chart(data: Readonly<SPD>) {
	return interpolateSPD(data).map(({ l, v }) => ({ x: l, y: v }));
}

export default function Spectrum() {
	const [meas] = useGlobalState('res_lm_measurement');
	const recall = useMemoryRecall();
	const norm = lm3NormSPD(meas);
	const scatter = interpolateSPD2Chart(norm);
	const recallData = useMemo<RecallData[]>(
		() =>
			recall
				.filter((m) => ['ref', 'LM3'].includes(m.type))
				.map(({ name, type, meas }): RecallData => measToRecallData[type](name, meas)),
		[recall]
	);

	return (
		// Fills the viewport with the same panel layout as WB: readout, square scope, memory.
		<Page data-fit="">
			<MyHead />
			<Title jp="分光分布">OLM - Spectrum</Title>
			<Surface pad={false} className="olm-instrument" data-panel="spectrum">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<TextField label="Illuminance" readOnly value={fmt(meas.Lux)} end="lx" />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<ChartBox exportName="Measured SPD" help={graphHelp.measuredSpd}>
									<SpectrumBar data={norm} recallData={recallData} />
								</ChartBox>
								<ChartBox exportName="Interpolated SPD" help={graphHelp.interpolatedSpd}>
									<SpectrumScatter data={scatter} recallData={recallData} />
								</ChartBox>
							</Carousel>
						</div>
					</div>
					<div className="olm-instrument-controls">
						<Memory />
					</div>
				</div>
			</Surface>
		</Page>
	);
}
