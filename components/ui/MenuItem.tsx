import Link from 'next/link';
import type { ReactNode } from 'react';
import { playSfx } from './controls';
import { Jp } from './Jp';

/** A tool card on the home menu: picking a tool is a choice, so it plays the select cue. */
export function MenuItem({
	href,
	icon,
	jp,
	children,
}: {
	href: string;
	icon: ReactNode;
	/** Japanese secondary label, EVA-UI style */
	jp?: string;
	children: ReactNode;
}) {
	return (
		<Link href={href} className="olm-menu-item" onClick={() => playSfx('select')}>
			{icon}
			<span className="olm-menu-label">
				{children}
				{jp && <Jp className="olm-menu-jp">{jp}</Jp>}
			</span>
		</Link>
	);
}
