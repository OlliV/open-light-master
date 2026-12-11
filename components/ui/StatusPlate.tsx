import type { ReactNode } from 'react';

export type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';

/**
 * A state badge in the style of EVA-UI's status plate: an outlined plate coloured by its
 * tone; the alert tone fills it. Announces changes politely.
 */
export function StatusPlate({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
	return (
		<span className="olm-plate" data-tone={tone} role="status" aria-live="polite">
			{children}
		</span>
	);
}
