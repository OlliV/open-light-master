import { MemorySettings } from 'components/Memory';
import MyHead from 'components/MyHead';
import Ble from 'components/settings/ble';
import Parameters from 'components/settings/Parameters';
import Title from 'components/Title';
import { Page } from 'components/ui';
import type { Paired } from 'lib/ble';
import { createLm3, BLE_SERVICE_UUID as LM3_SERVICE_UUID } from 'lib/ble/lm3';
import { getGlobalState, useGlobalState } from 'lib/global';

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
			globalBtDeviceName="btDevice_lm3"
			optionalServices={[LM3_SERVICE_UUID]}
			connectCb={connectCb}
			disconnectCb={disconnectCb}
		/>
	);
}

export default function Setup() {
	return (
		<Page>
			<MyHead title="Setup" />
			<Title href="/">Setup</Title>
			<div className="olm-cards">
				<LM3 />
				<Parameters />
				<MemorySettings />
			</div>
		</Page>
	);
}
