import CCT from 'components/CCT';
import CIE1931 from 'components/CIE1931';
import Duv from 'components/Duv';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Tint from 'components/Tint';
import Title from 'components/Title';
import { Page, Surface } from 'components/ui';
import { useGlobalState, useMemoryRecall } from 'lib/global';

export default function Text() {
	const [meas] = useGlobalState('res_lm_measurement');
	const secondary = useMemoryRecall().map(({ name, meas }) => ({
		label: name,
		Ex: meas.Ex,
		Ey: meas.Ey,
		CCT: meas.CCT,
		Duv: meas.Duv,
	}));

	return (
		// Fills the viewport: the readouts and controls move around the square scope with the
		// panel's aspect ratio (see .olm-instrument in ui.css), so the page never needs to scroll.
		<Page data-fit="">
			<MyHead />
			<Title jp="色温度">OLM - WB</Title>
			<Surface pad={false} className="olm-instrument" data-panel="wb">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts">
						<CCT value={meas.CCT} />
						<Duv value={meas.Duv} />
						<Tint value={meas.tint} />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<CIE1931
								Ex={meas.Ex}
								Ey={meas.Ey}
								CCT={meas.CCT}
								Duv={meas.Duv}
								secondaryPoints={secondary}
								exportNotes={[
									// as the readouts beside the diagram show them
									`CCT ${Math.round(meas.CCT)} K · Duv ${meas.Duv.toFixed(3)} · Tint ${Math.round(meas.tint)}`,
									...(Math.abs(meas.Duv) > 5e-2 ? ['Duv beyond ±0.05: CCT may not be valid'] : []),
								]}
							/>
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
