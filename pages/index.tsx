import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { Page } from 'components/ui';
import { Aperture, AudioWaveform, Brackets, ChartColumn, Contrast, Diff, Lightbulb, Rainbow } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

function MenuItem({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
	return (
		<Link href={href} className="olm-menu-item">
			{icon}
			{children}
		</Link>
	);
}

export default function Home() {
	return (
		<Page>
			<MyHead />
			<Title disableBack>OLM</Title>
			<nav className="olm-menu" aria-label="Tools">
				<MenuItem href="/exposure" icon={<Aperture />}>
					Exposure
				</MenuItem>
				<MenuItem href="/wb" icon={<Lightbulb />}>
					WB
				</MenuItem>
				<MenuItem href="/cri" icon={<Rainbow />}>
					CRI
				</MenuItem>
				<MenuItem href="/color" icon={<Contrast />}>
					Color
				</MenuItem>
				<MenuItem href="/spectrum" icon={<ChartColumn />}>
					Spectrum
				</MenuItem>
				<MenuItem href="/ssi" icon={<Diff />}>
					SSI
				</MenuItem>
				<MenuItem href="/text" icon={<Brackets />}>
					Text
				</MenuItem>
				<MenuItem href="/flicker" icon={<AudioWaveform />}>
					Flicker
				</MenuItem>
			</nav>
		</Page>
	);
}
