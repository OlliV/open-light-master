import { Checkbox, TextField } from 'components/ui';
import { useGlobalState } from 'lib/global';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { SettingsCard } from './SettingsCard';

export default function Parameters() {
	const [hz, setHz] = useGlobalState('hz');
	const [avg, setAvg] = useGlobalState('avg');
	const [sfx, setSfx] = useGlobalState('sfx');
	// The fields below only take their starting text from hz and avg: show the saved values
	// by remounting them once the saved config has loaded.
	const [configLoaded] = useGlobalState('configLoaded');
	const [hzError, setHzError] = useState('');
	const [avgError, setAvgError] = useState('');

	return (
		<SettingsCard icon={<SlidersHorizontal />} title="Parameters">
			<TextField
				key={`hz-${configLoaded}`}
				error={!!hzError}
				label="Poll Hz"
				defaultValue={`${hz}`}
				helperText={hzError}
				inputMode="numeric"
				end="Hz"
				onValueChange={(v) => {
					const newHz = parseInt(v);
					if (Number.isNaN(newHz) || newHz <= 0 || newHz > 100) {
						setHzError('Incorrect entry.');
					} else {
						if (hzError) setHzError('');
						setHz(newHz);
					}
				}}
			/>
			<TextField
				key={`avg-${configLoaded}`}
				error={!!avgError}
				label="Avg Period"
				defaultValue={`${avg}`}
				helperText={avgError}
				inputMode="numeric"
				onValueChange={(v) => {
					const newAvg = parseInt(v);
					if (Number.isNaN(newAvg) || newAvg < 0 || newAvg > 300) {
						setAvgError('Incorrect entry.');
					} else {
						if (avgError) setAvgError('');
						setAvg(newAvg);
					}
				}}
			/>
			<ul className="olm-list">
				<li className="olm-list-item">
					<Checkbox id="sfx" checked={sfx} onCheckedChange={(v) => setSfx(v)} />
					<label className="eu-field-label" htmlFor="sfx">
						Sound Effects
					</label>
				</li>
			</ul>
		</SettingsCard>
	);
}
