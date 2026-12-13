import MyHead from 'components/MyHead';
import Title from 'components/Title';
import { MenuItem, Page } from 'components/ui';
import {
	Aperture,
	AudioWaveform,
	Brackets,
	ChartColumn,
	Clapperboard,
	Contrast,
	Diff,
	Lightbulb,
	Map as MapIcon,
	Palette,
	Rainbow,
	Sprout,
	SunMoon,
} from 'lucide-react';

export default function Home() {
	return (
		<Page data-fit="">
			<MyHead />
			<Title disableBack jp="分光照度計">
				OLM
			</Title>
			<nav className="olm-menu" aria-label="Tools">
				<div className="olm-menu-grid">
					<MenuItem href="/exposure" jp="露出" icon={<Aperture />}>
						Exposure
					</MenuItem>
					<MenuItem href="/wb" jp="色温度" icon={<Lightbulb />}>
						WB
					</MenuItem>
					<MenuItem href="/cri" jp="演色評価数" icon={<Rainbow />}>
						CRI
					</MenuItem>
					<MenuItem href="/tm30" jp="演色性評価" icon={<Palette />}>
						TM-30
					</MenuItem>
					<MenuItem href="/tlci" jp="テレビ照明" icon={<Clapperboard />}>
						TLCI
					</MenuItem>
					<MenuItem href="/color" jp="色彩" icon={<Contrast />}>
						Color
					</MenuItem>
					<MenuItem href="/spectrum" jp="分光分布" icon={<ChartColumn />}>
						Spectrum
					</MenuItem>
					<MenuItem href="/circadian" jp="非視覚" icon={<SunMoon />}>
						Circadian
					</MenuItem>
					<MenuItem href="/ssi" jp="分光類似度" icon={<Diff />}>
						SSI
					</MenuItem>
					<MenuItem href="/plant" jp="植物育成" icon={<Sprout />}>
						Plant
					</MenuItem>
					<MenuItem href="/survey" jp="照度分布" icon={<MapIcon />}>
						Survey
					</MenuItem>
					<MenuItem href="/text" jp="測定値" icon={<Brackets />}>
						Text
					</MenuItem>
					<MenuItem href="/flicker" jp="明滅" icon={<AudioWaveform />}>
						Flicker
					</MenuItem>
				</div>
			</nav>
		</Page>
	);
}
