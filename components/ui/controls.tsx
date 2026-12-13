import { Button as EvaButton } from '@ui-sdk/react/button';
import { CheckboxIndicator, Checkbox as EvaCheckbox } from '@ui-sdk/react/checkbox';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field';
import { Input, InputGroup } from '@ui-sdk/react/input';
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import {
	Select as EvaSelect,
	SelectContent,
	SelectItem,
	SelectItemIndicator,
	SelectItemText,
	SelectList,
	SelectTrigger,
	SelectValue,
} from '@ui-sdk/react/select';
import { Switch as EvaSwitch, SwitchThumb } from '@ui-sdk/react/switch';
import { Toggle as EvaToggle } from '@ui-sdk/react/toggle';
import { playSfx } from 'components/evangelion/sfx';
import { ChevronDown } from 'lucide-react';
import type { ComponentProps, CSSProperties, MouseEvent, ReactNode } from 'react';
import { cx } from './layout';

export type ButtonVariant = 'primary' | 'secondary' | 'nominal' | 'emergency' | 'monolith';

/**
 * EVA-UI sound cues, by purpose: `click` a press, `select` a choice changes, `confirm` an
 * action completes, `cut` a hard state change such as a toggle, `alert` an alarm raises.
 * They play only while the SFX setting is on.
 */
export type Sfx = Parameters<typeof playSfx>[0];
export { playSfx };

/** Wrap a handler so it also plays a cue; `false` keeps the control silent. */
function withSfx<A extends unknown[]>(sfx: Sfx | false, handler?: (...args: A) => void) {
	return (...args: A) => {
		handler?.(...args);
		// after the handler, so turning the SFX setting on is heard and turning it off is not
		if (sfx) playSfx(sfx);
	};
}

/** EVA-UI Button. `busy` shows a spinner and blocks presses. */
export function Button({
	variant = 'secondary',
	busy,
	disabled,
	sfx = 'click',
	icon,
	onClick,
	children,
	...props
}: Omit<ComponentProps<typeof EvaButton>, 'className' | 'children'> & {
	variant?: ButtonVariant;
	busy?: boolean;
	/** Cue on press: `confirm` for a button that completes an action. */
	sfx?: Sfx | false;
	/** A leading icon, sized to the label and centred on its capitals. */
	icon?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<EvaButton
			className="eu-btn"
			data-variant={variant}
			data-busy={busy ? 'true' : undefined}
			data-icon={icon ? '' : undefined}
			disabled={disabled || busy}
			onClick={withSfx(sfx, onClick)}
			{...props}
		>
			{icon && (
				<span className="olm-btn-icon" aria-hidden>
					{icon}
				</span>
			)}
			{children != null && <span className="olm-btn-label">{children}</span>}
			{busy && <Spinner />}
		</EvaButton>
	);
}

/**
 * A small momentary button in the style of the small Toggle: a front-panel key beside a screen,
 * such as a spectrum marker's Peak search.
 */
export function PanelButton({
	disabled,
	title,
	onClick,
	children,
}: {
	disabled?: boolean;
	title?: string;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<EvaButton
			className="eu-toggle olm-toggle"
			data-size="small"
			disabled={disabled}
			title={title}
			onClick={withSfx('click', onClick)}
		>
			{children}
		</EvaButton>
	);
}

export function ButtonRow({ children }: { children: ReactNode }) {
	return <div className="olm-btn-row">{children}</div>;
}

/** A square, borderless button holding one icon. */
export function IconButton({
	label,
	size = 'medium',
	className,
	sfx = 'click',
	onClick,
	children,
	...props
}: Omit<ComponentProps<typeof EvaButton>, 'aria-label' | 'className'> & {
	label: string;
	size?: 'small' | 'medium';
	className?: string;
	/** Cue on press. */
	sfx?: Sfx | false;
}) {
	return (
		<EvaButton
			className={cx('olm-icon-btn', className)}
			data-size={size}
			aria-label={label}
			title={label}
			onClick={withSfx(sfx, onClick)}
			{...props}
		>
			{children}
		</EvaButton>
	);
}

export function Spinner({ label = 'Working' }: { label?: string }) {
	return <span className="olm-spinner" role="progressbar" aria-label={label} />;
}

/**
 * A labelled text field: EVA-UI Field + Input with optional text before and
 * after the value (replaces MUI `TextField` + `InputAdornment`).
 *
 * `readOnly` turns it into a readout of a live value, drawn in the data
 * colour and marked as a bloom source for the WebGPU layer.
 */
export function TextField({
	label,
	value,
	defaultValue,
	onValueChange,
	start,
	end,
	helperText,
	error,
	disabled,
	readOnly,
	required,
	width,
	placeholder,
	inputMode,
	style,
}: {
	label: string;
	value?: string;
	defaultValue?: string;
	onValueChange?: (value: string) => void;
	start?: ReactNode;
	end?: ReactNode;
	helperText?: ReactNode;
	error?: boolean;
	disabled?: boolean;
	readOnly?: boolean;
	required?: boolean;
	/** CSS width, e.g. '15ch'. */
	width?: CSSProperties['width'];
	placeholder?: string;
	inputMode?: ComponentProps<'input'>['inputMode'];
	style?: CSSProperties;
}) {
	return (
		<Field
			className="olm-field"
			disabled={disabled}
			invalid={error ? true : undefined}
			data-readout={readOnly ? '' : undefined}
			data-disabled={disabled ? '' : undefined}
			data-invalid={error ? '' : undefined}
			style={{ width, ...style }}
		>
			<FieldLabel className="eu-field-label" data-required={required ? '' : undefined}>
				{label}
			</FieldLabel>
			<InputGroup className="eu-input-group">
				{start != null && <span className="olm-adorn">{start}</span>}
				<Input
					className="eu-input"
					value={value}
					defaultValue={defaultValue}
					onValueChange={onValueChange ? (v) => onValueChange(v) : undefined}
					readOnly={readOnly}
					required={required}
					placeholder={placeholder}
					inputMode={inputMode}
					autoComplete="off"
					data-bloom={readOnly ? 'text' : undefined}
				/>
				{end != null && <span className="olm-adorn">{end}</span>}
			</InputGroup>
			{helperText !== undefined && (
				<FieldDescription className="olm-helper" aria-live="polite">
					{helperText}
				</FieldDescription>
			)}
		</Field>
	);
}

