import { TextField } from 'components/ui';

export default function CCT({ value }: { value: number }) {
	return <TextField label="CCT" readOnly width="15ch" value={`${Math.round(value)}`} end="K" />;
}
