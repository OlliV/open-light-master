import { ActionButton, KeyValue, SettingsCard } from 'components/settings/SettingsCard';
import { type Severity, StatusPlate, type StatusTone } from 'components/ui';
import { type Paired, pairDevice } from 'lib/ble';
import { type GlobalState, useGlobalState } from 'lib/global';
import { Bluetooth } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type InfoMessage = {
	message: string;
	severity: Severity;
};

/** What the status plate says, from the pairing state and the last message. */
function plateFor(isPairing: boolean, paired: boolean, severity: Severity): [StatusTone, string, string] {
	if (isPairing) return ['warn', 'Pairing', '接続中'];
	if (severity === 'error') return ['alert', 'Error', '異常'];
	if (paired) return ['ok', 'Paired', '接続'];
	if (severity === 'warning') return ['warn', 'Not paired', '未接続'];
	return ['neutral', 'Not paired', '未接続'];
}

export default function Ble({
	title,
	index,
	globalBtDeviceName,
	filter,
	optionalServices,
	connectCb,
	disconnectCb,
}: {
	title: string;
	/** section number on the settings page */
	index: string;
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

	const [tone, plate, plateJp] = plateFor(isPairing, !!btDevice, info.severity);
	// The plate and the device row say what the plain info messages say; show only progress,
	// warnings and errors under them.
	const note = info.severity === 'info' && !isPairing ? null : info.message;

	return (
		<SettingsCard
			index={index}
			icon={<Bluetooth />}
			title={title}
			jp="装置"
			meta={
				<StatusPlate tone={tone} jp={plateJp}>
					{plate}
				</StatusPlate>
			}
			actions={
				<>
					<ActionButton wait={isPairing} disabled={!btAvailable} onClick={scanDevices}>
						Scan
					</ActionButton>
					<ActionButton variant="secondary" wait={false} disabled={!btDevice} onClick={() => unpairDevice()}>
						Unpair
					</ActionButton>
				</>
			}
		>
			<dl className="olm-kv-list">
				<KeyValue k="Device">{btDevice?.device.name ?? '—'}</KeyValue>
				<KeyValue k="Bluetooth">{btAvailable ? 'Available' : 'Unavailable'}</KeyValue>
			</dl>
			{note && (
				<p className="olm-settings-note" data-tone={tone}>
					{note}
				</p>
			)}
			{!btAvailable && (
				<p className="olm-settings-note">This browser has no Web Bluetooth, or it is turned off.</p>
			)}
		</SettingsCard>
	);
}
