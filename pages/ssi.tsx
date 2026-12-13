import CCT from 'components/CCT';
import Duv from 'components/Duv';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Tint from 'components/Tint';
import Title from 'components/Title';
import { Page, Surface, TextField } from 'components/ui';
import { DASH } from 'lib/format';
import { useGlobalState, useMemoryRecall } from 'lib/global';
import { lm3NormSPD } from 'lib/lm3calc';
import { makeMatrix } from 'lib/matrix';
import { interpolateSPD } from 'lib/spd';
import { ssi } from 'lib/ssi';
import { normalize2 } from 'lib/vector';
import wlMap from 'lib/wlmap';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';

/**
 * The SSI of every spectrum against every other, as the panel's square screen: an N x N
 * grid whose cells are shaded by their value, with text that scales with the screen.
 * It stays a real table for screen readers; CSS lays it out as a grid.
 */
function Matrix({ head, m }: { head: string[]; m: number[][] }) {
	return (
		<table className="olm-ssi" style={{ '--n': head.length } as CSSProperties}>
			<thead>
				<tr>
					<th className="olm-ssi-corner">SSI</th>
					{/* the columns are numbered (names would not fit); the number matches its row */}
					{head.map((col, i) => (
						<th key={i} scope="col" title={col} data-live={i === 0 ? '' : undefined}>
							<span aria-hidden="true">{i + 1}</span>
							<span className="olm-sr">{col}</span>
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{m.map((row, i) => (
					<tr key={i}>
						<th scope="row" title={head[i]} data-live={i === 0 ? '' : undefined}>
							<span className="olm-ssi-idx" aria-hidden="true">
								{i + 1}
							</span>
							<span className="olm-ssi-name">{head[i]}</span>
						</th>
						{row.map((v, j) => (
							<td
								key={j}
								data-bloom="text"
								style={Number.isFinite(v) ? ({ '--v': v } as CSSProperties) : undefined}
							>
								{Number.isFinite(v) ? `${v}` : DASH}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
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
		// Fills the viewport with the same panel layout as WB: readouts, square screen, memory.
		<Page data-fit="">
			<MyHead />
			<Title jp="分光類似度">OLM - SSI</Title>
			<Surface pad={false} className="olm-instrument" data-panel="ssi">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<CCT value={meas.CCT} />
						<Duv value={meas.Duv} />
						<Tint value={meas.tint} />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Matrix head={isClient ? head : []} m={isClient ? SSImat : []} />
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
