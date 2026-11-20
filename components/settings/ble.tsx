import SensorWindowIcon from '@mui/icons-material/SensorWindow';
import Alert from '@mui/material/Alert';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import { ActionButton, iconStyle, SettingsCard } from 'components/settings/SettingsCard';
import { type Paired, pairDevice } from 'lib/ble';
import { type GlobalState, useGlobalState } from 'lib/global';
import { useEffect, useRef, useState } from 'react';

type Severity = 'error' | 'info' | 'success' | 'warning';

type InfoMessage = {
	message: string;
	severity: Severity;
};

function DeviceStatus({ wait, severity, children }: { wait?: boolean; severity: Severity; children: any }) {
	return (
		<CardContent>
			<Alert severity={severity}>{children}</Alert>
		</CardContent>
	);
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
			icon={<SensorWindowIcon sx={iconStyle} />}
			title={title}
			actions={
				<CardActions>
					<ActionButton wait={isPairing} disabled={!btAvailable} onClick={scanDevices}>
						Scan
					</ActionButton>
					<ActionButton wait={false} disabled={!btDevice} onClick={() => unpairDevice()}>
						Unpair
					</ActionButton>
				</CardActions>
			}
		>
			<DeviceStatus wait={isPairing} severity={info.severity}>
				{info.message.split('\n').map((line, i) => (
					<span key={i}>
						{`${line}`}
						<br />
					</span>
				))}
			</DeviceStatus>
		</SettingsCard>
	);
}
