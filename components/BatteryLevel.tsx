import { Battery, BatteryFull, BatteryLow, BatteryMedium, BatteryWarning, Plug } from 'lucide-react';

const size = 22;

export function BatteryLevel({ batteryLevel }: { batteryLevel: number }) {
	const label = batteryLevel < 0 ? 'Battery level unknown' : `Battery ${batteryLevel} %`;
	const Icon =
		batteryLevel < 0
			? Battery
			: batteryLevel < 20
				? BatteryWarning
				: batteryLevel < 50
					? BatteryLow
					: batteryLevel < 80
						? BatteryMedium
						: BatteryFull;

	return (
		<span className="olm-appbar-status" title={label} role="img" aria-label={label}>
			<Icon size={size} aria-hidden />
		</span>
	);
}

export function PowerAdapter() {
	return (
		<span className="olm-appbar-status" title="On external power" role="img" aria-label="On external power">
			<Plug size={size} aria-hidden />
		</span>
	);
}
