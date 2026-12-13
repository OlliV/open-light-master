/**
 * What a report says about one measurement: every metric the app's pages compute, worked out
 * once from the saved reading so the report's sections can share it.
 */
import { calcCRI } from 'lib/cri';
import type { LM3Measurement, MemoryItem, RefMeasurement } from 'lib/global';
import { lm3NormSPD, lm3Spd } from 'lib/lm3calc';
import { nearestAnsiEllipse } from 'lib/macadam';
import { type NonVisual, nonVisual } from 'lib/melanopic';
import { type PlantMetrics, plantMetrics } from 'lib/plant';
import type { SPD } from 'lib/spd';
import { type TlResult, tlci } from 'lib/tlci';
import { calcTM30, type TM30 } from 'lib/tm30';
import { normalize2 } from 'lib/vector';
import { ansiBinOf, xy2upvp } from 'lib/wb';
import wlMap from 'lib/wlmap';

/** Where a measurement in the report came from. */
export type ReportSource = 'LM3' | 'ref' | 'live';

/** One measurement as the report sees it. */
export type ReportMeasurement = {
	/** Stable key for selection: the memory item's creation time, or 'live'. */
	id: string;
	name: string;
	/** When it was taken [ms since epoch]. */
	created: number;
	source: ReportSource;
	meas: LM3Measurement | RefMeasurement;
};

export type Analysis = {
	m: ReportMeasurement;
	/** 380…780 nm in 5 nm steps, peak 1. */
	spd: Float64Array;
	/** The sensor's own samples, peak 1, for an LM3 reading; the full spectrum for a standard illuminant. */
	samples: Readonly<SPD>;
	/** For SSI: the spectrum at the resolution it was measured. */
	ssiSpd: Readonly<SPD>;
	cri: ReturnType<typeof calcCRI> | null;
	tm30: TM30 | null;
	tlci: TlResult | null;
	upvp: [number, number];
	/** ANSI C78.377 bin name, if the light falls in one. */
	ansi: string | undefined;
	/** The nearest ANSI C78.376 MacAdam ellipse and how many steps (SDCM) away the light is. */
	macadam: ReturnType<typeof nearestAnsiEllipse> | null;
	/**
	 * Non-visual (CIE S 026) quantities. For a standard illuminant, which has no illuminance of
	 * its own, they are worked out per 100 lx: only the ratios mean anything.
	 */
	nonVisual: NonVisual | null;
	/** Plant lighting figures; per 100 lx for a standard illuminant, as nonVisual. */
	plant: PlantMetrics | null;
};

/** The memory items a report can use: LM3 readings and standard illuminants. */
export function fromMemory(item: MemoryItem): ReportMeasurement | null {
	if (item.type !== 'LM3' && item.type !== 'ref') return null;
	return {
		id: String(item.created),
		name: item.name,
		created: item.created,
		source: item.type,
		meas: item.meas as LM3Measurement | RefMeasurement,
	};
}

const hasLight = (meas: { CCT: number }) => Number.isFinite(meas.CCT) && meas.CCT > 0;

/** Every metric of one measurement; any the maths can't give is null. */
export function analyse(m: ReportMeasurement): Analysis {
	// The metrics take the same spectra as their own pages do, so the report's numbers match.
	let raw: Float64Array;
	let ssiSpd: Readonly<SPD>;
	if (m.source === 'ref') {
		raw = (m.meas as RefMeasurement).SPD;
		const norm = normalize2(raw);
		ssiSpd = wlMap((l, i) => ({ l, v: norm[i] }));
	} else {
		raw = lm3Spd(m.meas as LM3Measurement);
		ssiSpd = lm3NormSPD(m.meas as LM3Measurement);
	}
	const clamped = raw.map((v) => Math.max(v, 0));
	const peak = Math.max(...clamped);
	const spd = Float64Array.from(normalize2(clamped));
	// the sensor's channels on the same scale as the curve through them
	let samples: Readonly<SPD> = ssiSpd;
	if (m.source !== 'ref') {
		const lm3 = m.meas as LM3Measurement;
		const ch: [number, number][] = [
			[450, lm3.V1],
			[500, lm3.B1],
			[550, lm3.G1],
			[570, lm3.Y1],
			[600, lm3.O1],
			[650, lm3.R1],
		];
		samples = ch.map(([l, v]) => ({ l, v: peak > 0 ? v / peak : 0 }));
	}
	const ok = hasLight(m.meas) && spd.some((v) => v > 0);
	const safe = <T>(f: () => T): T | null => {
		if (!ok) return null;
		try {
			return f();
		} catch {
			return null;
		}
	};
	const { Ex, Ey, CCT, Duv } = m.meas;
	const bin = ok ? ansiBinOf(CCT, Duv) : undefined;
	// a standard illuminant's Lux is only relative: take 100 lx, and show only ratios for it
	const absoluteLux = m.source === 'ref' ? 100 : m.meas.Lux;
	return {
		m,
		spd,
		samples,
		ssiSpd,
		cri: safe(() => calcCRI(CCT, raw)),
		tm30: safe(() => calcTM30(raw)),
		tlci: safe(() => tlci(spd)),
		upvp: xy2upvp(Ex, Ey) as [number, number],
		ansi: bin ? `${bin.nominal} K` : undefined,
		macadam: ok && Number.isFinite(Ex) && Number.isFinite(Ey) ? nearestAnsiEllipse(Ex, Ey) : null,
		nonVisual: safe(() => nonVisual(spd, absoluteLux) ?? null),
		plant: safe(() => plantMetrics(spd, absoluteLux)),
	};
}
