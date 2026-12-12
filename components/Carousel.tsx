import { IconButton, playSfx } from 'components/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Children, type PointerEvent, type ReactNode, useRef, useState } from 'react';

/**
 * A minimal sliding carousel with prev/next buttons (shown on hover) and
 * indicator bars, styled with the EVA-UI tokens.
 */
export default function Carousel({ children }: { children: ReactNode }) {
	const slides = Children.toArray(children);
	const [selected, setActive] = useState(0);
	const n = slides.length;
	// The slides can change (a page may add or drop one as space allows): stay on a real one.
	const active = Math.min(selected, n - 1);
	// a new slide is a new choice: the arrows, dots and swipes all play the select cue
	const go = (i: number) => {
		const next = ((i % n) + n) % n;
		if (next !== active) playSfx('select');
		setActive(next);
	};
	// Touch screens have no hover for the arrows: a horizontal swipe changes the slide.
	const swipe = useRef<{ x: number; y: number } | null>(null);
	const onPointerDown = (e: PointerEvent) => {
		if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY };
	};
	const onPointerUp = (e: PointerEvent) => {
		const s = swipe.current;
		swipe.current = null;
		if (!s) return;
		const dx = e.clientX - s.x;
		if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(e.clientY - s.y)) go(active + (dx < 0 ? 1 : -1));
	};

	return (
		<div className="olm-carousel">
			<div
				className="olm-carousel-viewport"
				onPointerDown={onPointerDown}
				onPointerUp={onPointerUp}
				onPointerCancel={() => {
					swipe.current = null;
				}}
			>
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
							<IconButton label="Previous" sfx={false} onClick={() => go(active - 1)}>
								<ChevronLeft />
							</IconButton>
						</div>
						<div className="olm-carousel-nav" style={{ right: 0 }}>
							<IconButton label="Next" sfx={false} onClick={() => go(active + 1)}>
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
