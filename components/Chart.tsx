import {
	BarElement,
	CategoryScale,
	Chart as ChartJS,
	Filler,
	Legend,
	LinearScale,
	LineElement,
	LogarithmicScale,
	PointElement,
	RadialLinearScale,
	type ScriptableContext,
	type ScriptableScaleContext,
	Title,
	Tooltip,
} from 'chart.js';
import Annotation from 'chartjs-plugin-annotation';
import Datalabels from 'chartjs-plugin-datalabels';
import { chartColors, chartFont } from 'lib/chartTheme';
import type { ComponentProps } from 'react';
import { Bar as BarChart, Line as LineChart, Scatter as ScatterChart } from 'react-chartjs-2';

export type ScatterDataset = Parameters<typeof ScatterChart>[0]['data']['datasets'][0];

const customCanvasBackgroundColor = {
	id: 'customCanvasBackgroundColor',
	beforeDraw: (chart, args, options) => {
		const { ctx } = chart;
		// Transparent by default so the chart sits on the EVA-UI card.
		if (!options.color) return;
		ctx.save();
		ctx.globalCompositeOperation = 'destination-over';
		ctx.fillStyle = options.color;
		ctx.fillRect(0, 0, chart.width, chart.height);
		ctx.restore();
	},
};

function pointRotationAuto(ctx: ScriptableContext<'line'>) {
	const i = ctx.dataIndex;
	const { data } = ctx.dataset;
	const point1 = data[i];
	const point2 = i >= data.length - 1 && i > 0 ? data[i - 1] : i > 0 && data.length > 0 ? data[i + 1] : point1;
	if (point1 === point2 || typeof point1 === 'number' || typeof point2 === 'number') {
		return 0;
	}

	const dx = point2.x - point1.x;
	const dy = point2.y - point1.y;
	return 180 - (180 / Math.PI) * Math.atan2(Math.abs(dx), Math.abs(dy));
}

function gridColorAuto({ tick }: ScriptableScaleContext) {
	return tick.value === 0 ? chartColors.line2 : chartColors.line;
}

function makeChartTitle(title: string): {
	display: boolean;
	text: string;
	position: 'bottom';
	padding: { top: number; bottom: number };
} {
	return {
		display: true,
		text: title,
		position: 'bottom',
		// The title box takes lineHeight + top + bottom padding. Zero padding keeps the chart area
		// as small as possible (no aspect ratio shift) without pulling the title up over the x-axis title.
		padding: {
			top: 0,
			bottom: 0,
		},
	};
}

ChartJS.register(
	Annotation,
	BarElement,
	CategoryScale,
	customCanvasBackgroundColor,
	Datalabels,
	Filler,
	Legend,
	LineElement,
	LinearScale,
	LogarithmicScale,
	PointElement,
	RadialLinearScale,
	Title,
	Tooltip
);

ChartJS.defaults.color = chartColors.muted;
ChartJS.defaults.borderColor = chartColors.line;
ChartJS.defaults.font.family = chartFont;
ChartJS.defaults.plugins.tooltip.backgroundColor = chartColors.card2;
ChartJS.defaults.plugins.tooltip.borderColor = chartColors.line2;
ChartJS.defaults.plugins.tooltip.borderWidth = 1;
ChartJS.defaults.plugins.tooltip.cornerRadius = 0;
ChartJS.defaults.plugins.tooltip.titleColor = chartColors.ink;
ChartJS.defaults.plugins.tooltip.bodyColor = chartColors.ink;
ChartJS.defaults.plugins.title.color = chartColors.muted;
ChartJS.defaults.set('plugins.datalabels', { color: chartColors.muted });

// Each canvas is a bloom source for the EVA-UI WebGPU post layer: the plotted
// data glows in the Modern and Mono themes.
function Bar(props: ComponentProps<typeof BarChart>) {
	return <BarChart data-bloom="" {...props} />;
}
function Line(props: ComponentProps<typeof LineChart>) {
	return <LineChart data-bloom="" {...props} />;
}
function Scatter(props: ComponentProps<typeof ScatterChart>) {
	return <ScatterChart data-bloom="" {...props} />;
}

export { Bar, gridColorAuto, Line, makeChartTitle, pointRotationAuto, Scatter };
