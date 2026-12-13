import Carousel from 'components/Carousel';
import CCT from 'components/CCT';
import CIE1931 from 'components/CIE1931';
import Duv from 'components/Duv';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Tint, { tintText } from 'components/Tint';
import Title from 'components/Title';
import { Page, Surface } from 'components/ui';
import {
	CctDuvChart,
	ColourMatchChart,
	CorrectionChart,
	TrendChart,
	useWbHistory,
	type WbPoint,
} from 'components/WbCharts';
import { fmt } from 'lib/format';
import { useGlobalState, useMemoryRecall } from 'lib/global';

export default function Text() {
	const [meas] = useGlobalState('res_lm_measurement');
	const [tintScale] = useGlobalState('tintScale');
	const secondary: WbPoint[] = useMemoryRecall().map(({ name, meas }) => ({
		label: name,
		Ex: meas.Ex,
		Ey: meas.Ey,
		CCT: meas.CCT,
		Duv: meas.Duv,
	}));
	const live: WbPoint = { label: 'Live', Ex: meas.Ex, Ey: meas.Ey, CCT: meas.CCT, Duv: meas.Duv };
	const [history, clearHistory] = useWbHistory(live, meas);
	// as the readouts beside the scope show them; printed under every exported view
	const readings = `CCT ${fmt(meas.CCT)} K · Duv ${fmt(meas.Duv, 3)} · ${tintText(tintScale, meas)}`;
	const readingNotes = [readings, ...(Math.abs(meas.Duv) > 5e-2 ? ['Duv beyond ±0.05: CCT may not be valid'] : [])];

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
						<Tint meas={meas} />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Carousel>
								<CIE1931
									Ex={meas.Ex}
									Ey={meas.Ey}
									CCT={meas.CCT}
									Duv={meas.Duv}
									secondaryPoints={secondary}
									exportNotes={readingNotes}
								/>
								<CctDuvChart live={live} recalls={secondary} readings={readings} />
								<ColourMatchChart live={live} recalls={secondary} readings={readings} />
								<CorrectionChart live={live} readings={readings} />
								<TrendChart samples={history} onClear={clearHistory} readings={readings} />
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
