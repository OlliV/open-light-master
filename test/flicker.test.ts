import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
	analyseFlicker,
	type FlickerResult,
	flickerRisk,
	flickerThreshold,
	measureFlickerAuto,
	type RawFlickerCapture,
	samplingModes,
} from 'lib/flicker';

type Mode = keyof typeof samplingModes;
const modes: Mode[] = ['low', 'medium', 'high'];

/**
 * Real LM3 captures, saved with the Flicker page's raw download: darkness (sensor covered), a
 * steady LED at 187 lx, daylight at 1250 lx, and an LCD switching between black and white every
 * 50 ms (a 10 Hz cycle) at 34 lx. Their `result` is what the app computed at the time; the tests
 * analyse the raw `captures` afresh.
 */
function fixture(source: string, mode: Mode): RawFlickerCapture {
	const url = new URL(`./fixtures/flicker/${source}-${mode}.json`, import.meta.url);
	return JSON.parse(readFileSync(url, 'utf8')).captures[0];
}

const analyse = (c: RawFlickerCapture) => analyseFlicker(c, c.CCT, c.Lux);

/** Auto mode with each capture request answered by the source's capture in that mode. */
function replayAuto(source: string) {
	const byN = new Map<number, RawFlickerCapture>(modes.map((m) => [samplingModes[m], fixture(source, m)]));
	return measureFlickerAuto(async (n) => analyse(byN.get(n)));
}

describe('real captures', () => {
	for (const source of ['dark', 'led', 'sun']) {
		for (const mode of modes) {
			it(`finds no flicker in ${source} (${mode})`, () => {
				const r = analyse(fixture(source, mode));
				assert.equal(r.detected, false);
				assert.ok(Number.isNaN(r.fc), `fc ${r.fc}`);
				assert.equal(r.fcMethod, 'none');
				// the noise stays well clear of the threshold (worst seen: 8.6, High in the dark)
				assert.ok(r.peakRatio < 10, `peak ratio ${r.peakRatio}`);
			});
		}
	}

	it('gives a detection limit that falls with the light level', () => {
		for (const mode of modes) {
			const led = analyse(fixture('led', mode)).modLimit;
			const sun = analyse(fixture('sun', mode)).modLimit;
			assert.ok(led > 2 && led < 2.6, `LED limit ${led} %`);
			assert.ok(sun > 0.4 && sun < 0.5, `sunlight limit ${sun} %`);
			// in the dark nothing is left after the offset: no meaningful limit
			assert.ok(!(analyse(fixture('dark', mode)).modLimit < 99.5));
		}
	});

	it('times the 10 Hz LCD flicker from crossings in Low', () => {
		const r = analyse(fixture('lcd', 'low'));
		assert.ok(r.peakRatio > 3 * flickerThreshold, `peak ratio ${r.peakRatio}`);
		assert.equal(r.detected, true);
		assert.equal(r.fcMethod, 'crossings');
		assert.ok(Math.abs(r.fc - 10) < 0.3, `fc ${r.fc}`);
		assert.ok(r.warnings.includes('few-cycles'));
		assert.equal(flickerRisk(r.fc, r.fluDepth), 'high');
	});

	it('bounds the LCD flicker it cannot time in Medium', () => {
		const r = analyse(fixture('lcd', 'medium'));
		assert.equal(r.detected, true);
		assert.ok(Number.isNaN(r.fc));
		assert.ok(Math.abs(r.fcBelow - 1e3 / 26) < 0.1, `below ${r.fcBelow}`);
		assert.deepEqual(r.warnings, ['too-slow']);
	});

	it('sees no LCD flicker in a High capture that fell between switches', () => {
		assert.equal(analyse(fixture('lcd', 'high')).detected, false);
	});

	for (const source of ['dark', 'led', 'sun']) {
		it(`Auto finds no flicker in ${source}, after looking with Low too`, async () => {
			const r = await replayAuto(source);
			assert.equal(r.detected, false);
			assert.equal(r.auto, true);
			assert.deepEqual(
				r.raw.map((c) => c.n),
				[samplingModes.medium, samplingModes.low]
			);
		});
	}

	it('Auto measures the LCD with Low and times 10 Hz', async () => {
		const r = await replayAuto('lcd');
		assert.equal(r.n, samplingModes.low);
		assert.ok(Math.abs(r.fc - 10) < 0.3, `fc ${r.fc}`);
		assert.equal(r.raw.length, 2);
	});
});

/** Capture length [ms] by mode. */
const captureMs = { low: 150, medium: 26, high: 12.285 };

/** A seeded random number generator, so the synthetic captures are the same on every run. */
function rng(seed: number) {
	let s = seed;
	const next = () => {
		s = (s * 16807) % 2147483647;
		return s / 2147483647;
	};
	const gauss = () => Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next());
	return { next, gauss };
}

