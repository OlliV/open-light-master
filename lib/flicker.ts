import { fftshift } from 'lib/fftshift';
import webfft from 'webfft';

const fftSize = 1024; // must be a power of 2
// Created on first use, not at import: the webfft constructor probes `localStorage`, and on the
// server (Node 22+) merely touching that global prints an ExperimentalWarning.
let fft: webfft | undefined;

function mean(x: readonly number[]) {
	return x.reduce((prev: number, xn: number) => prev + xn) / x.length;
}

/**
 * The spectrum of a capture for display: the amplitude [lx] of each frequency component, bins 0
 * to N/2 - 1. A sine of amplitude A at a bin's frequency reads A.
 */
export function calcFft(wave: readonly number[]): Float32Array {
	if (wave.length != fftSize) return Float32Array.from([0]);

	fft ??= new webfft(fftSize);
	const DC = mean(wave);
	// The input is an interleaved complex array (IQIQIQIQ...), so it's twice the size
	const fftOut = fft.fft(new Float32Array(wave.map((xn: number) => xn - DC).flatMap((xn: number) => [xn, 0])));
	const mag = new Float32Array(fftSize);
	for (let i = 0; i < fftSize; i++) {
		mag[i] = (2 / fftSize) * Math.sqrt(fftOut[2 * i] * fftOut[2 * i] + fftOut[2 * i + 1] * fftOut[2 * i + 1]);
	}

	//return Array.from(fftshift(mag).slice(fftSize / 2, fftSize));
	return fftshift(mag).subarray(fftSize / 2, fftSize);
}

/** The LM3's flicker sampling modes: the request's sample period parameter (about µs). */
export const samplingModes = { low: 146, medium: 25, high: 11 } as const;
export type SamplingMode = keyof typeof samplingModes;

/** Capture length in ms of the 1024 samples, by sample period parameter (from the OPPLE app). */
const captureMs: Readonly<Record<number, number>> = { 146: 150, 25: 26, 11: 12.285 };

/** Raw ADC dark offset by the capture's sensor range. */
function darkOffset(sRange: number) {
	switch (sRange) {
		case 0:
			return 67.003906;
		case 1:
			return 35.363281;
		default:
			return 34.516602;
	}
}

/**
 * Detection threshold: the tallest peak of the windowed spectrum of the raw counts, over the
 * spectrum's median. Sensor noise alone makes this about 3 (white noise: median 3.0, 99th
 * percentile 3.8); captures of daylight, a steady LED and darkness reached 3.3 to 5.5, and 8.6
 * in High in the dark. Real flicker scored 34 to 48 (an LCD at 34 lx). 15 keeps a wide margin
 * over the noise and still finds 2 % sine flicker at about 190 lx and 0.5 % at about 1250 lx.
 */
export const flickerThreshold = 15;

/** Why a result may be less accurate than it looks. */
export type FlickerWarning =
	/** fc is timed from fewer than two whole cycles */
	| 'few-cycles'
	/** the flicker is too slow to time within the capture: fc is only known to be below a bound */
	| 'too-slow'
	/** fc is close to the mode's Nyquist frequency: the light may flicker faster and be aliased */
	| 'near-nyquist'
	/** auto: Low and Medium disagree, so the light flickers above Low's range */
	| 'modes-disagree';

/** A capture as the LM3 sent it: raw 12-bit ADC counts before the dark offset and lux scaling. */
export type RawFlickerCapture = {
	/** sample period parameter */
	n: number;
	/** sensor range the LM3 picked; selects the dark offset */
	sRange: number;
	/** the 1024 raw samples */
	x: readonly number[];
	/** CCT and illuminance the LM3 reported with the capture */
	CCT: number;
	Lux: number;
};

