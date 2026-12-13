import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { DataGrid, type GridColumn, Page, Surface } from 'components/ui';
import { LabHueSatChroma, XYZ2Lab, XYZnD65, xy2XYZ } from 'lib/CIEConv';
import { calcCRI } from 'lib/cri';
import { DASH } from 'lib/format';
import { useGlobalState, useMemoryRecall } from 'lib/global';
import lm3CalcCRI, { lm3Spd } from 'lib/lm3calc';
import { type NonVisual, nonVisual } from 'lib/melanopic';
import { tintOn } from 'lib/tint';
import { type ReactNode, useEffect, useMemo, useState } from 'react';

const rowFormatter: { [key: string]: (value: never) => string } = {
	CCT: (value: number) => `${Math.round(value)} K`,
	'CCT [Mired]': (value: number) => `${Math.round(value)} MK⁻¹`,
	x: (value: number) => `${value.toFixed(4)}`,
	y: (value: number) => `${value.toFixed(4)}`,
	u: (value: number) => `${value.toFixed(4)}`,
	v: (value: number) => `${value.toFixed(4)}`,
	Duv: (value: number) => value.toFixed(3),
	Tint: (value: number) => value.toFixed(0),
	'Tint [G/M]': (value: number) => value.toFixed(2),
	'Tint [CC]': (value: number) => value.toFixed(1),
	Hue: (value: number) => `${value} deg`,
	Sat: (value: number) => `${(100 * value).toFixed(0)} %`,
	Illuminance: (value: number) => `${Math.round(value)} lx`,
	'Illuminance [fc]': (value: number) => `${Math.round(value)} ft⋅cd`,
	Ra: (value: number) => `${value.toFixed(0)}`,
	R0: (value: number) => `${value.toFixed(0)}`,
	R1: (value: number) => `${value.toFixed(0)}`,
	R2: (value: number) => `${value.toFixed(0)}`,
	R3: (value: number) => `${value.toFixed(0)}`,
	R4: (value: number) => `${value.toFixed(0)}`,
	R5: (value: number) => `${value.toFixed(0)}`,
	R6: (value: number) => `${value.toFixed(0)}`,
	R7: (value: number) => `${value.toFixed(0)}`,
	R8: (value: number) => `${value.toFixed(0)}`,
	R9: (value: number) => `${value.toFixed(0)}`,
	R10: (value: number) => `${value.toFixed(0)}`,
	R11: (value: number) => `${value.toFixed(0)}`,
	R12: (value: number) => `${value.toFixed(0)}`,
	R13: (value: number) => `${value.toFixed(0)}`,
	R14: (value: number) => `${value.toFixed(0)}`,
	'Melanopic EDI': (value: number) => `${Math.round(value)} lx`,
	EML: (value: number) => `${Math.round(value)}`,
	'Melanopic DER': (value: number) => value.toFixed(3),
	'Blue hazard E_B': (value: number) => `${value.toFixed(1)} mW/m²`,
	Temperature: (value: number) => `${value.toFixed(2)} °C`,
};

type Row = { id: number; name: string; value: number; [recall: `recall${number}`]: number };

// A value that can't be shown (no reading yet, the mired of 0 K) reads as a dash rather than NaN or "Infinity".
const formatValue = (value: unknown, { name }: Row) =>
	Number.isFinite(value as number) ? (rowFormatter[name] as (v: number) => string)(value as number) : DASH;

function DataArray({
	rows,
	pageSize = 5,
	defaultFilter,
	actions,
}: {
	rows: Row[];
	pageSize?: number | 'fit';
	defaultFilter?: string;
	actions?: ReactNode;
}) {
	const memoryRecall = useMemoryRecall();
	const [isClient, setIsClient] = useState(false);
	// Recalled items come from localStorage, which the server doesn't have.
	useEffect(() => {
		setIsClient(true);
	}, []);
	const recall = isClient ? memoryRecall : [];
	const columns: GridColumn<Row>[] = [
		{ field: 'name', headerName: 'Name' },
		{ field: 'value', headerName: 'Current', align: 'right', sortable: false, live: true, format: formatValue },
		...recall.map(
			(rvalue, i): GridColumn<Row> => ({
				field: `recall${i}`,
				headerName: `${rvalue.name}`,
				align: 'right',
				sortable: false,
				format: formatValue,
			})
		),
	];

	return (
		<DataGrid
			rows={rows}
			columns={columns}
			pageSize={pageSize}
			defaultFilter={defaultFilter}
			exportName="olm"
			actions={actions}
		/>
	);
}

function calcHueSat(x: number, y: number, Lux: number) {
	const [X, Y, Z] = xy2XYZ(x, y, Lux);
	const [L, a, b] = XYZ2Lab(X, Y, Z, XYZnD65);

	return LabHueSatChroma(L, a, b);
}

const KtoMK = (cct: number) => 1_000_000 / cct;
const Lux2fc = (lux: number) => lux * 0.09293680297;

/** The non-visual quantities of a measurement or a recalled one; reference SPDs carry a relative illuminance. */
function nonVisualOf(type: string, meas: { Lux: number }): NonVisual | undefined {
	// @ts-expect-error meas is LM3Measurement for 'LM3' and RefMeasurement for 'ref'
	if (type === 'LM3') return nonVisual(lm3Spd(meas), meas.Lux);
	// @ts-expect-error see above
	if (type === 'ref') return nonVisual(meas.SPD, meas.Lux);
	return undefined;
}

