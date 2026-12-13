/**
 * The measurement report as a complete HTML document, laid out on A4 for the browser to print
 * to PDF: a cover with the user's branding and a summary, shared comparison pages, one sheet per
 * measurement and notes on the methods. The caller picks which sections go in.
 */

import type { FlickerResult } from 'lib/flicker';
import { calcFft, flickerRisk, nyquist } from 'lib/flicker';
import { DASH, fmt } from 'lib/format';
import { cameraFilters, ccForDuv, type GelBrand, suggestGels, suggestionText } from 'lib/gels';
import { alphaOpics, mediAdvice } from 'lib/melanopic';
import { dli } from 'lib/plant';
import { ssi } from 'lib/ssi';
import { referenceLux, type Survey, stopsFrom, surveyStats, walkOrder } from 'lib/survey';
import { type TintScale, tintFormat, tintOn, tintScales } from 'lib/tint';
import { adviceText } from 'lib/tlci';
import { correction, gelText } from 'lib/wb';
import type { Analysis } from './analyse';
import {
	alphaOpicBars,
	bandBar,
	type ChromaPoint,
	cie1931,
	criBars,
	esc,
	flickerFft,
	flickerWave,
	fmtStops,
	seriesColour,
	spectraOverlay,
	spectrumChart,
	surveyMap,
	tlciChecker,
	tm30ChromaBars,
	tm30Cvg,
	tm30FidelityBars,
	uvCloseUp,
} from './charts';

/** The parts of the report a user can leave out. */
export const reportSections = [
	{ id: 'summary', label: 'Summary table', scope: 'report', hint: 'Key figures of every measurement on the cover' },
	{
		id: 'chromaticity',
		label: 'Chromaticity',
		scope: 'report',
		hint: 'CIE 1931 and u′v′ diagrams of all measurements',
	},
	{
		id: 'ssi',
		label: 'Spectral similarity',
		scope: 'report',
		hint: 'Spectra overlaid and the SSI matrix (2 or more)',
	},
	{
		id: 'colour',
		label: 'Colour & correction',
		scope: 'sheet',
		hint: 'CCT, Duv, tint, ANSI bin, gels and lens filters',
	},
	{ id: 'spectrum', label: 'Spectrum', scope: 'sheet', hint: 'Relative spectral power distribution' },
	{ id: 'cri', label: 'CRI', scope: 'sheet', hint: 'CIE 13.3 Ra and R1–R14' },
	{ id: 'tm30', label: 'TM-30', scope: 'sheet', hint: 'Rf, Rg, colour vector graphic, hue-bin shifts' },
	{ id: 'tlci', label: 'TLCI', scope: 'sheet', hint: 'TLCI-2012 Qa, ColorChecker and colourist advice' },
	{
		id: 'circadian',
		label: 'Circadian',
		scope: 'sheet',
		hint: 'Melanopic EDI, α-opic quantities, EML and blue-light hazard',
	},
	{ id: 'plant', label: 'Plant lighting', scope: 'sheet', hint: 'PPFD, DLI, PAR irradiance and blue:red' },
	{
		id: 'survey',
		label: 'Illuminance survey',
		scope: 'report',
		hint: 'The Survey page’s grid: Ē, E_min, U₀ on the floor plan',
	},
	{ id: 'flicker', label: 'Flicker', scope: 'report', hint: 'The latest flicker capture (live only, not saved)' },
	{
		id: 'methods',
		label: 'Methods & notes',
		scope: 'report',
		hint: 'Instrument, standards and how to read the figures',
	},
] as const;
export type ReportSection = (typeof reportSections)[number]['id'];

export type ReportBranding = {
	company: string;
	/** Logo as a data URL, or empty. */
	logo: string;
	/** Accent colour, #rrggbb. */
	accent: string;
	title: string;
	project: string;
	client: string;
	location: string;
	author: string;
	notes: string;
};

export type ReportOptions = {
	branding: ReportBranding;
	sections: readonly ReportSection[];
	measurements: readonly Analysis[];
	/** CCT [K] to work out filter corrections to; none when null. */
	target: number | null;
	gelBrand: GelBrand;
	tintScale: TintScale;
	/** The latest flicker capture, if there is one. */
	flicker: FlickerResult | null;
	/** The illuminance survey, if one has been started. */
	survey: Survey | null;
	/** Draw the survey as the Survey page's smoothed hex view, rather than a cell per point. */
	surveyHex: boolean;
	/** Hours of light a day, for the daily light integral. */
	photoperiod: number;
	date: Date;
};

type Grade = 'good' | 'fair' | 'poor' | 'none';
const gradeColour: Record<Grade, string> = { good: '#2e7d32', fair: '#c77c02', poor: '#c62828', none: '#9aa3ad' };
const grade = (v: number | undefined, good: number, fair: number): Grade =>
	v === undefined || !Number.isFinite(v) ? 'none' : v >= good ? 'good' : v >= fair ? 'fair' : 'poor';

const raGrade = (v?: number) => grade(v, 90, 80);
const r9Grade = (v?: number) => grade(v, 50, 0);
const rfGrade = (v?: number) => grade(v, 90, 80);
const tlciGrade = (v?: number) => grade(v, 85, 75);
const ssiGrade = (v?: number) => grade(v, 85, 70);

