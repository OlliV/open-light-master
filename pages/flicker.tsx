import { Line } from 'components/Chart';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { ChartBox, IconButton, Overline, Page, Segmented, Stack, Surface } from 'components/ui';
import { chartColors } from 'lib/chartTheme';
import { calcFft } from 'lib/flicker';
import { useGlobalState } from 'lib/global';
import { RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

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
		<IconButton
			disabled={working}
			onClick={() => {
				setWorking(true);
				lm3.readFreq(0, n);
			}}
			label="Measure flicker"
		>
			<RefreshCw />
		</IconButton>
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

const FFT = ({ wave, freqDiv, setFc }: { wave: readonly number[]; freqDiv: number; setFc: (fc: number) => void }) => {
	const data: Float32Array = useMemo(() => calcFft(wave), [wave]);
	const unitMul = freqDiv > 26 ? 1 : 1 / 1000;
	useEffect(() => setFc((1e3 * data.indexOf(typedArrayMax(data.subarray(1)))) / freqDiv), [freqDiv, setFc, data]);

	return (
		<ChartBox>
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
		</ChartBox>
	);
};

function DataTable({ CCT, Lux, flickerIndex, fluDepth, fc }) {
	const cols = [
		['CCT', CCT],
		['Lux', Lux],
		['Flicker Index', flickerIndex],
		['Modulation Depth [%]', fluDepth],
		['fc [Hz]', fc],
	] as const;

	return (
		<div className="eu-table-wrap" style={{ marginTop: 12 }}>
			<table className="eu-table" style={{ minWidth: 300 }}>
				<thead>
					<tr>
						{cols.map(([name]) => (
							<th key={name} style={{ textAlign: 'right' }}>
								{name}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					<tr>
						{cols.map(([name, v]) => (
							<td
								key={name}
								className="eu-td-mono"
								style={{ textAlign: 'right', color: 'var(--olm-live)' }}
							>
								{Math.round(v)}
							</td>
						))}
					</tr>
				</tbody>
			</table>
		</div>
	);
}

export default function Flicker() {
	const [data] = useGlobalState('res_lm_freq');
	const [n, setN] = useState(146);
	const [fc, setFc] = useState(0);

	return (
		<Page>
			<MyHead />
			<Title>OLM - Flicker</Title>
			<Surface>
				<Stack direction="row" gap={16}>
					<Overline>Sampling</Overline>
					<SamplingControl onChange={setN} />
					<Control n={n} />
				</Stack>
			</Surface>
			<Surface>
				<FFT wave={data.wave} freqDiv={data.freqDiv} setFc={setFc} />
			</Surface>
			<DataTable
				CCT={data.CCT}
				Lux={data.Lux}
				flickerIndex={data.flickerIndex}
				fluDepth={data.fluDepth}
				fc={fc}
			/>
		</Page>
	);
}