/** EVA-UI Switch with optional text before and after it. */
export function Switch({
	checked,
	defaultChecked,
	onCheckedChange,
	before,
	after,
	label,
}: {
	checked?: boolean;
	defaultChecked?: boolean;
	onCheckedChange?: (checked: boolean) => void;
	before?: ReactNode;
	after?: ReactNode;
	/** Accessible name when the visible text does not describe the switch. */
	label?: string;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the Switch inside renders the control
		<label className="olm-switch-label">
			{before != null && <span>{before}</span>}
			<EvaSwitch
				className="eu-switch"
				checked={checked}
				defaultChecked={defaultChecked}
				onCheckedChange={withSfx('cut', (v: boolean) => onCheckedChange?.(v))}
				aria-label={label}
			>
				<SwitchThumb className="eu-switch-thumb" />
			</EvaSwitch>
			{after != null && <span>{after}</span>}
		</label>
	);
}

/** EVA-UI Checkbox (the box only; put it in a label or name it). */
export function Checkbox({
	checked,
	onCheckedChange,
	id,
	...aria
}: {
	checked?: boolean;
	onCheckedChange?: (checked: boolean) => void;
	id?: string;
	'aria-label'?: string;
	'aria-labelledby'?: string;
}) {
	return (
		<EvaCheckbox
			id={id}
			className="eu-check-box"
			checked={checked ?? false}
			onCheckedChange={withSfx('cut', (v: boolean | 'indeterminate') => onCheckedChange?.(v === true))}
			{...aria}
		>
			<CheckboxIndicator className="eu-check-ind">■</CheckboxIndicator>
		</EvaCheckbox>
	);
}

/** EVA-UI Segmented Control for a small set of exclusive choices. */
export function Segmented<T extends string>({
	value,
	onValueChange,
	options,
	label,
}: {
	value: T;
	onValueChange: (value: T) => void;
	options: { value: T; label: ReactNode }[];
	label: string;
}) {
	return (
		<SegmentedControl
			className="eu-seg"
			value={value}
			onValueChange={(v: string | null) => v != null && withSfx('select', onValueChange)(v as T)}
			aria-label={label}
		>
			{options.map((o) => (
				<SegmentedControlItem key={o.value} value={o.value} className="eu-seg-item">
					{o.label}
				</SegmentedControlItem>
			))}
		</SegmentedControl>
	);
}

/** EVA-UI Select: one value from a popup list, labelled like a text field. */
export function Select({
	label,
	value,
	onValueChange,
	options,
	width,
	disabled,
}: {
	label: string;
	value: string | undefined;
	onValueChange: (value: string) => void;
	options: { value: string; label: string }[];
	width?: CSSProperties['width'];
	disabled?: boolean;
}) {
	return (
		<Field className="olm-field olm-select" disabled={disabled} style={{ width }}>
			<FieldLabel className="eu-field-label">{label}</FieldLabel>
			<EvaSelect
				items={options}
				value={value ?? null}
				onValueChange={(v: string | null) => v != null && withSfx('select', onValueChange)(v)}
			>
				<SelectTrigger className="eu-select-trigger">
					<SelectValue />
					<ChevronDown aria-hidden />
				</SelectTrigger>
				<SelectContent className="eu-select-content" sideOffset={4}>
					<SelectList className="eu-select-list">
						{options.map((o) => (
							<SelectItem key={o.value} value={o.value} className="eu-select-item">
								<SelectItemIndicator className="eu-select-ind">■</SelectItemIndicator>
								<SelectItemText>{o.label}</SelectItemText>
							</SelectItem>
						))}
					</SelectList>
				</SelectContent>
			</EvaSelect>
		</Field>
	);
}

/**
 * EVA-UI Toggle: a button that stays pressed. With `led`, a small indicator lamp lights
 * while it is pressed, like a front-panel button on an instrument.
 */
export function Toggle({
	pressed,
	onPressedChange,
	size = 'medium',
	led,
	title,
	disabled,
	children,
}: {
	pressed: boolean;
	onPressedChange: (pressed: boolean) => void;
	size?: 'small' | 'medium';
	led?: boolean;
	title?: string;
	disabled?: boolean;
	children: ReactNode;
}) {
	return (
		<EvaToggle
			className="eu-toggle olm-toggle"
			data-size={size}
			pressed={pressed}
			disabled={disabled}
			onPressedChange={withSfx('cut', (p: boolean) => onPressedChange(p))}
			title={title}
		>
			{led && <span className="olm-led" aria-hidden />}
			{children}
		</EvaToggle>
	);
}

export type ButtonClick = MouseEvent<HTMLElement>;
