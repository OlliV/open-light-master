import { ChartBox, type GraphHelpEntry, Jp } from 'components/ui';
import type { ReactNode } from 'react';

/**
 * A chart on an instrument's scope with a caption above it, English and Japanese as on the CRI
 * phase plot, and an optional status at the right of the caption row. It can be saved as a
 * black-and-white JPEG named `${exportPrefix} ${caption}`, with `exportNotes` printed under it.
 */
export default function ScopeChart({
	caption,
	jp,
	status,
	note,
	exportPrefix,
	exportNotes,
	help,
	children,
}: {
	caption: string;
	jp: string;
	status?: ReactNode;
	/** lines under the caption row: how the reading was taken, and any caveats */
	note?: ReactNode;
	/** the page's name, leading the exported file's name */
	exportPrefix: string;
	/** text lines printed under the graph when it is exported */
	exportNotes?: readonly string[];
	/** what the chart is for: adds a help button */
	help?: GraphHelpEntry;
	children: ReactNode;
}) {
	return (
		<div className="olm-chart-frame">
			<div className="olm-chart-head">
				<span className="olm-chart-cap">
					{caption}
					<Jp className="olm-chart-cap-jp">{jp}</Jp>
				</span>
				{status}
			</div>
			{note && <div className="olm-chart-note">{note}</div>}
			<ChartBox exportName={`${exportPrefix} ${caption}`} exportNotes={exportNotes} help={help}>
				{children}
			</ChartBox>
		</div>
	);
}
