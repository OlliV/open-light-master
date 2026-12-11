import Link from 'next/link';
import type { ReactNode } from 'react';
import { playSfx } from './controls';

/** A tool card on the home menu: picking a tool is a choice, so it plays the select cue. */
export function MenuItem({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
	return (
		<Link href={href} className="olm-menu-item" onClick={() => playSfx('select')}>
			{icon}
			{children}
		</Link>
	);
}
