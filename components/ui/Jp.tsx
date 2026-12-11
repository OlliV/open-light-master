import { cx } from './layout';

/**
 * A Japanese secondary label in the manner of EVA-UI's *-jp labels: heavy mincho, muted and
 * condensed, beside the English one. It only restates the English label, so it's hidden from
 * screen readers; lang="ja" picks Japanese glyphs from the system's mincho.
 */
export function Jp({ className, children }: { className?: string; children: string }) {
	return (
		<span className={cx('olm-jp', className)} lang="ja" aria-hidden>
			{children}
		</span>
	);
}
