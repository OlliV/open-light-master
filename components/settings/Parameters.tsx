import { TextField } from 'components/ui';
import { useGlobalState } from 'lib/global';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { SettingsCard } from './SettingsCard';

export default function Parameters() {
	const [hz, setHz] = useGlobalState('hz');
	const [avg, setAvg] = useGlobalState('avg');
	const [hzError, setHzError] = useState('');
	const [avgError, setAvgError] = useState('');

	return (
		<SettingsCard icon={<SlidersHorizontal />} title="Parameters">
			<TextField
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
		</SettingsCard>
	);
}
