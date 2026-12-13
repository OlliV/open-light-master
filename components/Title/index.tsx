import MeasControl from 'components/MeasControl';
import { IconButton, Jp, Spacer } from 'components/ui';
import { ChevronFirst, FileText, Settings } from 'lucide-react';
import { useRouter } from 'next/router';
import Notifications from './Notifications';
import PowerStatus from './PowerStatus';

export default function Title({
	disableBack,
	href,
	jp,
	children,
}: {
	disableBack?: boolean;
	href?: string;
	/** Japanese secondary title, EVA-UI style */
	jp?: string;
	children: any;
}) {
	const router = useRouter();

	const goBack = () => {
		if (disableBack) return;
		if (href) {
			router.push(href);
		} else {
			router.back();
		}
	};

	return (
		<>
			{/* data-bloom-occlude: an opaque bar, nothing scrolled under it glows through */}
			<header className="olm-appbar" data-bloom-occlude="">
				<IconButton
					label="Back"
					disabled={disableBack}
					onClick={goBack}
					style={disableBack ? { visibility: 'hidden' } : undefined}
				>
					<ChevronFirst />
				</IconButton>
				{/* on a narrow bar the Japanese title drops out first, then the English one is cut short */}
				<h1 className="olm-appbar-title">
					<span className="olm-appbar-name">{children}</span>
					{jp && <Jp className="olm-appbar-jp">{jp}</Jp>}
				</h1>
				<Spacer />
				<MeasControl />
				<PowerStatus />
				<IconButton label="Open report" onClick={() => router.push('/report')}>
					<FileText />
				</IconButton>
				<IconButton label="Open settings" onClick={() => router.push('/setup')}>
					<Settings />
				</IconButton>
				<Notifications />
			</header>
			<div className="olm-appbar-offset" />
		</>
	);
}
