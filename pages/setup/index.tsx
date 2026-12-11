import { MemorySettings } from 'components/Memory';
import MyHead from 'components/MyHead';
import Ble from 'components/settings/ble';
import Parameters from 'components/settings/Parameters';
import Title from 'components/Title';
import { Page, playSfx } from 'components/ui';
import type { Paired } from 'lib/ble';
import { createLm3, BLE_SERVICE_UUID as LM3_SERVICE_UUID } from 'lib/ble/lm3';
import { getGlobalState, useGlobalState } from 'lib/global';
import { type KeyboardEvent, useRef, useState } from 'react';

function LM3() {
	const [, setDevice] = useGlobalState('lm3');
	const connectCb = async (server: BluetoothRemoteGATTServer) => {
		const lm3 = await createLm3(server);
		await lm3.startNotifications();
		await lm3.readCal();
		lm3.startMeasuring((1 / getGlobalState('hz')) * 1000, getGlobalState('avg'));
		setDevice(lm3);
	};
	const disconnectCb = (_btd: Paired) => {
		setDevice(null);
	};

	return (
		<Ble
			title="LM3"
			index="01"
			globalBtDeviceName="btDevice_lm3"
			optionalServices={[LM3_SERVICE_UUID]}
			connectCb={connectCb}
			disconnectCb={disconnectCb}
		/>
	);
}

const sections = [
	{ id: 'device', label: 'Device', content: <LM3 /> },
	{ id: 'parameters', label: 'Parameters', content: <Parameters /> },
	{ id: 'memory', label: 'Memory', content: <MemorySettings /> },
] as const;
type SectionId = (typeof sections)[number]['id'];

/**
 * The settings fill the viewport like the instrument pages. Wide panels show the three
 * sections side by side; on a panel too small for all three, tabs switch between them
 * (the tabs exist only in that layout, see .olm-settings in ui.css).
 */
export default function Setup() {
	const [tab, setTab] = useState<SectionId>('device');
	const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
	const select = (id: SectionId) => {
		if (id !== tab) playSfx('select');
		setTab(id);
	};
	// arrow keys move between the tabs, as in any tab list
	const onKeyDown = (e: KeyboardEvent) => {
		const i = sections.findIndex((s) => s.id === tab);
		const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
		const to = step ? sections[(i + step + sections.length) % sections.length] : null;
		const edge = e.key === 'Home' ? sections[0] : e.key === 'End' ? sections[sections.length - 1] : null;
		const next = to ?? edge;
		if (!next) return;
		e.preventDefault();
		select(next.id);
		tabRefs.current[next.id]?.focus();
	};

	return (
		<Page data-fit="">
			<MyHead title="Setup" />
			<Title href="/" jp="設定">
				Setup
			</Title>
			<div className="olm-settings">
				<div className="olm-settings-grid">
					<div
						className="olm-settings-tabs eu-tablist"
						role="tablist"
						aria-label="Settings"
						onKeyDown={onKeyDown}
					>
						{sections.map((s) => (
							<button
								key={s.id}
								ref={(el) => {
									tabRefs.current[s.id] = el;
								}}
								type="button"
								role="tab"
								className="eu-tab"
								id={`settings-tab-${s.id}`}
								aria-selected={tab === s.id}
								aria-controls={`settings-${s.id}`}
								tabIndex={tab === s.id ? 0 : -1}
								onClick={() => select(s.id)}
							>
								{s.label}
							</button>
						))}
					</div>
					{sections.map((s) => (
						<div
							key={s.id}
							id={`settings-${s.id}`}
							className="olm-settings-slot"
							data-area={s.id}
							data-active={tab === s.id ? '' : undefined}
						>
							{s.content}
						</div>
					))}
				</div>
			</div>
		</Page>
	);
}
