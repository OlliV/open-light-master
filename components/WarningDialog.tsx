import { Button, Dialog } from 'components/ui';

export default function WarningDialog({
	title,
	show,
	handleCancel,
	handleContinue,
	children: message,
}: {
	title: string;
	show: boolean;
	handleCancel: (e?: any) => void;
	handleContinue: (e?: any) => void;
	children?: any;
}) {
	return (
		<Dialog
			open={show}
			onOpenChange={(open) => !open && handleCancel()}
			title={title}
			description={message || ''}
			actions={
				<>
					<Button onClick={handleCancel}>Cancel</Button>
					<Button variant="primary" onClick={handleContinue} autoFocus>
						Continue
					</Button>
				</>
			}
		/>
	);
}
