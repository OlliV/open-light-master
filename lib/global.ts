import { setSfxEnabled } from 'components/evangelion/sfx';
import { useMemo } from 'react';
import { createGlobalState } from 'react-hooks-global-state';
import type { Paired } from './ble';
import type { FlickerResult } from './flicker';
import type { GelBrand } from './gels';
import type { TintScale } from './tint';

export type LM3Measurement = {
	// corrected
	V1: number;
	B1: number;
	G1: number;
	Y1: number;
	O1: number;
	R1: number;
	temperature: number;
	// calculated
	mode: number;
	Ex: number;
	Ey: number;
	Eu: number;
	Ev: number;
	CCT: number;
	Duv: number;
	tint: number;
	Lux: number;
	eml: number;
};

export type RefMeasurement = {
	SPD: Float64Array;
	Ex: number;
	Ey: number;
	Eu: number;
	Ev: number;
	CCT: number;
	Duv: number;
	tint: number;
	Lux: number;
};

export type MemoryItem = {
	name: string;
	type: string;
	created: number;
	/**
	 * Set true if should be shown on the screen.
	 */
	recall: boolean;
	meas: {
		Ex: number;
		Ey: number;
		Eu: number;
		Ev: number;
		CCT: number;
		Duv: number;
		tint: number;
		Lux: number;
	};
};

export type RefMemoryItem = {
	type: 'ref';
	meas: RefMeasurement;
} & MemoryItem;

export type LM3MemoryItem = {
	type: 'LM3';
	meas: LM3Measurement;
} & MemoryItem;

export type GlobalState = {
	// Devices
	btDevice_lm3: null | Paired;
	// Control
	lm3: any; // TODO Type
	// Set values
	running: boolean;
	// Reported values
	res_lm_measurement: LM3Measurement;
	res_lm_freq: FlickerResult;
	res_battery_level: number;
	/**
	 * Wavelengths (nm) of the sensor channels that are saturated in the latest measurement.
	 */
	res_lm_saturated: readonly number[];
	// Settings
	hz: number;
	avg: number;
	sfx: boolean;
	/** Whose gels the WB page's filter correction names. */
	gelBrand: GelBrand;
	/** The scale the Tint readouts show. */
	tintScale: TintScale;
	/** The saved settings and memory have been read from localStorage (see loadConfig). */
	configLoaded: boolean;
	// Memory function
	memory: Array<MemoryItem | RefMemoryItem | LM3MemoryItem>;
};

const LOCAL_STORAGE_KEY = 'olm_settings';
const initialState: GlobalState = {
	// Devices
	btDevice_lm3: null,
	// Control
	lm3: null,
	// Set values
	running: false,
	// Reported values
	res_lm_measurement: {
		V1: 0,
		B1: 0,
		G1: 0,
		Y1: 0,
		O1: 0,
		R1: 0,
		temperature: 20,
		mode: 0,
		Ex: 0,
		Ey: 0,
		Eu: 0,
		Ev: 0,
		CCT: 0,
		Duv: 0,
		tint: 0,
		Lux: 0,
		eml: 0,
	},
	res_lm_freq: {
		CCT: 0,
		Lux: 0,
		detected: false,
		peakRatio: 0,
		fluDepth: 0,
		modLimit: Number.NaN,
		flickerIndex: 0,
		fc: Number.NaN,
		fcBelow: Number.NaN,
		fcMethod: 'none',
		cycles: Number.NaN,
		n: 0,
		freqDiv: 1,
		auto: false,
		warnings: [],
		wave: [],
		raw: [],
	},
	res_battery_level: -1,
	res_lm_saturated: [],
	// Settings
	hz: 1,
	avg: 1,
	sfx: true,
	gelBrand: 'generic',
	tintScale: 'adobe',
	configLoaded: false,
	// Memory feature
	memory: [],
	// The saved config is loaded after hydration by loadConfig(): reading it here would make
	// the browser's first render differ from the server's, which only has these defaults.
};

const { useGlobalState: _useGlobalState, getGlobalState, setGlobalState } = createGlobalState(initialState);

type ConfigKey = 'avg' | 'hz' | 'sfx' | 'gelBrand' | 'tintScale' | 'memory';
const configKeys: readonly ConfigKey[] = ['hz', 'avg', 'sfx', 'gelBrand', 'tintScale', 'memory'];

/**
 * Read the saved settings and memory from localStorage. Call once after hydration (the app
 * shell does), so the first render matches the server's; components then update to the
 * saved values. Settings shown in uncontrolled fields can remount on `configLoaded`.
 */
function loadConfig() {
	let saved: Partial<Record<ConfigKey, unknown>> | null = null;
	try {
		saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY));
	} catch {
		// unreadable config: keep the defaults
	}
	for (const key of configKeys) {
		// biome-ignore lint/suspicious/noExplicitAny: each key gets the value saved for it
		if (saved && key in saved) setGlobalState(key, saved[key] as any);
	}
	setGlobalState('configLoaded', true);
	// EVA-UI's sound effects are off until told otherwise: follow the saved setting.
	setSfxEnabled(getGlobalState('sfx'));
}

type SetStateAction<S> = S | ((prevState: S) => S);
function useGlobalState<StateKey extends keyof GlobalState>(
	key: StateKey
): readonly [GlobalState[StateKey], (u: SetStateAction<GlobalState[StateKey]>) => void] {
	const [value, setValue] = _useGlobalState(key);

	const setAndSaveValue = (value: Parameters<typeof setValue>[0]) => {
		setValue(value);
		if (key === 'sfx') setSfxEnabled(getGlobalState('sfx'));

		if ((configKeys as readonly string[]).includes(key)) {
			// Defer saving to not disturb the render loop.
			globalThis.scheduler.postTask(() => saveConfig(), {
				priority: 'background',
			});
		}
	};

	return [value, setAndSaveValue] as const;
}

function saveConfig() {
	const config: { [k in ConfigKey]: any } = {
		hz: getGlobalState('hz'),
		avg: getGlobalState('avg'),
		sfx: getGlobalState('sfx'),
		gelBrand: getGlobalState('gelBrand'),
		tintScale: getGlobalState('tintScale'),
		memory: getGlobalState('memory'),
	};
	localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(config));
}

/** A 'ref' item's SPD comes back from localStorage as a plain object; make it a Float64Array again. */
function restoreSPD(v: MemoryItem): MemoryItem {
	if (v.type == 'ref') {
		return {
			...v,
			meas: {
				...v.meas,
				// @ts-expect-error
				SPD: new Float64Array(Object.values(v.meas.SPD)),
			},
		};
	}
	return v;
}

function useMemoryRecall(): MemoryItem[] {
	const [memory] = useGlobalState('memory');
	return useMemo(() => memory.filter((m: MemoryItem) => m.recall).map(restoreSPD), [memory]);
}

/** Every user-created standard illuminant (Setup → Memory → Add Illuminant), recalled or not. */
function useRefIlluminants(): RefMemoryItem[] {
	const [memory] = useGlobalState('memory');
	return useMemo(
		() => memory.filter((m: MemoryItem) => m.type === 'ref').map(restoreSPD) as RefMemoryItem[],
		[memory]
	);
}

export {
	getGlobalState,
	loadConfig,
	setGlobalState /* saveConfig */,
	useGlobalState,
	useMemoryRecall,
	useRefIlluminants,
};