function makeRecallCols(cols: number[]) {
	return cols.reduce((prev, cur, i) => ((prev[`recall${i}`] = cur), prev), {});
}

export default function Text() {
	const [meas] = useGlobalState('res_lm_measurement');
	const recall = useMemoryRecall();
	const [tintScale] = useGlobalState('tintScale');
	const rows = useMemo(() => {
		const { hab: hue, sat } = calcHueSat(meas.Ex, meas.Ey, meas.Lux);
		const cri = lm3CalcCRI(meas);
		const recallCri = recall.map(({ type: t, meas: rMeas }) =>
			// @ts-expect-error
			t === 'LM3' ? lm3CalcCRI(rMeas) : t === 'ref' ? calcCRI(rMeas.CCT, rMeas.SPD) : null
		);
		const nv = nonVisualOf('LM3', meas);
		const recallNv = recall.map(({ type: t, meas: rMeas }) => nonVisualOf(t, rMeas));
		const array = [
			{ id: 0, name: 'CCT', value: meas.CCT, ...makeRecallCols(recall.map((item) => item.meas.CCT)) },
			{
				id: 0,
				name: 'CCT [Mired]',
				value: KtoMK(meas.CCT),
				...makeRecallCols(recall.map((item) => KtoMK(item.meas.CCT))),
			},
			{ id: 0, name: 'x', value: meas.Ex, ...makeRecallCols(recall.map((item) => item.meas.Ex)) },
			{ id: 0, name: 'y', value: meas.Ey, ...makeRecallCols(recall.map((item) => item.meas.Ey)) },
			{ id: 0, name: 'u', value: meas.Eu, ...makeRecallCols(recall.map((item) => item.meas.Eu)) },
			{ id: 0, name: 'v', value: meas.Ev, ...makeRecallCols(recall.map((item) => item.meas.Ev)) },
			{ id: 0, name: 'Duv', value: meas.Duv, ...makeRecallCols(recall.map((item) => item.meas.Duv)) },
			{
				id: 0,
				name: tintScale === 'fixture' ? 'Tint [G/M]' : tintScale === 'alexa' ? 'Tint [CC]' : 'Tint',
				value: tintOn(tintScale, meas),
				...makeRecallCols(recall.map((item) => tintOn(tintScale, item.meas))),
			},
			{
				id: 0,
				name: 'Hue',
				value: hue,
				...makeRecallCols(recall.map((item) => calcHueSat(item.meas.Ex, item.meas.Ey, item.meas.Lux).hab)),
			},
			{
				id: 0,
				name: 'Sat',
				value: sat,
				...makeRecallCols(recall.map((item) => calcHueSat(item.meas.Ex, item.meas.Ey, item.meas.Lux).sat)),
			},
			{ id: 0, name: 'Illuminance', value: meas.Lux, ...makeRecallCols(recall.map((item) => item.meas.Lux)) },
			{
				id: 0,
				name: 'Illuminance [fc]',
				value: Lux2fc(meas.Lux),
				...makeRecallCols(recall.map((item) => Lux2fc(item.meas.Lux))),
			},
			{
				id: 0,
				name: 'Ra',
				value: Math.round(cri.R[0]),
				...makeRecallCols(recall.map((_, i) => recallCri[i].R[0])),
			},
			...Array.from({ length: 14 }).map((_, i) => ({
				id: 0,
				name: `R${i + 1}`,
				value: Math.round(cri.R[i + 1]),
				...makeRecallCols(recallCri.map((cri) => cri.R[i + 1])),
			})),
			{
				id: 0,
				name: 'Melanopic EDI',
				value: nv?.edi.mel ?? Number.NaN,
				...makeRecallCols(recallNv.map((r) => r?.edi.mel)),
			},
			{ id: 0, name: 'EML', value: nv?.eml ?? Number.NaN, ...makeRecallCols(recallNv.map((r) => r?.eml)) },
			{
				id: 0,
				name: 'Melanopic DER',
				value: nv?.der.mel ?? Number.NaN,
				...makeRecallCols(recallNv.map((r) => r?.der.mel)),
			},
			{
				id: 0,
				name: 'Blue hazard E_B',
				value: nv ? nv.blueHazard * 1000 : Number.NaN,
				...makeRecallCols(recallNv.map((r) => r && r.blueHazard * 1000)),
			},
			{
				id: 0,
				name: 'Temperature',
				value: meas.temperature,
				// @ts-expect-error
				...makeRecallCols(recall.map((item) => item.meas?.temperature || 20)),
			},
		];
		for (let i = 0; i < array.length; i++) array[i].id = i;
		return array;
	}, [meas, recall, tintScale]);

	return (
		// Fills the viewport: the table shows as many rows per page as fit (DataGrid pageSize="fit").
		<Page data-fit="">
			<MyHead />
			<Title jp="測定値">OLM - Text</Title>
			<Surface pad={false} className="olm-text-panel">
				{/* Save/Recall share the grid's toolbar row, leaving the height to the rows */}
				<DataArray rows={rows} pageSize="fit" defaultFilter="CCT x y u v Illuminance Ra" actions={<Memory />} />
			</Surface>
		</Page>
	);
}
