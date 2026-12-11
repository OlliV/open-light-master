import type { ReactNode } from 'react';
import { Jp } from './Jp';

export type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';

/**
 * A state badge in the style of EVA-UI's status plate: an outlined plate coloured by its
 * tone; the alert tone fills it. Announces changes politely.
 */
export function StatusPlate({
	tone = 'neutral',
	jp,
	children,
}: {
	tone?: StatusTone;
	/** Japanese state word after the English one, as on EVA-UI's plates */
	jp?: string;
	children: ReactNode;
}) {
	return (
		<span className="olm-plate" data-tone={tone} role="status" aria-live="polite">
			{children}
			{jp && <Jp className="olm-plate-jp">{jp}</Jp>}
		</span>
	);
}
