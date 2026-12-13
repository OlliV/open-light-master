/**
 * Exports a graph on the page as a black-and-white JPEG for reports and print.
 *
 * Chart.js charts are drawn again off screen at the export resolution, from the chart's own
 * config, so the picture is sharp and the chart on screen is left alone. SVG graphs are
 * serialised with their computed styles inlined, then drawn at the same resolution.
 *
 * The app draws light ink on a dark card. The export maps that to paper: the card becomes white
 * and full-strength ink black, with everything between in proportion to the pixel's strongest
 * colour channel. That prints a pale sample colour (a CRI bar, the spectrum's rainbow) as dark as
 * white ink, where its luminance would print it near white; faint lines and fills stay light.
 * Colours that only differ in hue end up as the same grey.
 *
 * A graph whose colours are the content (the TLCI ColorChecker) can ask for a colour export
 * instead: drawn as on screen, on white where the graph itself has no background.
 */
import { Chart, type ChartType } from 'chart.js';
import { chartColors, chartFont } from 'lib/chartTheme';
import downloadBlob from 'lib/download_blob';

/** Width of the exported picture [px]: enough for a page-wide figure, small enough to mail. */
export const exportWidth = 1200;
const jpegQuality = 0.9;

/** Strength (0…255, the strongest channel) of the card the graphs sit on, and of full ink. */
const paperLevel = strengthOf(chartColors.card);
const inkLevel = strengthOf(chartColors.ink);

