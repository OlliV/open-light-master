import {
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxItemIndicator,
	ComboboxLabel,
	ComboboxList,
	ComboboxTrigger,
	Combobox as EvaCombobox,
} from '@ui-sdk/react/combobox';
import {
	DialogBackdrop,
	DialogContent,
	DialogDescription,
	DialogTitle,
	Dialog as EvaDialog,
} from '@ui-sdk/react/dialog';
import { InputGroup } from '@ui-sdk/react/input';
import { Popover as EvaPopover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { Check, ChevronDown, X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { IconButton, playSfx } from './controls';
import { cx } from './layout';

/**
 * EVA-UI Dialog: backdrop, framed content, title, optional description,
 * body and an action row (replaces MUI `Dialog` and `Modal`).
 */
export function Dialog({
	open,
	onOpenChange,
	title,
	description,
	actions,
	size,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
	size?: 'sm' | 'md';
	children?: ReactNode;
}) {
	return (
		<EvaDialog open={open} onOpenChange={onOpenChange}>
			<DialogBackdrop className="eu-dialog-backdrop" />
			<DialogContent className="eu-dialog" data-size={size}>
				<div className="eu-dialog-inner">
					<DialogTitle className="eu-dialog-title">{title}</DialogTitle>
					{description != null && (
						<DialogDescription className="eu-dialog-desc">{description}</DialogDescription>
					)}
					{children != null && <div className="olm-dialog-body">{children}</div>}
					{actions != null && <div className="eu-dialog-actions">{actions}</div>}
				</div>
			</DialogContent>
		</EvaDialog>
	);
}

/** EVA-UI Popover opened by an icon button. */
export function IconPopover({
	label,
	icon,
	badge,
	className,
	children,
}: {
	label: string;
	icon: ReactNode;
	badge?: number;
	className?: string;
	children: ReactNode;
}) {
	return (
		<EvaPopover>
			<PopoverTrigger className="olm-icon-btn" aria-label={label} title={label} onClick={() => playSfx('click')}>
				{icon}
				{badge ? <span className="olm-count">{badge}</span> : null}
			</PopoverTrigger>
			<PopoverContent className={cx('eu-popover', className)} side="bottom" align="end" sideOffset={8}>
				{children}
			</PopoverContent>
		</EvaPopover>
	);
}

/** EVA-UI Popover opened by a regular button. */
export function ButtonPopover({
	trigger,
	className,
	children,
}: {
	trigger: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	return (
		<EvaPopover>
			<PopoverTrigger className="eu-btn" data-variant="secondary" onClick={() => playSfx('click')}>
				{trigger}
			</PopoverTrigger>
			<PopoverContent className={cx('eu-popover', className)} side="bottom" align="end" sideOffset={8}>
				{children}
			</PopoverContent>
		</EvaPopover>
	);
}

export type Severity = 'error' | 'warning' | 'info' | 'success';

const severityVariant: Record<Severity, string> = {
	error: 'emergency',
	warning: 'warning',
	info: 'info',
	success: 'nominal',
};

/** EVA-UI Alert with an icon and an optional close button (replaces MUI `Alert`). */
export function Alert({
	severity,
	icon,
	onClose,
	children,
}: {
	severity: Severity;
	icon?: ReactNode;
	onClose?: () => void;
	children: ReactNode;
}) {
	return (
		<div
			className="eu-alert"
			data-variant={severityVariant[severity]}
			role={severity === 'error' ? 'alert' : 'status'}
		>
			<div className="eu-alert-rail" aria-hidden />
			<div className="eu-alert-body">
				<div className="olm-alert-head">
					{icon != null && <span className="olm-alert-icon">{icon}</span>}
					<p className="olm-alert-text">{children}</p>
					{onClose && (
						<IconButton label="Dismiss" size="small" className="olm-alert-close" onClick={onClose}>
							<X />
						</IconButton>
					)}
				</div>
			</div>
		</div>
	);
}

/**
 * Pick one option from a filtered list, built on the ui-sdk Combobox and
 * styled like an EVA-UI field (replaces MUI `Autocomplete`).
 */
export function Combobox<T>({
	label,
	options,
	getKey,
	getLabel,
	onSelect,
	width,
	placeholder,
	emptyText = 'No matches.',
}: {
	label: string;
	options: readonly T[];
	getKey: (option: T) => string;
	getLabel: (option: T) => string;
	onSelect: (option: T | undefined) => void;
	width?: ComponentProps<'div'>['style']['width'];
	placeholder?: string;
	emptyText?: string;
}) {
	const byKey = new Map(options.map((o) => [getKey(o), o]));

	return (
		<EvaCombobox
			onValueChange={(key: string | null) => {
				onSelect(key == null ? undefined : byKey.get(key));
				if (key != null) playSfx('select');
			}}
		>
			<div className="olm-field olm-combobox" style={{ width }}>
				<ComboboxLabel className="eu-field-label">{label}</ComboboxLabel>
				<InputGroup className="eu-input-group">
					<ComboboxInput className="eu-input" placeholder={placeholder} />
					<ComboboxTrigger className="olm-combo-trigger" aria-label={`Show ${label.toLowerCase()} options`}>
						<ChevronDown aria-hidden="true" />
					</ComboboxTrigger>
				</InputGroup>
			</div>
			<ComboboxContent className="olm-combo-content" sideOffset={4} align="start">
				<ComboboxEmpty className="olm-combo-empty">{emptyText}</ComboboxEmpty>
				<ComboboxList>
					{options.map((o) => (
						<ComboboxItem key={getKey(o)} value={getKey(o)} label={getLabel(o)} className="olm-combo-item">
							{getLabel(o)}
							<ComboboxItemIndicator>
								<Check aria-hidden="true" />
							</ComboboxItemIndicator>
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</EvaCombobox>
	);
}
