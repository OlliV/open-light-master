import { IconButton } from 'components/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Children, type ReactNode, useState } from 'react';

/**
 * A minimal sliding carousel with prev/next buttons (shown on hover) and
 * indicator bars, styled with the EVA-UI tokens.
 */
export default function Carousel({ children }: { children: ReactNode }) {
	const slides = Children.toArray(children);
	const [active, setActive] = useState(0);
	const n = slides.length;
	const go = (i: number) => setActive(((i % n) + n) % n);

	return (
		<div className="olm-carousel">
			<div className="olm-carousel-viewport">
				<div className="olm-carousel-track" style={{ transform: `translateX(-${active * 100}%)` }}>
					{slides.map((slide, i) => (
						<div key={i} className="olm-carousel-slide" aria-hidden={i !== active} inert={i !== active}>
							{slide}
						</div>
					))}
				</div>
				{n > 1 && (
					<>
						<div className="olm-carousel-nav" style={{ left: 0 }}>
							<IconButton label="Previous" onClick={() => go(active - 1)}>
								<ChevronLeft />
							</IconButton>
						</div>
						<div className="olm-carousel-nav" style={{ right: 0 }}>
							<IconButton label="Next" onClick={() => go(active + 1)}>
								<ChevronRight />
							</IconButton>
						</div>
					</>
				)}
			</div>
			{n > 1 && (
				<div className="olm-carousel-dots">
					{slides.map((_, i) => (
						<button
							key={i}
							type="button"
							className="olm-carousel-dot"
							aria-label={`Slide ${i + 1}`}
							aria-current={i === active}
							onClick={() => go(i)}
						/>
					))}
				</div>
			)}
		</div>
	);
}
