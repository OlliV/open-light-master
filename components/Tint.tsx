import { TextField } from 'components/ui';

export default function Tint({ value }: { value: number }) {
	return <TextField label="Tint" readOnly width="10ch" value={`${Math.round(value)}`} />;
}
