import { exportGraph } from 'lib/exportGraph';
import { ImageDown } from 'lucide-react';
import { type HTMLAttributes, useRef, useState } from 'react';
import { IconButton } from './controls';
import { GraphHelpButton, type GraphHelpEntry } from './GraphHelp';

/**
 * A graph with buttons in its top-right corner: one that explains the graph, if `help` is given,
 * and one that saves it as a black-and-white JPEG (lib/exportGraph), or in colour with `keepColor`. The help button is always
 * faintly visible; the save button shows on hover or focus, and stays faint on touch screens.
 * `name` titles the file; `notes`, if any, are text lines printed under the graph (read when the
 * button is pressed). The buttons aren't part of the export.
 */
export function Exportable({
	name,
	notes,
	help,
	keepColor,
	className,
	children,
	...props
}: HTMLAttributes<HTMLDivElement> & {
	name: string;
	notes?: readonly string[];
	help?: GraphHelpEntry;
	/** Export in colour, for a graph whose colours are what it shows. */
	keepColor?: boolean;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [busy, setBusy] = useState(false);
	return (
		<div ref={ref} className={['olm-exportable', className].filter(Boolean).join(' ')} {...props}>
			{children}
			<div className="olm-graph-tools">
				{help && <GraphHelpButton help={help} className="olm-graph-btn olm-help-btn" />}
				<IconButton
					size="small"
					className="olm-graph-btn olm-export-btn"
					label={`Save ${name} as a ${keepColor ? 'colour' : 'B&W'} JPEG`}
					disabled={busy}
					onClick={async () => {
						if (!ref.current) return;
						setBusy(true);
						try {
							await exportGraph(ref.current, name, notes, { color: keepColor });
						} catch (e) {
							console.error('Graph export failed', e);
						} finally {
							setBusy(false);
						}
					}}
				>
					<ImageDown />
				</IconButton>
			</div>
		</div>
	);
}
