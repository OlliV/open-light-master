import { ActionButton, SettingsCard } from 'components/settings/SettingsCard';
import { Alert, type Severity } from 'components/ui';
import { type Paired, pairDevice } from 'lib/ble';
import { type GlobalState, useGlobalState } from 'lib/global';
import { Bluetooth } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type InfoMessage = {
	message: string;
	severity: Severity;
};

function DeviceStatus({ severity, children }: { severity: Severity; children: string }) {
	return <Alert severity={severity}>{children}</Alert>;
}

export default function Ble({
	title,
	globalBtDeviceName,
	filter,
	optionalServices,
	connectCb,
	disconnectCb,
}: {
	title: string;
	globalBtDeviceName: keyof GlobalState;
	filter?: Parameters<typeof pairDevice>[0];
	optionalServices: Parameters<typeof pairDevice>[1];
	connectCb: (server: BluetoothRemoteGATTServer) => Promise<void>;
	disconnectCb: (btd: Paired) => void;
}) {
	const pairedWithMessage = (btd: Paired): InfoMessage => ({
		message: btd ? `Paired with\n${btd.device.name}` : 'Not configured',
		severity: 'info',
	});
	const [btAvailable, setBtAvailable] = useState(false);
	const [pairingRequest, setPairingRequest] = useState(false);
	const [isPairing, setIsPairing] = useState(false);
	const [btDevice, setBtDevice] = useGlobalState(globalBtDeviceName);
	const [info, setInfo] = useState<InfoMessage>(pairedWithMessage(btDevice));

	const unpairDevice = (reason?: InfoMessage) => {
		if (btDevice) {
			// Always call disconnect() so the reconnect listener is removed even if the link is already down.
			btDevice.disconnect();
			setBtDevice(null);
			setInfo(reason ?? pairedWithMessage(null));
			disconnectCb(btDevice);
			setIsPairing(false);
		}
	};
	// The pairing callbacks outlive the render that created them, so they must
	// call the latest unpairDevice, which sees the current btDevice.
	const unpairDeviceRef = useRef(unpairDevice);
	unpairDeviceRef.current = unpairDevice;

	useEffect(() => {
		navigator.bluetooth
			.getAvailability()
			.then((v) => setBtAvailable(v))
			.catch(() => {});
	}, []);

	useEffect(() => {
		if (pairingRequest) {
			setPairingRequest(false);
			setIsPairing(true);
			if (btDevice) {
				unpairDevice();
			}

			(async () => {
				try {
					setInfo({ message: 'Requesting BLE Device...', severity: 'info' });

					const newBtDevice = await pairDevice(
						filter || null,
						optionalServices,
						async ({ server }) => {
							await connectCb(server);
						},
						(err) => {
							// Unpair if we can't reconnect.
							console.error(err);
							unpairDeviceRef.current({ message: `Connection lost: ${err}`, severity: 'error' });
						}
					);

					const { device } = newBtDevice;
					console.log(`> Name: ${device.name}\n> Id: ${device.id}\n> Connected: ${device.gatt.connected}`);
					setInfo(pairedWithMessage(newBtDevice));
					setBtDevice(newBtDevice);
				} catch (err) {
					const msg = `${err}`;
					if (msg.startsWith('NotFoundError: User cancelled')) {
						setInfo({ message: 'Pairing cancelled', severity: 'warning' });
					} else {
						setInfo({ message: `${err}`, severity: 'error' });
					}
				} finally {
					setIsPairing(false);
				}
			})();
		}
	}, [pairingRequest]); // eslint-disable-line react-hooks/exhaustive-deps

	const scanDevices = () => {
		setPairingRequest(true);
	};

	return (
		<SettingsCard
			icon={<Bluetooth />}
			title={title}
			actions={
				<>
					<ActionButton wait={isPairing} disabled={!btAvailable} onClick={scanDevices}>
						Scan
					</ActionButton>
					<ActionButton wait={false} disabled={!btDevice} onClick={() => unpairDevice()}>
						Unpair
					</ActionButton>
				</>
			}
		>
			<DeviceStatus severity={info.severity}>{info.message}</DeviceStatus>
		</SettingsCard>
	);
}
