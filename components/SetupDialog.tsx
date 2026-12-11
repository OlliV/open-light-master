import { Button, Dialog } from 'components/ui';
import { type ReactNode, useState } from 'react';

export default function SetupDialog({
	btnText,
	title,
	children,
}: {
	btnText: ReactNode;
	title: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);

	return (
		<>
			<Button variant="nominal" onClick={() => setOpen(true)}>
				{btnText}
			</Button>
			<Dialog
				open={open}
				onOpenChange={setOpen}
				title={title}
				size="md"
				actions={<Button onClick={() => setOpen(false)}>Close</Button>}
			>
				{children}
			</Dialog>
		</>
	);
}
