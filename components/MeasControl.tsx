import { IconButton } from 'components/ui';
import { useGlobalState } from 'lib/global';
import { CirclePause, CirclePlay } from 'lucide-react';

export default function MeasControl() {
	const [running, setRunning] = useGlobalState('running');
	const [lm3] = useGlobalState('lm3');
	const toggle = () => setRunning(!running);
	const isRunning = lm3 && running;

	return (
		<IconButton
			disabled={!lm3}
			onClick={toggle}
			label={isRunning ? 'Pause measurements' : 'Start measurements'}
			aria-pressed={!!isRunning}
		>
			{isRunning ? <CirclePause /> : <CirclePlay />}
		</IconButton>
	);
}