const signed = (v: number, d: number) =>
	Number.isFinite(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}` : DASH;

const dateFmt = (t: number | Date) =>
	new Date(t).toLocaleString(undefined, {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
	});
const dayFmt = (t: Date) => t.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

const sourceLabel = (a: Analysis) =>
	a.m.source === 'ref'
		? 'Standard illuminant (computed)'
		: a.m.source === 'live'
			? 'Live reading (not saved)'
			: 'Light Master III reading';

const isMeasured = (a: Analysis) => a.m.source !== 'ref';

/** A badge with a value coloured by its grade. */
const badge = (v: string, g: Grade) => `<span class="badge ${g}">${esc(v)}</span>`;

function tintText(a: Analysis, scale: TintScale) {
	const t = tintOn(scale, a.m.meas);
	const f = tintFormat[scale];
	return Number.isFinite(t) ? `${signed(t, f.digits)}${f.unit ? ` ${f.unit}` : ''}` : DASH;
}

/** The figures a measurement is known by, as tiles. */
function keyFigures(a: Analysis) {
	const { meas } = a.m;
	const tile = (label: string, value: string, unit = '', g: Grade = 'none', sub = '') =>
		`<div class="tile ${g}"><div class="tile-label">${esc(label)}</div><div class="tile-value">${esc(value)}<span class="unit">${esc(unit)}</span></div>${sub ? `<div class="tile-sub">${sub}</div>` : ''}</div>`;
	const Ra = a.cri?.R[0];
	const R9 = a.cri?.R[9];
	return `<div class="tiles">
		${isMeasured(a) ? tile('Illuminance', fmt(meas.Lux, meas.Lux < 100 ? 1 : 0), 'lx', 'none', `${fmt(meas.Lux / 10.764, 1)} fc`) : tile('Illuminance', DASH, '', 'none', 'relative spectrum')}
		${tile('CCT', fmt(meas.CCT), 'K', 'none', a.ansi ? `ANSI ${esc(a.ansi)}` : 'outside ANSI bins')}
		${tile('Duv', fmt(meas.Duv, 4), '', Math.abs(meas.Duv) <= 0.006 ? 'good' : 'fair')}
		${tile('CRI Ra', fmt(Ra), '', raGrade(Ra), `R9 ${fmt(R9)}`)}
		${tile('TM-30 Rf', fmt(a.tm30?.Rf), '', rfGrade(a.tm30?.Rf), `Rg ${fmt(a.tm30?.Rg)}`)}
		${tile('TLCI', fmt(a.tlci?.Q), '', tlciGrade(a.tlci?.Q))}
	</div>`;
}

function summaryTable(ms: readonly Analysis[], tintScale: TintScale) {
	const rows = ms
		.map((a, i) => {
			const { meas } = a.m;
			return `<tr>
			<td><span class="dot" style="background:${seriesColour(i)}"></span>${i + 1}</td>
			<td class="name">${esc(a.m.name)}<div class="sub">${esc(isMeasured(a) ? dateFmt(a.m.created) : 'standard illuminant')}</div></td>
			<td class="num">${isMeasured(a) ? fmt(meas.Lux, meas.Lux < 100 ? 1 : 0) : DASH}</td>
			<td class="num">${fmt(meas.CCT)}</td>
			<td class="num">${fmt(meas.Duv, 4)}</td>
			<td class="num">${esc(tintText(a, tintScale))}</td>
			<td class="num">${badge(fmt(a.cri?.R[0]), raGrade(a.cri?.R[0]))}</td>
			<td class="num">${badge(fmt(a.cri?.R[9]), r9Grade(a.cri?.R[9]))}</td>
			<td class="num">${badge(fmt(a.tm30?.Rf), rfGrade(a.tm30?.Rf))}</td>
			<td class="num">${fmt(a.tm30?.Rg)}</td>
			<td class="num">${badge(fmt(a.tlci?.Q), tlciGrade(a.tlci?.Q))}</td>
		</tr>`;
		})
		.join('');
	return `<table class="data summary">
		<thead><tr><th>#</th><th>Measurement</th><th class="num">E<sub>v</sub> [lx]</th><th class="num">CCT [K]</th><th class="num">Duv</th><th class="num">Tint</th><th class="num">Ra</th><th class="num">R9</th><th class="num">Rf</th><th class="num">Rg</th><th class="num">TLCI</th></tr></thead>
		<tbody>${rows}</tbody>
	</table>
	<p class="legend"><span class="badge good">good</span> <span class="badge fair">fair</span> <span class="badge poor">poor</span>
	Ra ≥ 90 / ≥ 80 · R9 ≥ 50 / ≥ 0 · Rf ≥ 90 / ≥ 80 · TLCI ≥ 85 / ≥ 75. Tint on the ${esc(tintScales.find((s) => s.value === tintScale)?.label ?? tintScale)} scale.</p>`;
}

function chromaticitySection(ms: readonly Analysis[]) {
	const points: ChromaPoint[] = ms.map((a, i) => ({
		label: String(i + 1),
		x: a.m.meas.Ex,
		y: a.m.meas.Ey,
		colour: seriesColour(i),
	}));
	const rows = ms
		.map(
			(
				a,
				i
			) => `<tr><td><span class="dot" style="background:${seriesColour(i)}"></span>${i + 1}</td><td class="name">${esc(a.m.name)}</td>
			<td class="num">${fmt(a.m.meas.Ex, 4)}</td><td class="num">${fmt(a.m.meas.Ey, 4)}</td>
			<td class="num">${fmt(a.upvp[0], 4)}</td><td class="num">${fmt(a.upvp[1], 4)}</td>
			<td class="num">${fmt(a.m.meas.CCT)}</td><td class="num">${fmt(a.m.meas.Duv, 4)}</td><td>${esc(a.ansi ?? '—')}</td><td class="num">${esc(a.macadam ? `${fmt(a.macadam.steps, 1)} · ${a.macadam.ellipse.label}` : DASH)}</td></tr>`
		)
		.join('');
	return `<section class="block">
		<h2>Chromaticity</h2>
		<div class="row two">
			<figure>${cie1931(points)}<figcaption>CIE 1931 (x, y) with the Planckian locus.</figcaption></figure>
			<figure>${uvCloseUp(points)}<figcaption>CIE 1976 (u′, v′) close-up. Shaded: Duv within ±0.006 (ANSI C78.377). Ellipses: 3 and 7 MacAdam steps (ANSI C78.376).</figcaption></figure>
		</div>
		<table class="data compact">
			<thead><tr><th>#</th><th>Measurement</th><th class="num">x</th><th class="num">y</th><th class="num">u′</th><th class="num">v′</th><th class="num">CCT [K]</th><th class="num">Duv</th><th>ANSI bin</th><th class="num">SDCM</th></tr></thead>
			<tbody>${rows}</tbody>
		</table>
	</section>`;
}

function ssiSection(ms: readonly Analysis[]) {
	if (ms.length < 2) {
		return `<section class="block"><h2>Spectral similarity</h2><p class="muted">Select two or more measurements to compare their spectra.</p></section>`;
	}
	const mat = ms.map((a) => ms.map((b) => (a === b ? 100 : ssi(a.ssiSpd, b.ssiSpd))));
	const head = ms
		.map((_, i) => `<th class="num"><span class="dot" style="background:${seriesColour(i)}"></span>${i + 1}</th>`)
		.join('');
	const rows = mat
		.map(
			(row, i) =>
				`<tr><th><span class="dot" style="background:${seriesColour(i)}"></span>${i + 1} <span class="name">${esc(ms[i].m.name)}</span></th>${row
					.map((v, j) =>
						i === j
							? '<td class="num diag">—</td>'
							: `<td class="num heat" style="--v:${Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : 0}">${fmt(v)}</td>`
					)
					.join('')}</tr>`
		)
		.join('');
	return `<section class="block">
		<h2>Spectral similarity</h2>
		<figure>${spectraOverlay(ms.map((a) => ({ name: a.m.name, spd: a.spd })))}<figcaption>Relative spectra, each scaled to a peak of 1.</figcaption></figure>
		<table class="data matrix"><thead><tr><th>SSI (row as reference)</th>${head}</tr></thead><tbody>${rows}</tbody></table>
		<p class="legend">Spectral Similarity Index (AMPAS): 100 is an identical spectrum. ${badge('≥ 85', ssiGrade(90))} close match, ${badge('70–85', 'fair')} visible differences on camera likely.</p>
	</section>`;
}

function colourBlock(a: Analysis, o: ReportOptions) {
	const { meas } = a.m;
	const rows: [string, string][] = [
		['CCT', `${fmt(meas.CCT)} K`],
		['Duv', fmt(meas.Duv, 4)],
		['Tint', tintText(a, o.tintScale)],
		['CIE 1931 x, y', `${fmt(meas.Ex, 4)}, ${fmt(meas.Ey, 4)}`],
		['CIE 1976 u′, v′', `${fmt(a.upvp[0], 4)}, ${fmt(a.upvp[1], 4)}`],
		['ANSI C78.377 bin', a.ansi ?? 'outside'],
		['MacAdam (ANSI C78.376)', macadamText(a)],
	];
	let corr = '';
	if (o.target && meas.CCT > 0) {
		const c = correction(meas.CCT, meas.Duv, o.target);
		const cc = ccForDuv(c.duv, o.target);
		const gels = suggestGels(c.mired, cc, o.gelBrand);
		const lens = cameraFilters(c.mired, cc);
		const corrRows: [string, string][] = [
			['Shift', `${signed(c.mired, 0)} mired · ${gelText(c.mired)}`],
			[
				'Green–magenta',
				Math.abs(c.duv) < 0.0005
					? 'none needed'
					: `${signed(cc, 1)} CC (${cc > 0 ? 'minus green' : 'plus green'})`,
			],
			...gels.map((g) => [`${g.brand} gels`, suggestionText(g)] as [string, string]),
			['Lens filters', `${lens.lb}${lens.wratten ? ` (Wratten ${lens.wratten})` : ''} · ${lens.cc}`],
		];
		corr = `<div><h4>Correction to ${o.target} K</h4><table class="kv">${corrRows
			.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
			.join('')}</table></div>`;
	}
	return `<section class="block">
		<h3>Colour &amp; correction</h3>
		<div class="row two">
			<div><table class="kv">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table></div>
			${corr}
		</div>
	</section>`;
}

function spectrumBlock(a: Analysis, colour: string) {
	const note =
		a.m.source === 'ref'
			? 'Tabulated spectrum, 5 nm steps.'
			: 'Spectrum estimated from the sensor’s six channels (dots), joined by a spline.';
	return `<section class="block">
		<h3>Spectral power distribution</h3>
		<figure>${spectrumChart(a.spd, a.m.source === 'ref' ? null : a.samples, { colour })}<figcaption>${esc(note)}</figcaption></figure>
	</section>`;
}

function criBlock(a: Analysis, accent: string) {
	if (!a.cri) return '';
	const R = a.cri.R;
	return `<section class="block">
		<h3>Colour rendering (CIE 13.3)</h3>
		<div class="metric-head">
			<div class="big ${raGrade(R[0])}">${fmt(R[0])}<small>Ra</small></div>
			<div class="big ${r9Grade(R[9])}">${fmt(R[9])}<small>R9 · strong red</small></div>
			<div class="big none">${fmt(R.slice(1, 15).reduce((s, v) => s + v, 0) / 14)}<small>Re (R1–R14)</small></div>
		</div>
		<figure>${criBars(R.slice(0, 15), accent)}</figure>
	</section>`;
}

function tm30Block(a: Analysis) {
	const t = a.tm30;
	if (!t) return '';
	return `<section class="block">
		<h3>ANSI/IES TM-30-18</h3>
		<div class="row cvg">
			<figure>${tm30Cvg(t)}<figcaption>Colour vector graphic. Black: reference; red: this light.</figcaption></figure>
			<div>
				<div class="metric-head">
					<div class="big ${rfGrade(t.Rf)}">${fmt(t.Rf)}<small>Rf · fidelity</small></div>
					<div class="big none">${fmt(t.Rg)}<small>Rg · gamut</small></div>
					<div class="big none">${fmt(t.RfSkin)}<small>Rf skin</small></div>
				</div>
				<h4>Local chroma shift R<sub>cs,h</sub></h4>
				<figure>${tm30ChromaBars(t)}</figure>
				<h4>Fidelity by hue R<sub>f,h</sub></h4>
				<figure>${tm30FidelityBars(t)}</figure>
			</div>
		</div>
	</section>`;
}

function tlciBlock(a: Analysis) {
	const r = a.tlci;
	if (!r) return '';
	const verdict =
		r.Q >= 85
			? 'Broadcast quality: a colourist would not need to correct it.'
			: r.Q >= 75
				? 'Minor correction needed in grading.'
				: r.Q >= 50
					? 'Noticeable colour errors; needs a colourist.'
					: 'Poor: hard to correct.';
	const advice = r.advice
		.map(
			(ad) =>
				`<tr${ad.measured ? '' : ' class="muted"'}><th>${esc(ad.sector)}</th><td>${esc(adviceText(ad.L))}</td><td>${esc(adviceText(ad.C))}</td><td>${esc(adviceText(ad.H))}</td></tr>`
		)
		.join('');
	return `<section class="block">
		<h3>Television lighting (TLCI-2012)</h3>
		<div class="row cvg">
			<figure>${tlciChecker(r)}<figcaption>ColorChecker under the reference (${esc(r.reference.name)}), this light inset. Dashed: not counted.</figcaption></figure>
			<div>
				<div class="metric-head">
					<div class="big ${tlciGrade(r.Q)}">${fmt(r.Q)}<small>TLCI Qa</small></div>
					<div class="big none">${fmt(r.dEa, 2)}<small>ΔE*a</small></div>
				</div>
				<p>${esc(verdict)}</p>
				<h4>Colourist advice</h4>
				<table class="data compact advice"><thead><tr><th>Hue</th><th>Luma</th><th>Chroma</th><th>Hue</th></tr></thead><tbody>${advice}</tbody></table>
			</div>
		</div>
	</section>`;
}

function macadamText(a: Analysis) {
	if (!a.macadam) return DASH;
	const { ellipse, steps } = a.macadam;
	return `${fmt(steps, 1)} steps from ${ellipse.label}${steps > 7 ? ' (outside 7 steps)' : ''}`;
}

/** A row of small figures: label, value and a note under it. */
const figures = (items: [string, string, string?, Grade?][]) =>
	`<div class="figs">${items
		.map(
			([label, value, note, g]) =>
				`<div class="fig ${g ?? 'none'}"><div class="tile-label">${esc(label)}</div><div class="fig-value">${esc(value)}</div>${note ? `<div class="tile-sub">${esc(note)}</div>` : ''}</div>`
		)
		.join('')}</div>`;

function circadianBlock(a: Analysis) {
	const nv = a.nonVisual;
	if (!nv) return '';
	const measured = isMeasured(a);
	const medi = nv.edi.mel;
	const maxTime = Number.isFinite(nv.blueMaxTime)
		? `${fmt(nv.blueMaxTime, nv.blueMaxTime < 10 ? 1 : 0)} s`
		: 'no limit';
	const head = measured
		? figures([
				['Melanopic EDI', `${fmt(medi, medi < 10 ? 1 : 0)} lx`, mediAdvice(medi)],
				['EML', `${fmt(nv.eml, nv.eml < 10 ? 1 : 0)}`, 'WELL equivalent melanopic lux'],
				['Melanopic DER', fmt(nv.der.mel, 3), 'D65 = 1'],
				['Blue-light hazard E_B', `${fmt(nv.blueHazard * 1000, 1)} mW/m²`, `small source: ${maxTime}`],
			])
		: figures([
				['Melanopic DER', fmt(nv.der.mel, 3), 'D65 = 1'],
				['Melanopic ELR', `${fmt(nv.elr.mel, 3)} mW/lm`],
				['Blue-light efficacy K_B,v', `${fmt(nv.blueEfficacy, 3)} mW/lm`],
				['mEDI at 100 lx', `${fmt(medi, 0)} lx`, 'relative spectrum'],
			]);
	const values = measured ? nv.edi : nv.der;
	const max = Math.max(...alphaOpics.map((k) => values[k]));
	return `<section class="block">
		<h3>Circadian &amp; non-visual (CIE S 026)</h3>
		${head}
		<div class="row two">
			<figure>${alphaOpicBars(values, measured ? (max < 10 ? 1 : 0) : 3, measured ? ' lx' : '')}<figcaption>${measured ? 'α-opic equivalent daylight illuminances (EDI).' : 'α-opic daylight efficacy ratios (DER): D65 = 1.'}</figcaption></figure>
			<table class="kv">
				${alphaOpics.map((k) => `<tr><th>${esc(k === 'mel' ? 'Melanopic' : k === 'rh' ? 'Rhodopic' : `${k[0].toUpperCase()}-cone`)}</th><td>${measured ? `${fmt(nv.irradiance[k], 1)} mW/m²` : `${fmt(nv.elr[k], 3)} mW/lm`}</td></tr>`).join('')}
			</table>
		</div>
	</section>`;
}

function plantBlock(a: Analysis, hours: number) {
	const p = a.plant;
	if (!p) return '';
	const measured = isMeasured(a);
	const shares = {
		blue: (100 * p.pfd.blue) / p.pfd.par,
		green: (100 * p.pfd.green) / p.pfd.par,
		red: (100 * p.pfd.red) / p.pfd.par,
	};
	const head = measured
		? figures([
				['PPFD', `${fmt(p.ppfd, p.ppfd < 10 ? 2 : 1)} µmol/m²/s`],
				['DLI', `${fmt(dli(p.ppfd, hours), 2)} mol/m²/d`, `${hours} h a day`],
				['PAR irradiance', `${fmt(p.parIrradiance, 2)} W/m²`],
				['PPFD per klx', fmt(p.ppfdPerKlux, 1), 'for this spectrum'],
				['Blue : red', fmt(p.blueRed, 2)],
			])
		: figures([
				['PPFD per klx', fmt(p.ppfdPerKlux, 1), 'for this spectrum'],
				['Blue : red', fmt(p.blueRed, 2)],
			]);
	return `<section class="block">
		<h3>Plant lighting</h3>
		${head}
		<figure>${bandBar(shares, { w: 680 })}<figcaption>Share of PPFD in each band.</figcaption></figure>
	</section>`;
}

function surveySection(sv: Survey | null, accent: string, hex: boolean) {
	const st = sv ? surveyStats(sv) : null;
	if (!sv || !st?.n) {
		return `<section class="block"><h2>Illuminance survey</h2><p class="muted">No survey readings: take them on the Survey page first.</p></section>`;
	}
	const u0g: Grade = grade(st.u0, 0.6, 0.4);
	const ref = referenceLux(sv);
	const order = walkOrder(sv);
	const refText = ref.point != null ? `point ${order.indexOf(ref.point) + 1} (REF)` : 'the average';
	const view = hex ? 'Smoothed between the readings, fading where few are near.' : 'One cell per grid point.';
	const hasCct = Number.isFinite(st.cctMin) && st.cctMax > st.cctMin;
	return `<section class="block">
		<h2>Illuminance survey</h2>
		${figures([
			['Average Ē', `${fmt(st.avg, 0)} lx`, `${st.n} of ${sv.points.length} points`],
			['E min', `${fmt(st.min, 0)} lx`, 'dashed ring'],
			['E max', `${fmt(st.max, 0)} lx`],
			['Uniformity U₀', fmt(st.u0, 2), 'E_min / Ē', u0g],
			['E min / E max', fmt(st.ud, 2)],
			['Range', `${fmtStops(stopsFrom(st.max, st.min))} stops`, `E_max over E_min`],
			[
				'CCT range',
				Number.isFinite(st.cctMin) ? `${fmt(st.cctMin)}–${fmt(st.cctMax)} K` : DASH,
				Number.isFinite(st.miredSpread) ? `${fmt(st.miredSpread, 0)} mired apart` : '',
			],
		])}
		<figure>${surveyMap(sv, st, accent, { hex, maxH: 400 })}<figcaption>Illuminance [lx] on the floor plan, REF outlined, ${esc(sv.width)} × ${esc(sv.length)} m, near wall at the bottom; darker is brighter. ${view} Grid after EN 12464-1.</figcaption></figure>
		<div class="row two">
			<figure><h4>Stops from ${esc(refText)}${ref.point == null ? `, ${fmt(ref.lux, 0)} lx` : ''}</h4>${surveyMap(sv, st, accent, { view: 'stops', hex, w: 330, maxH: 240 })}<figcaption><span class="dot" style="background:#d1902a"></span>brighter <span class="dot" style="background:#4a6fd1"></span>darker. One stop is twice the light.</figcaption></figure>
			${hasCct ? `<figure><h4>CCT [K] against the mean</h4>${surveyMap(sv, st, accent, { view: 'cct', hex, w: 330, maxH: 240 })}<figcaption><span class="dot" style="background:#e07b2c"></span>warmer <span class="dot" style="background:#5b72d6"></span>cooler than the mean, in mired.</figcaption></figure>` : ''}
		</div>
	</section>`;
}

function measurementSheet(a: Analysis, i: number, count: number, o: ReportOptions) {
	const s = new Set(o.sections);
	const colour = seriesColour(i);
	const blocks = [
		s.has('colour') ? colourBlock(a, o) : '',
		s.has('spectrum') ? spectrumBlock(a, colour) : '',
		s.has('cri') ? criBlock(a, o.branding.accent) : '',
		s.has('tm30') ? tm30Block(a) : '',
		s.has('tlci') ? tlciBlock(a) : '',
		s.has('circadian') ? circadianBlock(a) : '',
		s.has('plant') ? plantBlock(a, o.photoperiod) : '',
	].join('');
	return `<article class="sheet">
		${runningHead(o)}
		<header class="sheet-title">
			<div class="num-chip" style="background:${colour}">${i + 1}</div>
			<div>
				<div class="eyebrow">Measurement ${i + 1} of ${count} · ${esc(sourceLabel(a))}</div>
				<h2>${esc(a.m.name)}</h2>
				${isMeasured(a) ? `<div class="muted">${esc(dateFmt(a.m.created))}</div>` : ''}
			</div>
		</header>
		${keyFigures(a)}
		${blocks}
	</article>`;
}

function flickerSection(f: FlickerResult | null, accent: string) {
	if (!f?.wave.length) {
		return `<section class="block"><h2>Flicker</h2><p class="muted">No flicker capture: measure on the Flicker page first. Flicker readings are not saved with measurements.</p></section>`;
	}
	const fft = calcFft(f.wave);
	const risk = f.detected && Number.isFinite(f.fc) ? flickerRisk(f.fc, f.fluDepth) : 'none';
	const riskText = { none: 'No observable effect (NOEL)', low: 'Low risk', high: 'High risk' }[risk];
	const riskGrade: Grade = risk === 'none' ? 'good' : risk === 'low' ? 'fair' : 'poor';
	const rows: [string, string][] = [
		['Flicker detected', f.detected ? 'yes' : 'no'],
		[
			'Frequency',
			Number.isFinite(f.fc)
				? `${fmt(f.fc, 1)} Hz`
				: Number.isFinite(f.fcBelow)
					? `below ${fmt(f.fcBelow, 1)} Hz`
					: DASH,
		],
		['Percent flicker', `${fmt(f.fluDepth, 1)} %`],
		['Flicker index', fmt(f.flickerIndex, 3)],
		['Mean illuminance', `${fmt(f.Lux, 0)} lx`],
		['CCT', `${fmt(f.CCT)} K`],
		['Capture', `${fmt(f.freqDiv, 0)} ms, ${f.wave.length} samples`],
	];
	return `<section class="block">
		<h2>Flicker</h2>
		<div class="metric-head">
			<div class="big ${riskGrade}">${esc(riskText)}<small>IEEE 1789-2015</small></div>
		</div>
		<figure>${flickerWave(f.wave, f.freqDiv, accent)}<figcaption>Illuminance through the capture.</figcaption></figure>
		${fft.length > 1 ? `<figure>${flickerFft(fft, 1e3 / f.freqDiv, f.detected ? f.fc : Number.NaN, accent)}<figcaption>Spectrum (FFT) of the capture, mean removed: the amplitude of each frequency component, up to ${fmt(nyquist(f.freqDiv) / 1e3, 1)} kHz. Dashed: the flicker frequency.</figcaption></figure>` : ''}
		<table class="kv">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
	</section>`;
}

function methodsSection() {
	return `<section class="block methods">
		<h2>Methods &amp; notes</h2>
		<dl>
			<dt>Instrument</dt><dd>Opple Light Master III, a six-channel spectral sensor with photopic illuminance and colour readings. Spectra of its readings are estimated from the six channels, so the colour rendering metrics computed from them are indicative and can differ from a spectroradiometer’s.</dd>
			<dt>CCT, Duv</dt><dd>Correlated colour temperature and distance from the Planckian locus in CIE 1960 (u, v). Positive Duv is greenish, negative magenta. ANSI C78.377 bins allow Duv within about ±0.006.</dd>
			<dt>CRI</dt><dd>CIE 13.3-1995 general colour rendering index Ra (mean of R1–R8) and special indices R9–R14. R9 rates saturated red, important for skin tones.</dd>
			<dt>TM-30</dt><dd>ANSI/IES TM-30-18: fidelity Rf (0–100) and gamut Rg (100 = the reference’s saturation) over 99 colour evaluation samples, with local chroma shifts by hue bin.</dd>
			<dt>TLCI</dt><dd>EBU Tech 3355 Television Lighting Consistency Index: how a standard camera renders a ColorChecker under the light compared with a reference.</dd>
			<dt>SSI</dt><dd>Academy Spectral Similarity Index: how closely one spectrum matches another, 100 being identical.</dd>
			<dt>Flicker</dt><dd>Percent flicker and flicker index from a temporal capture of illuminance, rated against the IEEE 1789-2015 recommended practice.</dd>
			<dt>MacAdam</dt><dd>Steps (SDCM) from the nearest ANSI C78.376 lamp ellipse in CIE 1931 (x, y). Lamps within 3 steps look alike side by side; 7 steps is the classic binning limit.</dd>
			<dt>Circadian</dt><dd>CIE S 026 α-opic equivalent daylight (D65) illuminances. Melanopic EDI is rated against Brown et al. (2022): at least 250 lx in the day, at most 10 lx in the evening and 1 lx at night, at the eye. EML is the WELL Building Standard’s equivalent melanopic lux. Blue-light hazard follows IEC TR 62778 and the ICNIRP limits for small sources.</dd>
			<dt>Plant</dt><dd>Photosynthetic photon flux density over 400–700 nm (ISO 23539), from the illuminance and the spectrum. DLI is PPFD held for the photoperiod.</dd>
			<dt>Survey</dt><dd>EN 12464-1 grid: Ē the mean illuminance, U₀ = E<sub>min</sub> / Ē. Required U₀ depends on the task area, typically 0.40–0.70.</dd>
			<dt>Gels</dt><dd>Corrections use the makers’ nominal mired and CC ratings. Real gels shift a little with the source’s spectrum.</dd>
		</dl>
	</section>`;
}

function runningHead(o: ReportOptions) {
	const b = o.branding;
	return `<div class="running">
		<div class="brand-mini">${b.logo ? `<img src="${esc(b.logo)}" alt="">` : ''}<span>${esc(b.company)}</span></div>
		<div>${esc(b.title)}${b.project ? ` · ${esc(b.project)}` : ''}</div>
	</div>`;
}

function cover(o: ReportOptions) {
	const b = o.branding;
	const meta: [string, string][] = (
		[
			['Project', b.project],
			['Client', b.client],
			['Location', b.location],
			['Prepared by', b.author],
			['Date', dayFmt(o.date)],
			['Measurements', String(o.measurements.length)],
		] as [string, string][]
	).filter(([, v]) => v);
	return `<header class="cover">
		<div class="cover-band">
			<div class="brand">${b.logo ? `<img src="${esc(b.logo)}" alt="">` : ''}${b.company ? `<span>${esc(b.company)}</span>` : ''}</div>
			<div class="kind">Lighting measurement report</div>
		</div>
		<h1>${esc(b.title || 'Lighting measurement report')}</h1>
		<table class="meta">${meta.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
		${b.notes ? `<div class="notes">${esc(b.notes).replace(/\n/g, '<br>')}</div>` : ''}
	</header>`;
}

/** CSS `content` string: quotes and backslashes escaped. */
const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

function styles(o: ReportOptions) {
	const accent = /^#[0-9a-f]{6}$/i.test(o.branding.accent) ? o.branding.accent : '#1f4e79';
	const foot = [o.branding.company, o.branding.title].filter(Boolean).join(' · ');
	return `
@page { size: A4; margin: 14mm 14mm 16mm;
	@bottom-left { content: ${cssString(foot)}; font: 8pt/1 "Helvetica Neue", Helvetica, Arial, sans-serif; color: #6b7480; }
	@bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt/1 "Helvetica Neue", Helvetica, Arial, sans-serif; color: #6b7480; }
}
:root { --accent: ${accent}; --ink: #1d232b; --muted: #6b7480; --line: #e3e6ea; --soft: color-mix(in srgb, var(--accent) 7%, white); }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 9.5pt/1.45 "Helvetica Neue", Helvetica, Arial, sans-serif; color: var(--ink); font-variant-numeric: tabular-nums; background: #fff; }
h1, h2, h3, h4 { margin: 0; font-weight: 600; letter-spacing: -0.01em; }
h1 { font-size: 24pt; line-height: 1.15; margin: 10mm 0 6mm; color: var(--ink); }
h2 { font-size: 14pt; margin-bottom: 3mm; }
h3 { font-size: 11pt; margin-bottom: 2.5mm; padding-bottom: 1.5mm; border-bottom: 1.5px solid var(--accent); color: var(--accent); }
h4 { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 3mm 0 1.5mm; }
p { margin: 0 0 2mm; }
.muted { color: var(--muted); }
sub { font-size: .7em; text-transform: none; }
.sheet { break-before: page; }
.sheet:first-child { break-before: auto; }
.block { break-inside: avoid; margin: 0 0 6mm; }
figure { margin: 0; break-inside: avoid; }
figure svg { width: 100%; height: auto; display: block; }
figure svg.plan { width: auto; max-width: 100%; margin: 0 auto; }
figcaption { font-size: 7.5pt; color: var(--muted); margin-top: 1mm; }
.row { display: grid; gap: 6mm; align-items: start; }
.row.two { grid-template-columns: 1fr 1fr; }
.row.cvg { grid-template-columns: 44% 1fr; }

.chart text { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; fill: var(--ink); }
.chart .tick { font-size: 9px; fill: #6b7480; }
.chart .tick.strong { font-weight: 700; fill: var(--ink); }
.chart .tick.small, .chart .value.small { font-size: 7.5px; }
.chart .value { font-size: 9.5px; font-weight: 600; }
.chart .axis-title { font-size: 9.5px; fill: #6b7480; }

.cover { margin-bottom: 8mm; }
.cover-band { display: flex; justify-content: space-between; align-items: center; padding: 5mm 6mm; background: var(--accent); color: #fff; border-radius: 3mm; }
.cover-band .brand { display: flex; align-items: center; gap: 4mm; font-size: 13pt; font-weight: 600; }
.cover-band .brand img { max-height: 14mm; max-width: 50mm; background: #fff; padding: 1.5mm; border-radius: 1.5mm; }
.cover-band .kind { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .14em; opacity: .85; }
table.meta { border-collapse: collapse; margin-bottom: 5mm; }
table.meta th { text-align: left; font-weight: 500; color: var(--muted); padding: 1mm 8mm 1mm 0; font-size: 9pt; }
table.meta td { padding: 1mm 0; font-size: 10pt; }
.notes { border-left: 3px solid var(--accent); background: var(--soft); padding: 3mm 4mm; border-radius: 0 2mm 2mm 0; }

.running { display: flex; justify-content: space-between; align-items: center; font-size: 8pt; color: var(--muted); padding-bottom: 2mm; margin-bottom: 5mm; border-bottom: 1px solid var(--line); }
.brand-mini { display: flex; align-items: center; gap: 2mm; font-weight: 600; color: var(--ink); }
.brand-mini img { max-height: 6mm; max-width: 24mm; }
.sheet-title { display: flex; gap: 4mm; align-items: center; margin-bottom: 4mm; }
.sheet-title h2 { margin: 0; font-size: 16pt; }
.eyebrow { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); }
.num-chip { width: 11mm; height: 11mm; border-radius: 50%; color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 13pt; flex: none; }

.tiles { display: grid; grid-template-columns: repeat(6, 1fr); gap: 2.5mm; margin-bottom: 6mm; break-inside: avoid; }
.tile { border: 1px solid var(--line); border-top: 3px solid var(--accent); border-radius: 1.5mm; padding: 2mm 2.5mm; background: #fff; }
.tile.good { border-top-color: #2e7d32; } .tile.fair { border-top-color: #c77c02; } .tile.poor { border-top-color: #c62828; }
.tile-label { font-size: 7pt; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.tile-value { font-size: 15pt; font-weight: 600; line-height: 1.2; }
.tile-value .unit { font-size: 8pt; font-weight: 500; color: var(--muted); margin-left: 1mm; }
.tile-sub { font-size: 7.5pt; color: var(--muted); }

.figs { display: grid; grid-template-columns: repeat(auto-fit, minmax(30mm, 1fr)); gap: 2.5mm; margin-bottom: 3mm; }
.fig { border-left: 3px solid var(--accent); padding: 1mm 0 1mm 2.5mm; }
.fig.good { border-left-color: #2e7d32; } .fig.fair { border-left-color: #c77c02; } .fig.poor { border-left-color: #c62828; }
.fig-value { font-size: 12.5pt; font-weight: 600; line-height: 1.25; }
.metric-head { display: flex; gap: 6mm; margin-bottom: 2mm; flex-wrap: wrap; }
.big { font-size: 20pt; font-weight: 700; line-height: 1.1; display: flex; flex-direction: column; }
.big small { font-size: 7.5pt; font-weight: 500; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
.big.good { color: ${gradeColour.good}; } .big.fair { color: ${gradeColour.fair}; } .big.poor { color: ${gradeColour.poor}; } .big.none { color: var(--ink); }

table.data { width: 100%; border-collapse: collapse; font-size: 8.5pt; break-inside: auto; }
table.data th { text-align: left; font-weight: 600; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); border-bottom: 1.5px solid var(--ink); padding: 1.5mm 1.5mm; }
table.data td { padding: 1.6mm 1.5mm; border-bottom: 1px solid var(--line); vertical-align: middle; }
table.data tr { break-inside: avoid; }
table.data tbody tr:nth-child(even) td { background: #fafbfc; }
table.data .num { text-align: right; }
table.data .name { font-weight: 500; }
table.data .sub { font-size: 7pt; color: var(--muted); font-weight: 400; }
table.data.compact td { padding: 1mm 1.5mm; }
table.data.advice td { font-family: ui-monospace, Menlo, monospace; text-align: center; }
table.data.advice tr.muted td { color: #b0b7bf; }
table.data tbody th { font-size: 8.5pt; text-transform: none; letter-spacing: 0; color: var(--ink); font-weight: 500; border-bottom: 1px solid var(--line); }
table.matrix th .name { font-weight: 400; text-transform: none; letter-spacing: 0; color: var(--ink); }
table.matrix td.heat { background: color-mix(in srgb, var(--accent) calc(var(--v) * 45%), white) !important; }
table.matrix td.diag { color: #b0b7bf; }
.dot { display: inline-block; width: 2.4mm; height: 2.4mm; border-radius: 50%; margin-right: 1.5mm; vertical-align: 0; }
.badge { display: inline-block; min-width: 9mm; text-align: center; padding: .3mm 1.5mm; border-radius: 1mm; font-weight: 600; font-size: 8pt; }
.badge.good { background: #e6f2e7; color: #1f5e23; } .badge.fair { background: #fdf0dc; color: #8a5700; } .badge.poor { background: #fbe3e3; color: #9b1c1c; } .badge.none { color: var(--muted); }
.legend { font-size: 7.5pt; color: var(--muted); margin-top: 2mm; }

table.kv { border-collapse: collapse; width: 100%; font-size: 9pt; }
table.kv th { text-align: left; font-weight: 500; color: var(--muted); padding: 1.2mm 4mm 1.2mm 0; width: 40%; vertical-align: top; border-bottom: 1px solid var(--line); }
table.kv td { padding: 1.2mm 0; border-bottom: 1px solid var(--line); }

.methods dl { display: grid; grid-template-columns: 26mm 1fr; gap: 2mm 5mm; margin: 0; font-size: 8.5pt; }
.methods dt { font-weight: 600; color: var(--accent); }
.methods dd { margin: 0; }
.empty { padding: 30mm 0; text-align: center; color: var(--muted); }

@media screen {
	body { background: #3a3d42; padding: 8mm 0; }
	.doc > * { width: 210mm; min-height: 297mm; margin: 0 auto 8mm; padding: 14mm; background: #fff; box-shadow: 0 2mm 8mm rgba(0,0,0,.35); }
	.doc > .sheet { break-before: auto; }
}
`;
}

/** The complete report as an HTML document. */
export function buildReport(o: ReportOptions): string {
	const s = new Set(o.sections);
	const ms = o.measurements;
	const sheetSections = reportSections.filter((r) => r.scope === 'sheet' && s.has(r.id));
	const first = [
		cover(o),
		s.has('summary') && ms.length
			? `<section class="block"><h2>Summary</h2>${summaryTable(ms, o.tintScale)}</section>`
			: '',
		!ms.length ? '<p class="empty">No measurements selected.</p>' : '',
	].join('');
	const comparison = [
		s.has('chromaticity') && ms.length ? chromaticitySection(ms) : '',
		s.has('ssi') && ms.length ? ssiSection(ms) : '',
	].join('');
	const pages = [
		`<article class="sheet">${first}</article>`,
		comparison ? `<article class="sheet">${runningHead(o)}${comparison}</article>` : '',
		sheetSections.length ? ms.map((a, i) => measurementSheet(a, i, ms.length, o)).join('') : '',
		s.has('survey')
			? `<article class="sheet">${runningHead(o)}${surveySection(o.survey, o.branding.accent, o.surveyHex)}</article>`
			: '',
		s.has('flicker') || s.has('methods')
			? `<article class="sheet">${runningHead(o)}${s.has('flicker') ? flickerSection(o.flicker, o.branding.accent) : ''}${s.has('methods') ? methodsSection() : ''}</article>`
			: '',
	].join('');
	const title = [o.branding.title || 'Lighting measurement report', o.branding.project].filter(Boolean).join(' – ');
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${styles(o)}</style></head><body><main class="doc">${pages}</main></body></html>`;
}
