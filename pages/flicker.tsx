import { Line } from 'components/Chart';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { Button, ChartBox, Page, Segmented, Stack, Surface, TextField } from 'components/ui';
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
		<Button
			variant="primary"
			aria-label="Measure flicker"
			disabled={working}
			onClick={() => {
				setWorking(true);
				lm3.readFreq(0, n);
			}}
		>
			<RefreshCw aria-hidden />
			<span className="olm-btn-text">Measure</span>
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
		</ChartBox>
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
							<FFT wave={data.wave} freqDiv={data.freqDiv} setFc={setFc} />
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
