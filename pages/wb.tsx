import CCT from 'components/CCT';
import CIE1931 from 'components/CIE1931';
import Duv from 'components/Duv';
import Memory from 'components/Memory';
import MyHead from 'components/MyHead';
import Tint from 'components/Tint';
import Title from 'components/Title';
import { Page, Spacer, Surface, Toolbar } from 'components/ui';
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
		<Page>
			<MyHead />
			<Title>OLM - WB</Title>
			<Surface>
				<Toolbar>
					<CCT value={meas.CCT} />
					<Duv value={meas.Duv} />
					<Tint value={meas.tint} />
					<Spacer />
					<Memory />
				</Toolbar>
				<CIE1931 Ex={meas.Ex} Ey={meas.Ey} CCT={meas.CCT} Duv={meas.Duv} secondaryPoints={secondary} />
			</Surface>
		</Page>
	);
}
