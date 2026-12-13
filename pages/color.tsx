import { graphHelp } from 'components/graphHelp';
import MyHead from 'components/MyHead';
import Polar from 'components/Polar';
import Title from 'components/Title';
import { Exportable, Page, Surface, TextField } from 'components/ui';
import { LabHueSatChroma, XYZ2Lab, XYZnD65, xy2XYZ } from 'lib/CIEConv';
import { chartColors } from 'lib/chartTheme';
import { fmt } from 'lib/format';
import { useGlobalState } from 'lib/global';
import { Oklab2Oklch, XYZD65toOklab } from 'lib/Oklab';
import { normalize2 } from 'lib/vector';
import wl2rgb from 'lib/wl2rgb';

// TODO This is picking wrong colors most of the time
const wls = Object.freeze([0, 600, 570, 550, 500, 450, 650].map((wl, i, arr) => [i / arr.length, wl2rgb(wl)[0]]));

function borderColorSelector(context) {
	const ctx = context.chart.ctx;
	const gradient = ctx.createLinearGradient(0, 0, 0, 200);

	for (const v of wls) {
		gradient.addColorStop(...v);
	}

	return gradient;
}

export default function Text() {
	const [meas] = useGlobalState('res_lm_measurement');
	// It may seem like a good idea to put useMemo here but it actually
	// consumes 2x the time.
	const r = normalize2([meas.V1, meas.B1, meas.G1, meas.Y1, meas.O1, meas.R1]);
	const wls = {
		borderColor: borderColorSelector,
		backgroundColor: chartColors.liveFill,
		data: [
			{ r: r[5], angle: 0, label: '650 nm' },
			{ r: r[4], angle: 0.7803367085666647, label: '600 nm' },
			{ r: r[3], angle: 1.1704177963873974, label: '570 nm' },
			{ r: r[2], angle: 1.4250613342533702, label: '550 nm' },
			{ r: r[1], angle: 2.6939157004532475, label: '500 nm' },
			{ r: r[0], angle: 3.9013344769829246, label: '450 nm' },
			{ r: r[5], angle: 2 * Math.PI, label: '650 nm' },
		],
	};
	const [X, Y, Z] = xy2XYZ(meas.Ex, meas.Ey, meas.Lux);
	const Lab = XYZ2Lab(X, Y, Z, XYZnD65);
	const { hab: posHab, chroma, sat } = LabHueSatChroma(...Lab);
	const oklab = XYZD65toOklab(X, Y, Z);
	const [, okC, okH] = Oklab2Oklch(...XYZD65toOklab(X, Y, Z));

	return (
		// Fills the viewport like WB and CRI: the two groups of readouts move around the
		// round scope with the panel's aspect ratio (see .olm-instrument in ui.css).
		<Page data-fit="">
			<MyHead />
			<Title jp="色彩">OLM - Color</Title>
			<Surface pad={false} className="olm-instrument" data-panel="color">
				<div className="olm-instrument-grid">
					<div className="olm-instrument-readouts" data-group="lab">
						<TextField label="L*" readOnly value={fmt(Lab[0], 1)} />
						<TextField label="a*" readOnly value={fmt(Lab[1], 1)} />
						<TextField label="b*" readOnly value={fmt(Lab[2], 1)} />
					</div>
					<div className="olm-instrument-scope">
						<div className="olm-instrument-screen">
							<Exportable name="Hue vs Sat" help={graphHelp.hueSat}>
								<Polar
									title="Hue vs Sat"
									pointer={{
										borderColor: chartColors.ink,
										backgroundColor: `oklch(65% ${okC} ${(okH * 180) / Math.PI})`,
										r: sat,
										angle: okH,
									}}
									// @ts-expect-error
									datasets={[wls]}
								/>
							</Exportable>
						</div>
					</div>
					<div className="olm-instrument-readouts" data-group="hcs">
						<TextField label="Hue" readOnly value={fmt(posHab)} end="°" />
						<TextField label="Chroma" readOnly value={fmt(chroma)} />
						<TextField label="Sat" readOnly value={fmt(sat * 100)} end="%" />
					</div>
				</div>
			</Surface>
		</Page>
	);
}
