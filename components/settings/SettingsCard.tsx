import { Button, Jp } from 'components/ui';
import { type ReactNode, useId } from 'react';

export function ActionButton({
	wait,
	onClick,
	disabled,
	variant = 'primary',
	children,
}: {
	wait?: boolean;
	onClick?: () => void;
	disabled?: boolean;
	variant?: 'primary' | 'secondary';
	children: ReactNode;
}) {
	return (
		<Button variant={variant} busy={wait} disabled={disabled} onClick={onClick}>
			{children}
		</Button>
	);
}

/**
 * One section of the settings page, in the manner of an EVA-UI dashboard card: a numbered
 * head with a tracked title, a body that takes the free height, and an action bar.
 */
export function SettingsCard({
	index,
	icon,
	title,
	jp,
	meta,
	actions,
	children,
}: {
	/** section number shown before the title, e.g. "01" */
	index: string;
	icon: ReactNode;
	title: string;
	/** Japanese secondary title, EVA-UI style */
	jp?: string;
	/** short status text on the right of the head */
	meta?: ReactNode;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const titleId = useId();

	return (
		<section className="olm-settings-card" aria-labelledby={titleId}>
			<header className="olm-settings-head">
				<span className="olm-settings-index" aria-hidden>
					{index}
				</span>
				<h2 id={titleId} className="olm-settings-title">
					{icon}
					{title}
					{jp && <Jp className="olm-settings-jp">{jp}</Jp>}
				</h2>
				{meta != null && <span className="olm-settings-meta">{meta}</span>}
			</header>
			<div className="olm-settings-body">{children}</div>
			{actions && <div className="olm-settings-actions">{actions}</div>}
		</section>
	);
}

/**
 * A setting: its name and a short explanation on the left, the control on the right.
 * The control carries the accessible name, so the visible name here is hidden from it.
 */
export function SettingRow({
	title,
	description,
	children,
}: {
	title: string;
	description?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="olm-setting-row">
			<div className="olm-setting-text">
				<span className="olm-setting-title" aria-hidden>
					{title}
				</span>
				{description != null && <span className="olm-setting-desc">{description}</span>}
			</div>
			<div className="olm-setting-control">{children}</div>
		</div>
	);
}

/** A key and its value on one line, like EVA-UI's key/value rows. */
export function KeyValue({ k, children }: { k: string; children: ReactNode }) {
	return (
		<div className="olm-kv">
			<dt>{k}</dt>
			<dd>{children}</dd>
		</div>
	);
}
