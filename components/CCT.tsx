import { TextField } from 'components/ui';
import { fmt } from 'lib/format';

export default function CCT({ value }: { value: number }) {
	return <TextField label="CCT" readOnly width="15ch" value={fmt(value)} end="K" />;
}
