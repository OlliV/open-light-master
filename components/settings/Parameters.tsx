import { Select, Switch, TextField } from 'components/ui';
import { type GelBrand, gelBrands } from 'lib/gels';
import { useGlobalState } from 'lib/global';
import { type TintScale, tintScales } from 'lib/tint';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { SettingRow, SettingsCard } from './SettingsCard';

export default function Parameters() {
	const [hz, setHz] = useGlobalState('hz');
	const [avg, setAvg] = useGlobalState('avg');
	const [sfx, setSfx] = useGlobalState('sfx');
	const [gelBrand, setGelBrand] = useGlobalState('gelBrand');
	const [tintScale, setTintScale] = useGlobalState('tintScale');
	// The fields below only take their starting text from hz and avg: show the saved values
	// by remounting them once the saved config has loaded.
	const [configLoaded] = useGlobalState('configLoaded');
	const [hzError, setHzError] = useState('');
	const [avgError, setAvgError] = useState('');

	return (
		<SettingsCard index="02" icon={<SlidersHorizontal />} title="Parameters" jp="設定値">
			<SettingRow title="Poll rate" description={'LM3 readings per second, 1\u00a0to\u00a0100.'}>
				<TextField
					key={`hz-${configLoaded}`}
					error={!!hzError}
					label="Poll rate"
					defaultValue={`${hz}`}
					helperText={hzError}
					inputMode="numeric"
					end="Hz"
					onValueChange={(v) => {
						const newHz = parseInt(v, 10);
						if (Number.isNaN(newHz) || newHz <= 0 || newHz > 100) {
							setHzError('Enter 1–100.');
						} else {
							if (hzError) setHzError('');
							setHz(newHz);
						}
					}}
				/>
			</SettingRow>
			<SettingRow title="Averaging" description={'Smoothing time constant, 0\u00a0to\u00a0300\u00a0s.'}>
				<TextField
					key={`avg-${configLoaded}`}
					error={!!avgError}
					label="Averaging"
					defaultValue={`${avg}`}
					helperText={avgError}
					inputMode="numeric"
					end="s"
					onValueChange={(v) => {
						const newAvg = parseInt(v, 10);
						if (Number.isNaN(newAvg) || newAvg < 0 || newAvg > 300) {
							setAvgError('Enter 0–300.');
						} else {
							if (avgError) setAvgError('');
							setAvg(newAvg);
						}
					}}
				/>
			</SettingRow>
			<SettingRow title="Gels" description="Whose lighting gels the WB filter correction names.">
				<Select
					label="Gels"
					value={gelBrand}
					options={[...gelBrands]}
					onValueChange={(v) => setGelBrand(v as GelBrand)}
				/>
			</SettingRow>
			<SettingRow title="Tint" description="The green–magenta scale the Tint readouts show.">
				<Select
					label="Tint"
					value={tintScale}
					options={[...tintScales]}
					onValueChange={(v) => setTintScale(v as TintScale)}
				/>
			</SettingRow>
			<SettingRow title="Sound effects" description="Short interface cues.">
				<Switch label="Sound effects" checked={sfx} onCheckedChange={(v) => setSfx(v)} />
			</SettingRow>
		</SettingsCard>
	);
}
