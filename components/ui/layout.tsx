import type { ComponentProps, CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { Exportable } from './GraphExport';
import type { GraphHelpEntry } from './GraphHelp';

function cx(...names: (string | false | null | undefined)[]) {
	return names.filter(Boolean).join(' ');
}

/** The centred page column (replaces MUI `Container maxWidth="md"`). */
export function Page({ children, className, ...props }: HTMLAttributes<HTMLElement>) {
	return (
		<main className={cx('olm-page', className)} {...props}>
			{children}
		</main>
	);
}

/** A card surface in the active EVA theme (replaces MUI `Paper`/`Card`). */
export function Surface({ pad = true, className, children, ...props }: ComponentProps<'section'> & { pad?: boolean }) {
	return (
		<section className={cx('olm-surface', className)} data-pad={pad} {...props}>
			{children}
		</section>
	);
}

/** A flex row or column with a gap in pixels (replaces MUI `Stack`). */
export function Stack({
	direction = 'column',
	gap = 8,
	align,
	justify,
	style,
	className,
	children,
	...props
}: HTMLAttributes<HTMLDivElement> & {
	direction?: 'row' | 'column';
	gap?: number;
	align?: CSSProperties['alignItems'];
	justify?: CSSProperties['justifyContent'];
}) {
	return (
		<div
			className={cx(direction === 'row' ? 'olm-row' : 'olm-col', className)}
			style={{ gap, alignItems: align, justifyContent: justify, ...style }}
			{...props}
		>
			{children}
		</div>
	);
}

/** A toolbar row whose `Spacer` pushes the following items to the end. */
export function Toolbar({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
	return (
		<div className={cx('olm-toolbar', className)} {...props}>
			{children}
		</div>
	);
}

export function Spacer() {
	return <div className="olm-spacer" />;
}

export function Heading({
	icon,
	as: Tag = 'h2',
	children,
}: {
	icon?: ReactNode;
	as?: 'h1' | 'h2' | 'h3';
	children: ReactNode;
}) {
	return (
		<Tag className="olm-heading">
			{icon}
			{children}
		</Tag>
	);
}

export function Text({ muted, children, ...props }: HTMLAttributes<HTMLParagraphElement> & { muted?: boolean }) {
	return (
		<p className={muted ? 'olm-muted' : 'olm-text'} {...props}>
			{children}
		</p>
	);
}

export function Overline({ children }: { children: ReactNode }) {
	return <span className="olm-overline">{children}</span>;
}

/**
 * Sizes a Chart.js chart (the canvases mark themselves as bloom sources in components/Chart).
 * With `exportName`, the chart gets a button to save it as a black-and-white JPEG, with
 * `exportNotes` printed under it.
 */
export function ChartBox({
	height,
	maxWidth,
	minWidth,
	exportName,
	exportNotes,
	help,
	children,
}: {
	height?: CSSProperties['height'];
	maxWidth?: CSSProperties['maxWidth'];
	minWidth?: CSSProperties['minWidth'];
	exportName?: string;
	exportNotes?: readonly string[];
	/** what the graph is for: adds a help button beside the save button */
	help?: GraphHelpEntry;
	children: ReactNode;
}) {
	return (
		<div className="olm-chart" style={{ height, maxWidth, minWidth, marginInline: maxWidth ? 'auto' : undefined }}>
			{exportName ? (
				<Exportable name={exportName} notes={exportNotes} help={help}>
					{children}
				</Exportable>
			) : (
				children
			)}
		</div>
	);
}

export { cx };
