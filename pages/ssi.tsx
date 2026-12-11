import CCT from 'components/CCT';
import Duv from 'components/Duv';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { Page, Spacer, Surface, TextField, Toolbar } from 'components/ui';
import { useGlobalState, useMemoryRecall } from 'lib/global';
import { lm3NormSPD } from 'lib/lm3calc';
import { makeMatrix } from 'lib/matrix';
import { interpolateSPD } from 'lib/spd';
import { ssi } from 'lib/ssi';
import { normalize2 } from 'lib/vector';
import wlMap from 'lib/wlmap';
import { useEffect, useMemo, useState } from 'react';

function Matrix({ head, m }: { head: string[]; m: number[][] }) {
	return (
		<div className="eu-table-wrap olm-matrix" style={{ marginTop: 12 }}>
			<table className="eu-table">
				<thead>
					<tr>
						<th />
						{head.map((col, i) => (
							<th key={i}>{col}</th>
						))}
					</tr>
				</thead>
				<tbody>
					{m.map((row, i) => (
						<tr key={i}>
							<th scope="row">{head[i]}</th>
							{row.map((col, j) => (
								<td key={j} className="eu-td-mono">{`${col}`}</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export default function Text() {
	const [isClient, setIsClient] = useState(false);
	const [meas] = useGlobalState('res_lm_measurement');
	const measSpd = interpolateSPD(lm3NormSPD(meas));
	const recall = useMemoryRecall();
	const recallSpd = useMemo<{ name: string; spd: readonly { l: number; v: number }[] }[]>(() => {
		return recall
			.filter((m) => ['ref', 'LM3'].includes(m.type))
			.map(({ name, type, meas }) => {
				if (type === 'ref') {
					// @ts-expect-error
					const norm = normalize2(meas.SPD);
					const lv = wlMap((l, i) => ({ l, v: norm[i] }));

					return { name, spd: lv };
				} else if (type === 'LM3') {
					// @ts-expect-error
					return { name, spd: lm3NormSPD(meas) };
				}
			});
	}, [recall]);
	const [head, SSImat] = useMemo<[string[], number[][]]>(() => {
		const allSpd = [{ name: 'current', spd: measSpd }, ...recallSpd];
		const mat = makeMatrix(allSpd.length, allSpd.length);

		for (let i = 0; i < mat.length; i++) {
			for (let j = 0; j < mat.length; j++) {
				mat[i][j] = ssi(allSpd[i].spd, allSpd[j].spd);
			}
		}

		return [allSpd.map((m) => m.name), mat];
	}, [measSpd, recallSpd]);
	useEffect(() => {
		setIsClient(true);
	}, []);

	return (
		<Page>
			<MyHead />
			<Title>OLM - SSI</Title>
			<Surface>
				<Toolbar>
					<CCT value={meas.CCT} />
					<Duv value={meas.Duv} />
					<TextField label="Tint" readOnly width="10ch" value={`${Math.round(meas.tint)}`} />
					<Spacer />
					<Memory />
				</Toolbar>
				<Matrix head={isClient ? head : []} m={isClient ? SSImat : [[]]} />
			</Surface>
		</Page>
	);
}
