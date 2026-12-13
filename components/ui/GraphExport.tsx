import { exportGraph } from 'lib/exportGraph';
import { ImageDown } from 'lucide-react';
import { type HTMLAttributes, useRef, useState } from 'react';
import { IconButton } from './controls';

/**
 * A graph with a button in its top-right corner that saves it as a black-and-white JPEG
 * (lib/exportGraph). The button shows on hover or focus; on touch screens it stays faintly
 * visible. `name` titles the file; `notes`, if any, are text lines printed under the graph (read
 * when the button is pressed).
 */
export function Exportable({
	name,
	notes,
	className,
	children,
	...props
}: HTMLAttributes<HTMLDivElement> & { name: string; notes?: readonly string[] }) {
	const ref = useRef<HTMLDivElement>(null);
	const [busy, setBusy] = useState(false);
	return (
		<div ref={ref} className={['olm-exportable', className].filter(Boolean).join(' ')} {...props}>
			{children}
			<IconButton
				size="small"
				className="olm-export-btn"
				label={`Save ${name} as a B&W JPEG`}
				disabled={busy}
				onClick={async () => {
					if (!ref.current) return;
					setBusy(true);
					try {
						await exportGraph(ref.current, name, notes);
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
	);
}
