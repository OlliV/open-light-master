/**
 * Chart colours from the EVA-UI Modern theme (components/evangelion/styles/
 * evangelion-themes.css). Canvases can't read CSS variables, so the values
 * are repeated here, the same way EVA-UI's own canvases use theme.tsx skins.
 */
export const chartColors = Object.freeze({
	/** foreground: axes titles, outlines, reference curves */
	ink: '#fafafa',
	/** muted foreground: tick labels, secondary curves */
	muted: '#9f9fa9',
	/** hairlines: grid */
	line: 'rgba(255, 255, 255, 0.1)',
	/** stronger hairline: zero axis, rings */
	line2: 'rgba(255, 255, 255, 0.28)',
	/** the live measurement */
	live: '#d5b465',
	liveFill: 'rgba(213, 180, 101, 0.35)',
	/** alarm */
	alert: '#e0361c',
	/** second series */
	blue: '#8f9bdc',
	/** recalled points: the recall blue, dimmed so the live point stays the brightest */
	blueDim: 'rgba(143, 155, 220, 0.55)',
	/** card surface, for fills that sit on the card */
	card: '#18181b',
	card2: '#27272a',
});

export const chartFont = 'Geist, ui-sans-serif, system-ui, sans-serif';
