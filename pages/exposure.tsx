import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { Button, IconButton, Page, Segmented, Select, Surface, TextField } from 'components/ui';
import {
	calcEV,
	calcFstop,
	calcShutter,
	closestAperture,
	closestShutter,
	formatStops,
	stopsToDensity,
	stopsToFactor,
} from 'lib/exposure';
import { DASH } from 'lib/format';
import { useGlobalState } from 'lib/global';
import { Plus, X } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';

const DEFAULT_ISO = 100;
const DEFAULT_SHUTTER = 1 / 100;
const DEFAULT_APERTURE = 4;

/** Whole stops offered for a new filter; the fraction is picked separately. */
const WHOLE_STOP_OPTIONS = Array.from({ length: 11 }, (_, i) => ({ value: `${i}`, label: `${i}` }));
/** Fractions of a stop, in sixths (so thirds and halves can be stacked together). */
const FRACTION_OPTIONS = [
	{ value: '0', label: '+0' },
	{ value: '2', label: '+⅓' },
	{ value: '3', label: '+½' },
	{ value: '4', label: '+⅔' },
];

/** A filter in front of the lens: ND, colour correction or any other, it only takes away light. */
type LensFilter = { id: number; sixths: number };

function filterTitle(sixths: number): string {
	const factor = stopsToFactor(sixths);
	return `${formatStops(sixths)} stops · ND ${stopsToDensity(sixths).toFixed(2)} · ×${
		factor < 10 ? Number(factor.toFixed(2)) : Math.round(factor)
	}`;
}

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
	// the filter stack; the new filter's strength is picked as whole stops plus a fraction
	const [filters, setFilters] = useState<LensFilter[]>([]);
	const [newWhole, setNewWhole] = useState('1');
	const [newFrac, setNewFrac] = useState('0');
	const nextFilterId = useRef(0);
	const newSixths = Number(newWhole) * 6 + Number(newFrac);
	const filterSixths = filters.reduce((sum, f) => sum + f.sixths, 0);
	const updateParam = useCallback(
		(newEv: number, newShutter: number, newAperture: number) => {
			// nothing to compute before the first reading: keep the settings as they are
			if (!Number.isFinite(newEv)) return;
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
		// the filters take away light before it reaches the sensor: less EV to expose with
		const ev = calcEV(meas.Lux, Number.isNaN(iso) ? DEFAULT_ISO : iso, gain) - filterSixths / 6;
		updateParam(ev, shutter, aperture);
		return ev;
	}, [updateParam, meas.Lux, iso, gain, filterSixths, shutter, aperture]);
	const updateExposure = (newShutter: number, newAperture: number) => {
		const newInvalid = (Number(Number.isNaN(newShutter)) & 1) | ((Number(Number.isNaN(newAperture)) & 1) << 1);
		setInvalid(newInvalid);
		updateParam(ev, newShutter, newAperture);
	};

	// before the first reading EV is -Infinity, and so is whatever is computed from it
	const noReading = !Number.isFinite(ev);

	return (
		// A light meter: the EV, shutter and aperture display fills the panel, and the
		// settings sit below it (beside it in landscape), within thumb reach.
		<Page data-fit="">
			<MyHead />
			<Title jp="露出">OLM - Exposure</Title>
			<Surface pad={false} className="olm-instrument" data-panel="exposure">
				<form className="olm-exposure" noValidate autoComplete="off" onSubmit={(e) => e.preventDefault()}>
					<fieldset className="olm-exposure-meter" aria-label="Exposure">
						<TextField label="EV" readOnly value={noReading ? DASH : `${Math.round(ev)}`} />
						<TextField
							label="Shutter"
							start="1/"
							required
							inputMode="decimal"
							readOnly={auto === 0}
							error={!!(invalid & 1)}
							value={auto === 0 && noReading ? DASH : shutterStr}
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
							value={auto === 1 && noReading ? DASH : apertureStr}
							onValueChange={(v) => {
								setApertureStr(v);
								const num = Number(v);
								if (!Number.isNaN(num)) updateExposure(shutter, num);
							}}
						/>
					</fieldset>
					<div className="olm-exposure-controls">
						{/* like a camera's A and S modes: you set one, the meter computes the other */}
						<Segmented<'aperture' | 'shutter'>
							label="Priority"
							value={auto ? 'shutter' : 'aperture'}
							onValueChange={(v) => setAuto(v === 'shutter' ? 1 : 0)}
							options={[
								{
									value: 'aperture',
									label: (
										<>
											Aperture<span className="olm-seg-long"> priority</span>
										</>
									),
								},
								{
									value: 'shutter',
									label: (
										<>
											Shutter<span className="olm-seg-long"> priority</span>
										</>
									),
								},
							]}
						/>
						<TextField
							label="ISO"
							required
							inputMode="numeric"
							error={Number.isNaN(iso)}
							defaultValue={`${iso}`}
							onValueChange={(v) => setIso(parseInt(v, 10))}
						/>
						<TextField
							label="Gain"
							end="dB"
							inputMode="decimal"
							error={Number.isNaN(gain)}
							defaultValue={`${gain}`}
							onValueChange={(v) => setGain(Number(v))}
						/>
						<fieldset className="olm-exposure-filters" aria-label="Filters">
							<legend className="eu-field-label">
								Filters
								{filterSixths > 0 && (
									<span className="olm-exposure-filters-total" title={filterTitle(filterSixths)}>
										{' '}
										−{formatStops(filterSixths)} EV
									</span>
								)}
							</legend>
							<div className="olm-exposure-filter-add">
								<Select
									label="Stops"
									value={newWhole}
									onValueChange={setNewWhole}
									options={WHOLE_STOP_OPTIONS}
								/>
								<Select
									label="Fraction"
									value={newFrac}
									onValueChange={setNewFrac}
									options={FRACTION_OPTIONS}
								/>
								<IconButton
									label={`Add a ${formatStops(newSixths)}-stop filter`}
									disabled={newSixths === 0}
									sfx="confirm"
									onClick={() =>
										setFilters((fs) => [...fs, { id: nextFilterId.current++, sixths: newSixths }])
									}
								>
									<Plus aria-hidden />
								</IconButton>
							</div>
							{filters.length > 0 && (
								<ul className="olm-exposure-filter-list">
									{filters.map((f) => (
										<li key={f.id}>
											<Button
												icon={<X />}
												title={`${filterTitle(f.sixths)}: press to remove`}
												aria-label={`Remove the ${formatStops(f.sixths)}-stop filter`}
												onClick={() => setFilters((fs) => fs.filter((g) => g.id !== f.id))}
											>
												{formatStops(f.sixths)}
											</Button>
										</li>
									))}
								</ul>
							)}
						</fieldset>
					</div>
				</form>
			</Surface>
		</Page>
	);
}
