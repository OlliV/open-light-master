import { TextField } from 'components/ui';
import { fmt } from 'lib/format';
import { useGlobalState } from 'lib/global';
import { tintFormat, tintOn } from 'lib/tint';

/** A light's tint, on the scale chosen in the settings. */
export default function Tint({ meas }: { meas: { tint: number; CCT: number; Duv: number } }) {
	const [scale] = useGlobalState('tintScale');
	const { digits, unit } = tintFormat[scale];
	return (
		<TextField
			label="Tint"
			readOnly
			width="10ch"
			value={fmt(tintOn(scale, meas), digits)}
			end={unit || undefined}
		/>
	);
}

/** "Tint 12", "Tint +0.25 G/M": a tint on the chosen scale for printed readings. */
export function tintText(scale: Parameters<typeof tintOn>[0], meas: { tint: number; CCT: number; Duv: number }) {
	const { digits, unit } = tintFormat[scale];
	return `Tint ${fmt(tintOn(scale, meas), digits)}${unit ? ` ${unit}` : ''}`;
}
