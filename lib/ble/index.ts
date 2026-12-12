export interface BtDevice {
	device: BluetoothDevice;
	server: BluetoothRemoteGATTServer;
}
export type Paired = Awaited<ReturnType<typeof pairDevice>>;

async function connect(device: BluetoothDevice): Promise<BluetoothRemoteGATTServer> {
	try {
		const server = await exponentialBackoff(
			3 /* max retries */,
			2 /* seconds delay */,
			async (): Promise<BluetoothRemoteGATTServer> => {
				time(`Connecting to Bluetooth Device (${device.name})...`);
				return await device.gatt.connect();
			}
		);

		console.log(`Bluetooth Device connected (${device.name}).`);
		return server;
	} catch (err) {
		throw err;
	}
}

/*
 * @param connectCb is called on the initial connect as well as on reconnects. This allows restarting the notifications.
 */
export async function pairDevice(
	filters: any | null,
	optionalServices: string[] | null,
	connectCb: (dev: BtDevice) => Promise<void>,
	onDisconnectedCb: (err: unknown) => void
) {
	const options = {
		acceptAllDevices: !filters,
		filters: filters || undefined,
		optionalServices,
	};

	const device = await navigator.bluetooth.requestDevice(options);
	const onDisconnected = (e) => {
		console.log(`> Bluetooth Device "${e.currentTarget.gatt.device.name}" disconnected`);
		connect(device)
			.then(async (server) => {
				const btDevice = {
					device,
					server,
				};

				await connectCb(btDevice);
			})
			.catch((err) => {
				console.error(`> Bluetooth Device "${device.name}" reconnect failed: `, err);
				onDisconnectedCb(err);
			});
	};
	const disconnect = () => {
		console.log(`> Disconnecting ${device.name}`);
		device.removeEventListener('gattserverdisconnected', onDisconnected);
		device.gatt.disconnect();
	};

	device.addEventListener('gattserverdisconnected', onDisconnected);
	try {
		const server = await connect(device);
		await connectCb({
			device,
			server,
		});
	} catch (err) {
		// Don't hand back a device that isn't actually usable.
		console.error('> Bluetooth Device connect failed');
		disconnect();
		throw err;
	}

	return {
		device,
		disconnect,
	};
}

// RFE is this ever needed? We can just unpair and throwaway everything.
export async function stopNotifications(characteristic) {
	characteristic.stopNotifications();
}

async function exponentialBackoff<T>(max: number, delay: number, toTry: () => Promise<T>) {
	return new Promise<ReturnType<typeof toTry>>((resolve, reject) =>
		_exponentialBackoff(max, delay, toTry, resolve, reject)
	);
}

async function _exponentialBackoff(max: number, delay: number, toTry, success, fail) {
	try {
		success(await toTry());
	} catch (error) {
		if (max === 0) {
			return fail(error);
		}
		time('Retrying in ' + delay + 's... (' + max + ' tries left)');
		setTimeout(() => {
			_exponentialBackoff(--max, delay * 2, toTry, success, fail);
		}, delay * 1000);
	}
}

function time(text: string) {
	console.log(`[${new Date().toJSON().substr(11, 8)}]${text}`);
}