function strengthOf(hex: string) {
	const n = Number.parseInt(hex.slice(1), 16);
	return Math.max((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** A canvas of the given size in device pixels. */
function makeCanvas(width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(width);
	canvas.height = Math.round(height);
	return canvas;
}

/** A Chart.js chart drawn again at `scale` times its on-screen size, on a transparent canvas. */
function renderChart(chart: Chart, scale: number) {
	const { width, height } = chart;
	// Not responsive, Chart.js lays the chart out at the canvas's size, the on-screen size in CSS
	// pixels, and draws it at devicePixelRatio times that.
	const canvas = makeCanvas(width, height);
	const holder = document.createElement('div');
	holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;`;
	holder.appendChild(canvas);
	document.body.appendChild(holder);
	const copy = new Chart(canvas, {
		type: (chart.config as { type: ChartType }).type,
		data: chart.config.data,
		options: {
			...chart.config.options,
			animation: false,
			responsive: false,
			maintainAspectRatio: false,
			devicePixelRatio: scale,
			events: [],
		},
		plugins: chart.config.plugins,
	});
	try {
		// Chart.js rounds its pixel size down: draw onto exactly the asked size
		const out = makeCanvas(width * scale, height * scale);
		out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
		return out;
	} finally {
		copy.destroy();
		holder.remove();
	}
}

/** Style properties that decide how an SVG element looks. */
const svgStyleProps = [
	'fill',
	'fill-opacity',
	'stroke',
	'stroke-opacity',
	'stroke-width',
	'stroke-dasharray',
	'stroke-linecap',
	'stroke-linejoin',
	'opacity',
	'display',
	'visibility',
	'font-family',
	'font-size',
	'font-weight',
	'letter-spacing',
	'text-anchor',
	'dominant-baseline',
	'text-transform',
] as const;

/**
 * The part of an SVG graph to export, in its user units: its viewBox widened to everything drawn,
 * since labels may hang outside the viewBox on screen (overflow: visible).
 */
function svgFrame(svg: SVGSVGElement) {
	const vb = svg.viewBox.baseVal;
	const { width, height } = svg.getBoundingClientRect();
	const box = vb?.width ? vb : { x: 0, y: 0, width, height };
	const drawn = svg.getBBox();
	const pad = 0.01 * box.width;
	const x0 = Math.min(box.x, drawn.x - pad);
	const y0 = Math.min(box.y, drawn.y - pad);
	const x1 = Math.max(box.x + box.width, drawn.x + drawn.width + pad);
	const y1 = Math.max(box.y + box.height, drawn.y + drawn.height + pad);
	return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** An SVG graph drawn `outWidth` pixels wide, its styles inlined. */
async function renderSvg(svg: SVGSVGElement, outWidth: number) {
	const frame = svgFrame(svg);
	const width = outWidth;
	const height = (outWidth * frame.height) / frame.width;
	const copy = svg.cloneNode(true) as SVGSVGElement;
	const from = [svg, ...svg.querySelectorAll('*')];
	const to = [copy, ...copy.querySelectorAll('*')];
	from.forEach((el, i) => {
		const style = getComputedStyle(el);
		const target = to[i] as SVGElement;
		target.removeAttribute('class');
		target.setAttribute(
			'style',
			svgStyleProps
				.map((p) => {
					const v = style.getPropertyValue(p);
					// text-transform does nothing in an SVG image: apply it to the text itself
					if (p === 'text-transform' && v === 'uppercase' && el.childNodes.length) {
						for (const node of target.childNodes) {
							if (node.nodeType === Node.TEXT_NODE) node.textContent = node.textContent.toUpperCase();
						}
					}
					return v ? `${p}:${v}` : '';
				})
				.filter(Boolean)
				.join(';')
		);
	});
	copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
	copy.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
	copy.setAttribute('width', String(width));
	copy.setAttribute('height', String(height));
	const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
	try {
		const img = new Image();
		img.src = url;
		await img.decode();
		const out = makeCanvas(width, height);
		out.getContext('2d').drawImage(img, 0, 0, out.width, out.height);
		return out;
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** Light ink on a transparent canvas → dark ink on white paper, in greys. */
function toPaper(src: HTMLCanvasElement) {
	const out = makeCanvas(src.width, src.height);
	const ctx = out.getContext('2d');
	ctx.fillStyle = chartColors.card;
	ctx.fillRect(0, 0, out.width, out.height);
	ctx.drawImage(src, 0, 0);
	const img = ctx.getImageData(0, 0, out.width, out.height);
	const px = img.data;
	const span = inkLevel - paperLevel;
	for (let i = 0; i < px.length; i += 4) {
		const l = Math.max(px[i], px[i + 1], px[i + 2]);
		const v = Math.round(255 * Math.min(Math.max(1 - (l - paperLevel) / span, 0), 1));
		px[i] = px[i + 1] = px[i + 2] = v;
		px[i + 3] = 255;
	}
	ctx.putImageData(img, 0, 0);
	return out;
}

/** The graph as drawn, in colour, with white where it is transparent. */
function onWhite(src: HTMLCanvasElement) {
	const out = makeCanvas(src.width, src.height);
	const ctx = out.getContext('2d');
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, out.width, out.height);
	ctx.drawImage(src, 0, 0);
	return out;
}

/** Size [px] of the text lines under an exported graph, at `exportWidth`. */
const notePx = 22;

/** The paper with text lines under the graph, in black: readouts the graph alone doesn't show. */
function withNotes(paper: HTMLCanvasElement, notes: readonly string[]) {
	const lineHeight = Math.round(notePx * 1.5);
	const pad = Math.round(notePx * 0.8);
	const out = makeCanvas(paper.width, paper.height + 2 * pad + notes.length * lineHeight);
	const ctx = out.getContext('2d');
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, out.width, out.height);
	ctx.drawImage(paper, 0, 0);
	ctx.fillStyle = '#000';
	ctx.font = `${notePx}px ${chartFont}`;
	ctx.textBaseline = 'middle';
	notes.forEach((line, i) => {
		ctx.fillText(line, pad, paper.height + pad + (i + 0.5) * lineHeight, out.width - 2 * pad);
	});
	return out;
}

/** A file name from the graph's name and the time: `olm-spectrum-2026-12-13T08-03-59.jpg`. */
function fileName(name: string) {
	const slug = name
		.normalize('NFKD')
		.replace(/[^\w]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase();
	const time = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
	return `olm-${slug || 'graph'}-${time}.jpg`;
}

/**
 * Exports the graph inside `root`, a Chart.js canvas or an SVG, as a black-and-white JPEG
 * `exportWidth` pixels wide, and downloads it. `notes` are text lines printed under the graph.
 * With `color`, the graph keeps its colours.
 */
export async function exportGraph(
	root: HTMLElement,
	name: string,
	notes: readonly string[] = [],
	{ color = false }: { color?: boolean } = {}
) {
	const canvas = root.querySelector('canvas');
	const chart = canvas && Chart.getChart(canvas);
	let picture: HTMLCanvasElement;
	if (chart) {
		picture = renderChart(chart, exportWidth / chart.width);
	} else {
		const svg = root.querySelector('svg:not(.lucide)') as SVGSVGElement | null;
		if (!svg) throw new Error('Nothing to export: no chart or SVG graph here');
		picture = await renderSvg(svg, exportWidth);
	}
	const paper = color ? onWhite(picture) : toPaper(picture);
	const blob = await new Promise<Blob>((resolve, reject) =>
		(notes.length ? withNotes(paper, notes) : paper).toBlob(
			(b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))),
			'image/jpeg',
			jpegQuality
		)
	);
	downloadBlob(blob, fileName(name));
}