export type FlickerResult = {
	CCT: number;
	Lux: number;
	/** whether the capture shows flicker above the sensor noise */
	detected: boolean;
	/** tallest spectral peak over the spectrum's median (see flickerThreshold) */
	peakRatio: number;
	/** percent flicker (modulation depth) [%]; without flicker it is the noise's, not the light's */
	fluDepth: number;
	/** smallest percent flicker (as a sine) this capture would have detected [%] */
	modLimit: number;
	flickerIndex: number;
	/** dominant flicker frequency [Hz]; NaN without flicker, or when it is too slow to time */
	fc: number;
	/** for flicker too slow to time: fc is below this [Hz]; otherwise NaN */
	fcBelow: number;
	/** how fc was found: from the spectrum, or by timing mean crossings (slow flicker) */
	fcMethod: 'spectrum' | 'crossings' | 'none';
	/** flicker cycles in the capture (NaN without fc) */
	cycles: number;
	/** sample period parameter of the capture */
	n: number;
	/** capture length [ms] */
	freqDiv: number;
	/** whether the mode was picked automatically */
	auto: boolean;
	warnings: readonly FlickerWarning[];
	/** illuminance samples [lx] */
	wave: readonly number[];
	/** the raw captures behind this result, in the order taken (Auto takes two) */
	raw: readonly RawFlickerCapture[];
};

/** Nyquist frequency [Hz] of a capture `freqDiv` ms long. */
export const nyquist = (freqDiv: number) => (fftSize / 2) * (1e3 / freqDiv);

/** Magnitude spectrum (bins 0 to N/2 - 1) of `x` with its mean removed and a Hann window. */
function hannSpectrum(x: readonly number[]): Float64Array {
	const N = x.length;
	fft ??= new webfft(fftSize);
	const m = mean(x);
	const input = new Float32Array(2 * N);
	for (let i = 0; i < N; i++) {
		input[2 * i] = (x[i] - m) * 0.5 * (1 - Math.cos((2 * Math.PI * i) / N));
	}
	const out = fft.fft(input);
	const mag = new Float64Array(N / 2);
	for (let k = 1; k < N / 2; k++) mag[k] = Math.hypot(out[2 * k], out[2 * k + 1]);
	return mag;
}

function median(x: ArrayLike<number>) {
	const s = Array.from(x).sort((a, b) => a - b);
	return s[s.length >> 1];
}

/**
 * The tallest spectral peak [bin], refined: a peak that is really a harmonic (PWM with few
 * cycles in the window can make the second harmonic the tallest) gives way to a strong peak at
 * half or a third of its frequency.
 */
function peakBin(mag: Float64Array) {
	const half = mag.length;
	const localMax = (lo: number, hi: number) => {
		let best = Math.max(lo, 1);
		for (let k = best; k <= Math.min(hi, half - 1); k++) if (mag[k] > mag[best]) best = k;
		return best;
	};
	const top = localMax(1, half - 1);
	for (const div of [3, 2]) {
		const c = Math.round(top / div);
		if (c < 1) continue;
		const sub = localMax(c - 1, c + 1);
		if (mag[sub] >= 0.5 * mag[top]) return { k: sub, top };
	}
	return { k: top, top };
}

/**
 * The peak's frequency [Hz] between bins: a parabola through the log magnitudes of the peak and
 * its neighbours places it to a few tenths of a bin instead of a whole bin.
 */
function interpolatedFrequency(mag: Float64Array, k: number, freqDiv: number) {
	let delta = 0;
	if (k > 0 && k < mag.length - 1) {
		const [a, b, c] = [mag[k - 1], mag[k], mag[k + 1]].map((v) => Math.log(v + 1e-12));
		const den = a - 2 * b + c;
		if (den < 0) delta = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
	}
	return ((k + delta) * 1e3) / freqDiv;
}

/**
 * Times of the crossings [sample] of the mean level, alternating rising and falling. The signal
 * is smoothed over 16 samples first, and a crossing must clear the mean by three times the
 * smoothed noise, so noise alone does not cross.
 */
