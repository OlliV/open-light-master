import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { Page, Surface, Switch, TextField } from 'components/ui';
import { calcEV, calcFstop, calcShutter, closestAperture, closestShutter } from 'lib/exposure';
import { useGlobalState } from 'lib/global';
import { useCallback, useMemo, useState } from 'react';

const DEFAULT_ISO = 100;
const DEFAULT_SHUTTER = 1 / 100;
const DEFAULT_APERTURE = 4;

function formatShutter(shutter: number): string {
	const denom = 1 / closestShutter(shutter);
	return `${Number.isInteger(denom) ? denom : Number(denom.toPrecision(2))}`;
}

function formatAperture(fstop: number): string {
	const tradFstop = closestAperture(fstop);
	return tradFstop < 10 ? tradFstop.toFixed(1) : `${tradFstop}`;
}

export default function Exposure() {
	const [meas] = useGlobalState('res_lm_measurement');
	const [iso, setIso] = useState(DEFAULT_ISO);
	const [gain, setGain] = useState(0);
	const [auto, setAuto] = useState(0);
	const [[shutter, aperture], setParam] = useState([DEFAULT_SHUTTER, DEFAULT_APERTURE]);
	const [shutterStr, setShutterStr] = useState(() => formatShutter(DEFAULT_SHUTTER));
	const [apertureStr, setApertureStr] = useState(() => formatAperture(DEFAULT_APERTURE));
	const [invalid, setInvalid] = useState(0);
	const updateParam = useCallback(
		(newEv: number, newShutter: number, newAperture: number) => {
			if (auto === 0) {
				const autoShutter = calcShutter(newEv, newAperture);
				setParam([autoShutter, newAperture]);
				setShutterStr(formatShutter(autoShutter));
			} else {
				const autoAperture = calcFstop(newEv, newShutter);
				setParam([newShutter, autoAperture]);
				setApertureStr(formatAperture(autoAperture));
			}
		},
		[setParam, setShutterStr, setApertureStr, auto]
	);
	const ev = useMemo(() => {
		const ev = calcEV(meas.Lux, Number.isNaN(iso) ? DEFAULT_ISO : iso, gain);
		updateParam(ev, shutter, aperture);
		return ev;
	}, [updateParam, meas.Lux, iso, gain, shutter, aperture]);
	const updateExposure = (newShutter: number, newAperture: number) => {
		const newInvalid = (Number(Number.isNaN(newShutter)) & 1) | ((Number(Number.isNaN(newAperture)) & 1) << 1);
		setInvalid(newInvalid);
		updateParam(ev, newShutter, newAperture);
	};

	return (
		<Page>
			<MyHead />
			<Title>OLM - Exposure</Title>
			<Surface>
				<form noValidate autoComplete="off" onSubmit={(e) => e.preventDefault()}>
					<div>
						<TextField label="EV" readOnly value={`${Math.round(ev)}`} />
						<TextField
							label="ISO"
							required
							inputMode="numeric"
							error={Number.isNaN(iso)}
							defaultValue={`${iso}`}
							onValueChange={(v) => setIso(parseInt(v))}
						/>
						<TextField
							label="Gain"
							inputMode="decimal"
							error={Number.isNaN(gain)}
							defaultValue={`${gain}`}
							onValueChange={(v) => setGain(Number(v))}
						/>
					</div>
					<div style={{ margin: '8px' }}>
						<Switch
							label="Compute aperture instead of shutter"
							before="Shutter"
							after="Aperture"
							defaultChecked={false}
							onCheckedChange={(checked) => setAuto(Number(checked))}
						/>
					</div>
					<div>
						<TextField
							label="Shutter"
							start="1/"
							required
							inputMode="decimal"
							readOnly={auto === 0}
							error={!!(invalid & 1)}
							value={shutterStr}
							onValueChange={(v) => {
								setShutterStr(v);
								const num = 1 / Number(v);
								if (!Number.isNaN(num)) updateExposure(num, aperture);
							}}
						/>
						<TextField
							label="Aperture"
							start="f/"
							required
							inputMode="decimal"
							readOnly={auto === 1}
							error={!!(invalid & 2)}
							value={apertureStr}
							onValueChange={(v) => {
								setApertureStr(v);
								const num = Number(v);
								if (!Number.isNaN(num)) updateExposure(shutter, num);
							}}
						/>
					</div>
				</form>
			</Surface>
		</Page>
	);
}
