import { CircleHelp } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from './controls';
import { Jp } from './Jp';
import { Dialog } from './overlays';

/** What a graph is for and how to read and use it, shown by the graph's help button. */
export type GraphHelpEntry = {
	title: string;
	jp?: string;
	/** one or two sentences: what the graph shows and why you'd look at it */
	about: string;
	/** how to read it: axes, marks, colours */
	read: readonly string[];
	/** how to use it: controls, typical tasks, caveats */
	use?: readonly string[];
};

/** A question-mark button that opens a dialog describing a graph. */
export function GraphHelpButton({ help, className }: { help: GraphHelpEntry; className?: string }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<IconButton size="small" className={className} label={`About ${help.title}`} onClick={() => setOpen(true)}>
				<CircleHelp />
			</IconButton>
			<Dialog
				open={open}
				onOpenChange={setOpen}
				size="md"
				title={
					<>
						{help.title}
						{help.jp && <Jp className="olm-help-jp">{help.jp}</Jp>}
					</>
				}
				description={help.about}
				actions={
					<Button variant="primary" onClick={() => setOpen(false)} autoFocus>
						Close
					</Button>
				}
			>
				<div className="olm-help">
					<h3>How to read it</h3>
					<ul>
						{help.read.map((t) => (
							<li key={t}>{t}</li>
						))}
					</ul>
					{help.use && help.use.length > 0 && (
						<>
							<h3>How to use it</h3>
							<ul>
								{help.use.map((t) => (
									<li key={t}>{t}</li>
								))}
							</ul>
						</>
					)}
				</div>
			</Dialog>
		</>
	);
}
