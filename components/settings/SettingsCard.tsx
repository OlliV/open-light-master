import { Button, ButtonRow, Heading, Surface } from 'components/ui';
import type { ReactNode } from 'react';

export function ActionButton({
	wait,
	onClick,
	disabled,
	children,
}: {
	wait?: boolean;
	onClick?: () => void;
	disabled?: boolean;
	children: ReactNode;
}) {
	return (
		<Button variant="primary" busy={wait} disabled={disabled} onClick={onClick}>
			{children}
		</Button>
	);
}

export function SettingsCard({
	icon,
	title,
	actions,
	children,
}: {
	icon: ReactNode;
	title: string;
	actions?: ReactNode;
	children: ReactNode;
}) {
	return (
		<Surface pad={false} className="olm-settings-card">
			<Heading icon={icon}>{title}</Heading>
			<div className="olm-settings-body">{children}</div>
			{actions && <ButtonRow>{actions}</ButtonRow>}
		</Surface>
	);
}
