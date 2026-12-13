import { TextField } from 'components/ui';
import { fmt } from 'lib/format';

export default function Tint({ value }: { value: number }) {
	return <TextField label="Tint" readOnly width="10ch" value={fmt(value)} />;
}