function meanCrossings(x: readonly number[]) {
	const w = 16;
	// a trailing average: it delays every crossing alike, so the spacings are unchanged
	const smooth: number[] = [];
	let sum = 0;
	for (let i = 0; i < x.length; i++) {
		sum += x[i] - (i >= w ? x[i - w] : 0);
		smooth.push(sum / Math.min(i + 1, w));
	}
	// noise from the sample-to-sample differences: robust to the flicker itself
	const diffs = x.slice(1).map((v, i) => Math.abs(v - x[i]));
	const sigma = median(diffs) / (0.6745 * Math.SQRT2);
	const m = mean(smooth);
	const hyst = Math.max((3 * sigma) / Math.sqrt(w), 0.5);
	const crossings: { i: number; rising: boolean }[] = [];
	let above = smooth[0] > m;
	for (let i = 1; i < smooth.length; i++) {
		if (above && smooth[i] < m - hyst) {
			above = false;
			crossings.push({ i, rising: false });
		} else if (!above && smooth[i] > m + hyst) {
			above = true;
			crossings.push({ i, rising: true });
		}
	}
	return crossings;
}

/**
 * Flicker period [samples] from mean crossings: the mean spacing of crossings in the same
 * direction (immune to the duty cycle), or with only two crossings, twice their spacing.
 */
function crossingPeriod(crossings: { i: number; rising: boolean }[]) {
	if (crossings.length >= 3) {
		const same = crossings.slice(2).map((c, j) => c.i - crossings[j].i);
		return { period: mean(same), whole: crossings.length - 1 >= 2 * 2 };
	}
	if (crossings.length === 2) return { period: 2 * (crossings[1].i - crossings[0].i), whole: false };
	return { period: Number.NaN, whole: false };
}

/**
 * Analyse a 1024-sample flicker capture: decide whether it shows flicker above the noise, find
 * the flicker frequency, scale it to lux, and compute the percent flicker and the flicker index.
 */
export function analyseFlicker(
	capture: { n: number; sRange: number; x: readonly number[] },
	CCT: number,
	Lux: number
): FlickerResult {
	// a page lost in transit leaves a hole
	if (capture.x.length !== fftSize || capture.x.some((xn) => !Number.isFinite(xn))) {
		throw new Error(`Incomplete flicker capture: expected ${fftSize} samples`);
	}
	const freqDiv = captureMs[capture.n];
	if (!freqDiv) {
		throw new Error(`Unknown sampling period ${capture.n}`);
	}
	const raw = [{ n: capture.n, sRange: capture.sRange, x: capture.x.slice(), CCT, Lux }];

	const y = darkOffset(capture.sRange);
	const corrected = capture.x.map((xn) => Math.max(xn - y, 0));
	const wavMean = mean(corrected);
	const k = wavMean !== 0 ? Lux / wavMean : 1;
	const wave = corrected.map((v) => k * v);

	// Percent flicker from the means of the 30 highest and 30 lowest samples, as the OPPLE app does.
	const sorted = wave.slice().sort((a, b) => a - b);
	const hi = mean(sorted.slice(-30));
	const lo = mean(sorted.slice(0, 30));
	const fluDepth = hi + lo <= 0 ? 0 : Math.min(((hi - lo) / (hi + lo)) * 100, 99.5);

	// Detection and frequency work on the raw counts: the dark offset clips them at zero.
	const mag = hannSpectrum(capture.x);
	const noise = median(mag.subarray(1));
	const { k: bin, top } = peakBin(mag);
	const peakRatio = noise > 0 ? mag[top] / noise : 0;
	const detected = peakRatio >= flickerThreshold;
	// a sine of amplitude A peaks at A * N / 4 through the Hann window
	const modLimit = wavMean > 0 ? ((flickerThreshold * noise * 4) / fftSize / wavMean) * 100 : Number.NaN;

	const warnings: FlickerWarning[] = [];
	let fc = Number.NaN;
	let fcBelow = Number.NaN;
	let fcMethod: FlickerResult['fcMethod'] = 'none';
	if (detected) {
		const fSpectrum = interpolatedFrequency(mag, bin, freqDiv);
		if ((fSpectrum * freqDiv) / 1e3 >= 3) {
			fc = fSpectrum;
			fcMethod = 'spectrum';
		} else {
			// Under three cycles the spectrum's bins are too coarse: time the cycles instead.
			const { period, whole } = crossingPeriod(meanCrossings(capture.x));
			if (Number.isFinite(period)) {
				fc = 1e3 / ((period * freqDiv) / fftSize);
				fcMethod = 'crossings';
				if (!whole) warnings.push('few-cycles');
			} else {
				// not even one whole cycle: it is slower than one cycle per capture
				fcBelow = 1e3 / freqDiv;
				warnings.push('too-slow');
			}
		}
		if (fc > 0.8 * nyquist(freqDiv)) warnings.push('near-nyquist');
	}
	const cycles = (fc * freqDiv) / 1e3;

	// The flicker index is defined over whole periods: a partial one weights part of the
	// waveform twice. Use as many whole cycles as the capture holds (all of it if under one).
	const whole = cycles >= 1 ? wave.slice(0, Math.round((Math.floor(cycles) * fftSize) / cycles)) : wave;
	const V = mean(whole);
	const above = whole.reduce((sum, v) => sum + Math.max(v - V, 0), 0);
	const total = whole.reduce((sum, v) => sum + v, 0);
	const flickerIndex = total === 0 ? 0 : above / total;

	return {
		CCT,
		Lux,
		detected,
		peakRatio,
		fluDepth,
		modLimit,
		flickerIndex,
		fc,
		fcBelow,
		fcMethod,
		cycles,
		n: capture.n,
		freqDiv,
		auto: false,
		warnings,
		wave,
		raw,
	};
}