/**
 * A synthetic light flickering at `f` Hz with waveform `shape` (phase 0 to 1 -> relative level)
 * as raw counts: 1500 counts at full level over the range 2 dark offset, 8 counts of noise.
 */
function synthetic(f: number, shape: (p: number) => number, seed = 1) {
	const { next, gauss } = rng(seed);
	return (n: number): Promise<FlickerResult> => {
		const mode = modes.find((m) => samplingModes[m] === n);
		const dt = captureMs[mode] / 1e3 / 1024;
		const phase = next();
		const x = Array.from(
			{ length: 1024 },
			(_, i) => 34.5 + Math.max(0, 1500 * shape((f * i * dt + phase) % 1) + 8 * gauss())
		);
		return Promise.resolve(analyseFlicker({ n, sRange: 2, x }, 3000, 500));
	};
}

const sine = (depth: number) => (p: number) => 1 + depth * Math.sin(2 * Math.PI * p);
const pwm = (duty: number, low: number) => (p: number) => (p < duty ? 1 : low);

describe('synthetic lights', () => {
	it('measures 100 Hz in every mode', async () => {
		const capture = synthetic(100, sine(0.3));
		const tolerance = { low: 0.5, medium: 2, high: 10 };
		for (const mode of modes) {
			const r = await capture(samplingModes[mode]);
			assert.equal(r.detected, true, mode);
			assert.ok(Math.abs(r.fc - 100) < tolerance[mode], `${mode}: fc ${r.fc}`);
			assert.ok(Math.abs(r.fluDepth - 30) < 1, `${mode}: modulation ${r.fluDepth}`);
		}
	});

	it('computes the flicker index over whole cycles', async () => {
		const r = await synthetic(100, pwm(0.5, 0))(samplingModes.low);
		assert.ok(Math.abs(r.flickerIndex - 0.5) < 0.01, `flicker index ${r.flickerIndex}`);
	});

	it('does not take a harmonic of narrow PWM for its frequency', async () => {
		const r = await synthetic(100, pwm(0.1, 0.05))(samplingModes.medium);
		assert.ok(Math.abs(r.fc - 100) < 5, `fc ${r.fc}`);
	});

	const autoCases: [string, number, (p: number) => number, Mode][] = [
		['100 Hz PWM', 100, pwm(0.1, 0.05), 'low'],
		['1.5 kHz PWM', 1500, pwm(0.5, 0.2), 'high'],
		['20 kHz PWM', 20000, pwm(0.5, 0.2), 'high'],
		// above Medium's 20 kHz range: Medium folds it down, High sees it
		['30 kHz PWM', 30000, pwm(0.5, 0.2), 'high'],
	];
	for (const [name, f, shape, mode] of autoCases) {
		it(`Auto measures ${name} with ${mode}`, async () => {
			const r = await measureFlickerAuto(synthetic(f, shape));
			assert.equal(r.n, samplingModes[mode]);
			assert.ok(Math.abs(r.fc - f) < 0.002 * f + 0.5, `fc ${r.fc}`);
		});
	}

	it('Low alone folds 20 kHz down to a false low frequency (why Auto checks it)', async () => {
		const r = await synthetic(20000, pwm(0.5, 0.2))(samplingModes.low);
		assert.ok(r.fc < 3500, `fc ${r.fc}`);
	});

	it('finds no flicker in a steady light', async () => {
		for (const mode of modes) {
			const r = await synthetic(100, () => 1, 3)(samplingModes[mode]);
			assert.equal(r.detected, false, mode);
		}
	});
});

describe('analyseFlicker input checks', () => {
	const x = Array.from({ length: 1024 }, () => 500);

	it('rejects a capture with a page missing', () => {
		const holed = x.slice();
		holed[300] = undefined;
		assert.throws(() => analyseFlicker({ n: 146, sRange: 0, x: holed }, 0, 0), /Incomplete/);
		assert.throws(() => analyseFlicker({ n: 146, sRange: 0, x: x.slice(0, 1000) }, 0, 0), /Incomplete/);
	});

	it('rejects an unknown sampling period', () => {
		assert.throws(() => analyseFlicker({ n: 7, sRange: 0, x }, 0, 0), /Unknown sampling period/);
	});
});

describe('IEEE 1789 risk', () => {
	it('classifies against the no-effect and low-risk limits', () => {
		assert.equal(flickerRisk(100, 30), 'high');
		assert.equal(flickerRisk(100, 5), 'low'); // NOEL 3.33 %, low risk 8 %
		assert.equal(flickerRisk(100, 2), 'none');
		// the limits step up at 90 Hz
		assert.equal(flickerRisk(89, 3), 'high'); // low risk 2.2 %
		assert.equal(flickerRisk(90, 2.9), 'none'); // NOEL 0.0333 × 90 = 2.997 %
		// no limit above 1250 Hz (low risk) and 3000 Hz (NOEL)
		assert.equal(flickerRisk(2000, 99), 'low');
		assert.equal(flickerRisk(5000, 99), 'none');
	});
});