/**
 * Measure with the sampling mode that suits the light, as far as the captures can tell.
 * Medium (up to 20 kHz, 26 ms) finds roughly where the flicker is. Slow flicker (under 1 kHz,
 * or too slow for Medium to time), and a light Medium sees no flicker in, is measured again
 * with Low for its 150 ms: fine frequency steps, and room for flicker down to about 10 Hz.
 * Low is checked against Medium, because Low folds anything above 3.4 kHz down to a false low
 * frequency. Faster flicker is measured again with High (up to 42 kHz, still 12 or more cycles
 * at 1 kHz), which also catches flicker above Medium's range that Medium folded down.
 */
export async function measureFlickerAuto(capture: (n: number) => Promise<FlickerResult>): Promise<FlickerResult> {
	const medium = await capture(samplingModes.medium);
	if (!medium.detected || !(medium.fc >= 1000)) {
		const low = await capture(samplingModes.low);
		const both = [...medium.raw, ...low.raw];
		// Low sees what Medium saw, or the flicker is slower than Medium can time: Low's reading stands.
		const binHz = 1e3 / medium.freqDiv;
		const agree =
			!medium.detected ||
			!Number.isFinite(medium.fc) ||
			Math.abs(low.fc - medium.fc) <= Math.max(2 * binHz, 0.1 * medium.fc);
		if (low.detected && agree) return { ...low, auto: true, raw: both };
		if (!low.detected && !medium.detected) return { ...low, auto: true, raw: both };
		return { ...medium, auto: true, warnings: [...medium.warnings, 'modes-disagree'], raw: both };
	}
	const high = await capture(samplingModes.high);
	return { ...high, auto: true, raw: [...medium.raw, ...high.raw] };
}

/**
 * IEEE 1789-2015 recommended practice: the most percent flicker (modulation depth) a light may
 * have at a flicker frequency f [Hz] to be low risk, and to have no observable effect (NOEL).
 * Both limits step up at 90 Hz; above 1250 Hz (low risk) and 3000 Hz (NOEL) there is no limit.
 */
export const ieee1789 = {
	lowRisk: (f: number) => (f < 90 ? 0.025 * f : f <= 1250 ? 0.08 * f : Infinity),
	noel: (f: number) => (f < 90 ? 0.01 * f : f <= 3000 ? 0.0333 * f : Infinity),
};

export type FlickerRisk = 'none' | 'low' | 'high';

/** IEEE 1789-2015 risk of a light with modulation `mod` [%] at flicker frequency `f` [Hz]. */
export function flickerRisk(f: number, mod: number): FlickerRisk {
	if (mod <= ieee1789.noel(f)) return 'none';
	if (mod <= ieee1789.lowRisk(f)) return 'low';
	return 'high';
}
