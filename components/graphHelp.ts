import type { GraphHelpEntry } from 'components/ui';
import { fullCtb, fullCto, sdcmStep } from 'lib/wb';

/** What each graph in the app is for, and how to read and use it: shown by its help button. */
export const graphHelp = {
	criVectors: {
		title: 'CRI colour vectors',
		jp: '色ベクトル',
		about: 'How the light shifts the colour of each CRI test sample compared with a reference light of the same CCT, in the style of a vectorscope or the TM-30 colour vector graphic.',
		read: [
			'The centre is neutral grey. Each test sample (R1–R8, or R1–R14) is an arrow, in its own colour: it starts where the sample sits under the reference light and ends where it sits under the measured light.',
			'Direction around the centre is hue, distance from it saturation. An arrow pointing outward means the light renders that colour more saturated; inward, duller; sideways, with a shifted hue.',
			'Short arrows mean faithful colour rendering.',
			'R9, the saturated red, sits far out; with MAG ×2 it falls outside the view and is left out.',
		],
		use: [
			'R9–R14 adds the six extra samples: strong red, yellow, green and blue, skin tone and leaf green.',
			'MAG ×2 magnifies the view with R9–R14 on, to show small shifts.',
			'Look for a pattern rather than single points: a light that dulls reds and greens, for example, makes the shape flatter along that axis.',
		],
	},
	criBars: {
		title: 'CRI Ri bars',
		jp: '演色評価数',
		about: 'The general colour rendering index Ra and the special indices R1–R14 of the light, each on a scale where 100 means the sample looks as it does under the reference light.',
		read: [
			'Ra is the mean of R1–R8. The other bars are the individual samples; they can go below zero.',
			'R9 (saturated red) is the one Ra leaves out, and the one many LEDs render worst: check it for skin tones, food and textiles.',
			'With a recalled reading, its bars are drawn as blue outlines over the live ones, to compare two lights.',
		],
		use: [
			'Common targets: Ra ≥ 80 for general lighting, Ra ≥ 90 with R9 > 50 for good colour, Ra ≥ 95 for critical colour work.',
			'Turn on R9–R14 to see the extra samples.',
		],
	},
	criDelta: {
		title: 'CRI ΔRi',
		jp: '演色差',
		about: 'How alike two lights render colours: for each sample, the difference between the live Ri and the recalled reading’s Ri.',
		read: [
			'Each lead is one sample. It sits at ±0 when both lights render that sample alike, and bends up or down by the difference, up to ±20.',
			'The band marks ±5: samples beyond it render visibly differently.',
			'A lead pinned to the edge is off the scale.',
		],
		use: [
			'Recall a saved measurement in Memory to compare with. Nothing is drawn until one is recalled.',
			'Useful for matching lamps from different batches or makers, beyond what Ra alone shows.',
		],
	},
	measuredSpd: {
		title: 'Measured SPD',
		jp: '分光分布',
		about: 'The light’s spectral power as the meter measures it: the readings of its six colour channels.',
		read: [
			'Each bar is one channel, at 450, 500, 550, 570, 600 and 650 nm, coloured by its wavelength.',
			'The bars are scaled to the same total, so they compare the shape of spectra, not how bright the lights are.',
			'Recalled readings are drawn beside the live one, to compare spectra.',
		],
		use: [
			'This is what the sensor actually saw: use it to check the interpolated curve against the real data.',
			'Six channels can’t resolve narrow peaks: a spike and a broad hump can read the same.',
		],
	},
	interpolatedSpd: {
		title: 'Interpolated SPD',
		jp: '補間分布',
		about: 'A smooth spectral power distribution across the visible range, estimated from the six measured channels.',
		read: [
			'Wavelength runs across, relative power up. The curve is an estimate: between and beyond the channels it is filled in, not measured.',
			'Recalled readings are drawn as extra curves.',
		],
		use: [
			'Good for seeing the overall shape: a warm light rises toward red, a cool one has more blue; a typical white LED shows a blue peak and a broad phosphor hump.',
			'Don’t read fine detail or exact peak wavelengths from it: the meter has only six channels.',
		],
	},
	hueSat: {
		title: 'Hue vs Sat',
		jp: '色相と彩度',
		about: 'The colour of the light itself: its hue as an angle and its saturation as the distance from the centre.',
		read: [
			'The centre is neutral white (D65). The pointer’s distance from it is the light’s saturation, its angle the hue, and its colour roughly the light’s colour.',
			'The curve joins the light’s six channel readings, each drawn in the direction of its wavelength’s hue: it leans toward the colours the light is strong in.',
		],
		use: [
			'Use it for coloured light, such as stage, RGB or signal lighting. A white light sits near the centre; for white balance use the WB page instead.',
		],
	},
	cie1931: {
		title: 'CIE 1931 chromaticity diagram',
		jp: '色度図',
		about: 'Where the light’s colour sits among all the colours people can see, on the standard CIE 1931 (x, y) chromaticity diagram.',
		read: [
			'The horseshoe is the spectral locus: pure single-wavelength colours, marked in nm. Every visible colour lies inside it.',
			'The curve through the middle is the Planckian locus, the colours of glowing objects from 1000 K to 25000 K, with CCT ticks. The two curves beside it are Duv ±0.02.',
			'The yellow point is the live reading; blue points are recalled readings.',
			'Distances on this diagram don’t match how different colours look: the same distance is a small difference in green and a large one in blue.',
		],
		use: [
			'MAG ×2 magnifies the area around the Planckian locus.',
			'u′v′ switches to the CIE 1976 UCS diagram, where equal distances are closer to equal colour differences: better for judging how far apart two lights are.',
			'SDCM draws MacAdam ellipses. The six ANSI C78.376 white-light tolerances are 7-step ellipses around 2700–6500 K, with the nearest also at 3 steps, and the readout gives the light’s distance in steps from that centre. On the whole diagram, MacAdam’s 1942 ellipses are drawn ×10: the just-noticeable difference is small in blue and large in green.',
		],
	},
	cie1976: {
		title: 'CIE 1976 UCS diagram (u′v′)',
		jp: '均等色度図',
		about: 'Where the light’s colour sits on the CIE 1976 uniform chromaticity scale, where equal distances are closer to equal colour differences than on the 1931 diagram.',
		read: [
			'The horseshoe is the spectral locus, marked in nm. The curve through the middle is the Planckian locus with CCT ticks, between the Duv ±0.02 curves.',
			'The yellow point is the live reading; blue points are recalled readings.',
			'Colour differences in lighting (Δu′v′, MacAdam steps, ANSI bins) are measured on this diagram.',
		],
		use: [
			'MAG ×2 magnifies the area around the Planckian locus.',
			'Turn u′v′ off for the CIE 1931 (x, y) diagram, which most datasheets plot.',
			'SDCM draws the ANSI C78.376 MacAdam ellipses: nearly circles here, which is why a Δu′v′ circle of 0.0011 per step can stand in for them.',
		],
	},
	cctDuv: {
		title: 'CCT–Duv · ANSI C78.377',
		jp: '色度範囲',
		about: 'The light’s white point as CCT and Duv, against the ANSI C78.377 chromaticity bins that LED lamps are specified and sorted by.',
		read: [
			'CCT runs across on a mired scale, warm on the left, so equal steps look about equally different. Duv runs up and down: above zero is greenish, below zero pinkish.',
			'The flat line at Duv 0 is the Planckian locus; the dashed curve is daylight, a little above it.',
			'The boxes are the ANSI bins from 2700 K to 6500 K; the one the light is in is lit. The badge names it, or says the light is outside them all.',
			'The line under the caption gives the distance from the bin’s centre, or the nearest bin.',
		],
		use: [
			'Check whether a lamp meets its nominal CCT: a “3000 K” LED should land in the 3000 K box.',
			'Recalled readings are drawn in blue, to compare lamps.',
			'The 2200 K and 2500 K bins of later editions of the standard aren’t drawn.',
		],
	},
	colourMatch: {
		title: 'Colour match · SDCM',
		jp: '色差',
		about: 'How close the light’s colour is to a target, in MacAdam steps (SDCM): the usual measure of whether lamps look the same colour.',
		read: [
			'The cross is the target; the yellow point is the live reading. Axes are Δu′ and Δv′ from the target, in thousandths.',
			`The rings are 1 to 7 MacAdam steps. One step is drawn as a circle of Δu′v′ ${sdcmStep}, the simplification ENERGY STAR uses; real MacAdam ellipses are tilted and vary in size.`,
			'Up to about 1 step, two lights look the same; up to 3 steps, side by side they look very close; beyond 5–7, the difference is clear. The badge counts the steps.',
		],
		use: [
			'Pick a recalled reading as the target to match lamps against a reference lamp, or the ANSI centre to check a lamp against its nominal white.',
			'Recalled readings that aren’t the target are drawn in blue.',
			'Typical specifications: 3-step for good LED binning, 5-step for general lighting, 2-step or less for critical matching.',
		],
	},
	correction: {
		title: 'Correction · filter',
		jp: '補正',
		about: 'The filter that brings the light to a target white, as on a camera’s white-balance shift grid: amber–blue across, green–magenta up and down.',
		read: [
			'The cross is the target white on the Planckian locus; the yellow point is the correction the light needs to get there.',
			'Across: the mired shift. Right is warmer (CTO, amber), left cooler (CTB, blue). The vertical lines mark ¼, ½ and full gels.',
			'Up and down: the Duv change. Down removes green (minus-green, magenta filter), up adds green (plus-green).',
			'The badge gives the nearest gel to an eighth, for example “½ CTO”.',
		],
		use: [
			'Pick the target: 2700 K, 3200 K (tungsten film or camera preset), 4300 K, 5600 K (daylight) or 6500 K.',
			`Gel fractions are of LEE 204 full CTO (+${fullCto} mired) and LEE 201 full CTB (${fullCtb} mired); other makers’ gels differ by a few per cent.`,
			'Green correction is given as a Duv change and direction, not a filter number: filter strengths vary between makers.',
		],
	},
	trend: {
		title: 'CCT and Duv trend',
		jp: '推移',
		about: 'How the light’s CCT and Duv change over time while the meter measures: warm-up drift, dimming shifts and stability.',
		read: [
			'Time runs across from the first reading. CCT is the solid line on the left scale, Duv the dashed line on the right scale.',
			'The line under the caption gives the number of readings, the time span, and the mean and range of each.',
		],
		use: [
			'Leave the meter in place while it measures: LEDs often drift for several minutes after switching on.',
			'Clear starts again. Readings are kept only while this page is open, up to 3600.',
		],
	},
	flickerRisk: {
		title: 'Flicker risk · IEEE 1789',
		jp: '明滅危険度',
		about: 'Whether the light’s flicker is a health risk, by the IEEE 1789-2015 recommended practice: the measured modulation depth against the flicker frequency.',
		read: [
			'Frequency runs across and modulation depth up, both on log scales. The point is the measurement.',
			'The zones are No risk, Low risk and High risk. Their limits rise with frequency, with a step at 90 Hz; above 1250 Hz (low risk) and 3000 Hz (no risk) any modulation is allowed.',
			'The badge gives the verdict. “No flicker” means nothing stood out from the sensor noise; modulation is then shown as an upper bound.',
			'A Check badge means the result is less certain than it looks; the line under the caption says why.',
		],
		use: [
			'Use Auto sampling: it chooses the capture length and frequency range for the light.',
			'Mains-dimmed and cheap LED lights usually flicker at twice the mains frequency (100 or 120 Hz); PWM dimming often at hundreds of Hz to tens of kHz.',
		],
	},
	flickerWaveform: {
		title: 'Flicker waveform',
		jp: '波形',
		about: 'The light level over the capture, like an oscilloscope trace: the shape of the flicker.',
		read: [
			'Time runs across, illuminance up. The trace starts at zero lux, so the depth of the dips shows the modulation.',
			'A sine-like wave is typical of mains ripple; a square wave of PWM dimming.',
		],
		use: [
			'Cursors adds two time cursors, A and B. Drag them, click the plot to move the nearer one, or use the arrow keys (Shift for ten samples).',
			'The readout gives each cursor’s time and level, and Δt, 1/Δt and the level difference between them. Put the cursors one cycle apart and 1/Δt is the flicker frequency.',
			'Low sampling captures the longest time (150 ms); High the shortest (12 ms).',
		],
	},
	flickerSpectrum: {
		title: 'Flicker spectrum',
		jp: '周波数分析',
		about: 'The frequencies the light flickers at, from an FFT of the capture, like a spectrum analyser.',
		read: [
			'Frequency runs across, and each frequency’s amplitude in lux up.',
			'The tallest peak is the flicker frequency fc. Peaks at 2×, 3×… fc are harmonics of a non-sine waveform such as PWM.',
			'The highest frequency shown is half the sampling rate; faster flicker can show up at a wrong, lower frequency.',
		],
		use: [
			'Markers adds two markers, M1 and M2. Choose one with its button, then: Peak moves it to the tallest peak, ‹ Peak and Peak › to the next peak to the left or right.',
			'Drag a marker, click the plot to move the nearer one, or use the arrow keys. Keys: 1 and 2 choose, P peak, [ and ] peak left and right.',
			'The readout gives each marker’s frequency and level, and Δf and the level ratio in dB between them.',
		],
	},
	tlChecker: {
		title: 'TLCI ColorChecker',
		jp: 'カラーチェッカー',
		about: 'The ColorChecker as the EBU standard television camera would show it on a BT.709 display: each patch lit by the reference luminaire, with the test luminaire’s rendering in the inner square.',
		read: [
			'The less the inner squares stand out, the better the light renders colour for television. A visible square means a colourist would have to correct that colour.',
			'TLCI: the camera is white-balanced to each luminaire in turn, and only the 18 colour patches count. The reference has the test’s CCT: Planckian under 3400 K, daylight over 5000 K, a mix in between.',
			'TLMF: the reference is another luminaire, and the camera stays balanced to it, so a colour cast shows in the grey scale too: all 24 patches count.',
			'Patches outlined with dashes are left out of Qa: the grey scale in TLCI, and any colour the camera would clip.',
		],
		use: [
			'Qa 85–100: no correction needed; 75–85 small; 50–75 a colourist can correct; under 50 hard to correct (EBU Tech 3355, film-style production).',
			'Use TLMF with a recalled measurement to check whether two luminaires can light the same scene.',
			'The LM3 resolves only six bands, so a live Qa is an estimate; a simulated illuminant uses its full spectrum.',
		],
	},
	tlDelta: {
		title: 'TLCI patch ΔE',
		jp: '色差',
		about: 'The CIEDE2000 colour difference of each ColorChecker patch between the test and reference luminaire, through the standard camera and display.',
		read: [
			'Bars are numbered as the chart, left to right and top to bottom; empty bars are not counted in Qa.',
			'The dashed blue line is ΔE 3.16, where Qa is 50; the solid line is ΔE*a, the fourth-power mean that gives Qa, so the worst patches weigh the most.',
		],
		use: ['Find the colours that pull Qa down: skin tones are patches 1 and 2.'],
	},
	tlAdvice: {
		title: 'Colourist’s advice',
		jp: '色補正',
		about: 'How much a colourist would have to correct each of twelve hue sectors to make the test luminaire match the reference, after EBU Tech 3355.',
		read: [
			'Plus means increase lightness or chroma, or rotate hue anticlockwise (red towards yellow, green towards cyan); minus the opposite. Each sign is about a sixth of ΔE 3.16; 0 means no correction.',
			'Greyed rows have no patch of their own and are interpolated from their neighbours.',
		],
		use: ['Many signs in one sector tell which colours to watch on set, or which grade to prepare.'],
	},
	mediGauge: {
		title: 'Melanopic EDI',
		jp: 'メラノピック照度',
		about: 'How strongly the light drives the circadian system, through the melanopsin cells of the eye: its melanopic equivalent daylight illuminance (CIE S 026), the illuminance of daylight (D65) that would act on them the same.',
		read: [
			'The scale is logarithmic, from 0.1 to 10,000 lx. The marker is the light as measured.',
			'The bands are the recommendations of Brown et al. (2022) for healthy adults, at the eye: at least 250 lx through the day, at most 10 lx in the three hours before sleep, at most 1 lx while asleep.',
			'The grey band between 10 and 250 lx is too bright for the evening and too dim for the day.',
		],
		use: [
			'Hold the meter at eye level, facing the way the person looks (a vertical plane), not flat on the desk.',
			'The WELL Building Standard asks for equivalent melanopic lux (EML) instead: EML = mEDI / 0.9058.',
			'The LM3 resolves only six bands from 450 to 650 nm, so a live reading is an estimate; a simulated illuminant uses its full spectrum.',
		],
	},
	alphaOpicEdi: {
		title: 'α-opic EDI',
		jp: 'α-オピック照度',
		about: 'The equivalent daylight illuminance of the light for each of the five photoreceptor types of CIE S 026: the S, M and L cones, the rods (rhodopic) and melanopsin (melanopic).',
		read: [
			'The dashed line is the illuminance. Under daylight (D65) every bar reaches it.',
			'A bar above the line means the light stimulates that receptor more than daylight of the same illuminance; below, less. Warm light has low S-cone and melanopic bars; cool light high ones.',
		],
		use: ['Compare lights at the same illuminance: the one with the higher melanopic bar is the more alerting.'],
	},
	nonVisualSpectrum: {
		title: 'Spectrum and action spectra',
		jp: '作用スペクトル',
		about: 'The spectrum of the light, scaled to peak at 1, under the melanopic action spectrum (CIE S 026) and the blue-light hazard function B(λ) (ICNIRP, IEC 62471).',
		read: [
			'The more of the spectrum lies under the blue melanopic curve, which peaks at 490 nm, the higher the melanopic EDI per lux.',
			'The dashed curve, peaking at 435-440 nm, weighs the risk of photochemical damage to the retina.',
		],
		use: [
			'The blue-light hazard here is the irradiance E_B, valid for small sources (under 11 mrad, such as a bare LED seen from afar). Larger sources are assessed by radiance, which the LM3 cannot measure.',
			'The ICNIRP limit for small sources is 1 W/m² for long viewing, or 100 J/m² in total for up to 100 s.',
			'The LM3 has no channel below 450 nm, where B(λ) peaks: the live E_B is extrapolated.',
		],
	},
	tm30Cvg: {
		title: 'TM-30 colour vector graphic',
		jp: '色ベクトル',
		about: 'The ANSI/IES TM-30-18 colour vector graphic: how the light shifts hue and saturation, on average, in each of 16 hue bins of the 99 colour evaluation samples, compared with a reference light of the same CCT.',
		read: [
			'The white circle is the reference light, normalised so every hue bin sits on it. The red line is the measured light; a recalled reading is the blue dashed line.',
			'Each arrow, in its bin’s colour, goes from the reference to the measured light. Outward means that hue is rendered more saturated, inward duller, sideways with a shifted hue.',
			'The dashed rings mark ±20 % chroma. A red line that bulges past the circle means Rg above 100.',
		],
		use: [
			'Look at the shape: an oval stretched along red–green makes reds and greens vivid, one squashed along it makes them dull.',
			'Rf is the fidelity (100 = like the reference), Rg the gamut (100 = same average saturation). Hover a corner for its Rcs, Rhs and Rf,h.',
		],
	},
	tm30Rcs: {
		title: 'TM-30 local chroma shift',
		jp: '彩度変化',
		about: 'Rcs,hj: the change in chroma of each of the 16 hue bins under the measured light, compared with the reference, in percent.',
		read: [
			'Above zero the light renders that hue more saturated, below zero duller. With a recalled reading, its bars are blue outlines.',
			'Bin 1 is red (h1) and bin 16 purple-red; bins 1 and 16, and 7 and 8, are where skin tones and foliage are most sensitive.',
		],
		use: [
			'A light for retail or food may be chosen for a few percent more red chroma (h1, h16); for colour-critical work keep every bin within about ±10 %.',
		],
	},
	tm30Rfh: {
		title: 'TM-30 local fidelity',
		jp: '局所忠実度',
		about: 'Rf,hj: the fidelity index of the samples in each of the 16 hue bins, on the same 0–100 scale as Rf.',
		read: [
			'100 means the hue bin looks as it does under the reference. A low bin shows which colours the light renders worst.',
		],
		use: [
			'A good light keeps every bin close to its Rf; one bin far below the rest is worth checking with the CVG.',
		],
	},
	tm30RfRg: {
		title: 'TM-30 Rf–Rg',
		jp: '忠実度・彩度',
		about: 'The light’s fidelity index Rf against its gamut index Rg, with a recalled reading for comparison.',
		read: [
			'Right is more faithful. Above the dashed line (Rg = 100) colours look more saturated on average, below it duller.',
			'The higher Rf is, the closer Rg must be to 100: very saturated or very dull rendering always costs fidelity.',
		],
		use: [
			'IES TM-30 annex E suggests Rf ≥ 85 with Rg 89–118 for preference (P1), Rf ≥ 78 with Rg ≥ 95 for vivid (V), and Rf ≥ 90 for fidelity-critical use.',
		],
	},
	plantPhotonSpd: {
		title: 'Photon flux',
		jp: '光量子束',
		about: 'How many photons the light delivers at each wavelength, in µmol m⁻² s⁻¹ per nm. Plants respond to the number of photons, not to how bright the light looks, so this is the spectrum a grower reads.',
		read: [
			'The coloured bars are the PAR band, 400–700 nm: their total is the PPFD. Grey bars fall outside PAR.',
			'The spectrum is scaled so that it gives the measured illuminance; PPFD therefore follows the lux reading.',
		],
		use: [
			'The LM3 has six channels from 450 to 650 nm and the spectrum between and beyond them is interpolated: below 450 nm and above 650 nm it is an estimate, and narrow LED peaks are smoothed out. Treat PPFD as within roughly 10–20 % for broad white light; for narrow-band red and blue grow lights it can be further off.',
			'Far-red (700–750 nm) is left out: the meter cannot see beyond about 680 nm.',
		],
	},
	plantBands: {
		title: 'PPFD bands',
		jp: '波長帯',
		about: 'The share of the PPFD in the blue (400–500 nm), green (500–600 nm) and red (600–700 nm) bands, with recalled readings for comparison.',
		read: [
			'Filled bars are the live light; outlined blue bars are recalled readings and illuminants.',
			'The three shares add up to 100 %.',
		],
		use: [
			'More blue tends to keep plants compact; more red favours stretch and flowering. Warm white LEDs give about 10 % blue and neutral ones about 20 %; daylight (D50–D65) about 25–30 %.',
			'Compare a grow light against a recalled daylight illuminant to see how far its mix is from sunlight.',
		],
	},
	surveyLux: {
		title: 'Illuminance survey',
		jp: '照度分布',
		about: "Illuminance across a room, measured on the grid EN 12464-1 asks for: points no further apart than 0.2 · 5^log₁₀(d) metres, where d is the room's longer side, each in the middle of its cell.",
		read: [
			'Each cell is one grid point, brighter gold for more light, with its reading in lux. A dot marks a point not measured yet.',
			'The gold outline is the point the next capture goes to; the red dashed outline is the darkest point, E_min.',
			'Row 0 is at the bottom: start in the bottom-left corner and walk the rows back and forth, as the capture order does.',
			'In the hex view the colour between points is blended from the nearest readings, the way light falls off smoothly: an estimate, not a measurement. Only the numbers are readings, and the hexes fade where few readings are near. The hexagon button switches to one plain cell per point.',
		],
		use: [
			'Hold the meter flat at the height of the task, usually 0.75 m for desks or 0.85 m in workshops, or on the floor for corridors. Use the delay to step back out of the light.',
			'U₀ = E_min / Ē is the uniformity EN 12464-1 sets a minimum for: typically 0.4 for corridors, 0.6 for offices and classrooms, 0.7 for fine work.',
			'Tap a cell to measure it again or to clear it. Save the survey as CSV for a report, or the plan as an image with the figures under it.',
		],
	},
	surveyStops: {
		title: 'Stops survey',
		jp: '照度差',
		about: "How many stops brighter or darker each grid point is than a reference: the point marked REF, or the room's average when none is set. One stop is twice or half the light.",
		read: [
			"+1.0 is twice the reference's light, −1.0 half of it, −2.0 a quarter. Gold cells are brighter than the reference, blue ones darker.",
			'Without a REF point the cells show their difference from the average Ē, a quick read of how even the room is.',
		],
		use: [
			'Select a point and press the pin to make it the reference; press it again on that point to go back to the average.',
			'For a set or a stage, put REF where the talent stands to see how far the light falls off across the playing area.',
		],
	},
	surveyCct: {
		title: 'Colour temperature survey',
		jp: '色温度分布',
		about: "The correlated colour temperature at each grid point of the survey, to find fittings that don't match.",
		read: [
			"Each cell shows the CCT in kelvin: orange cells are warmer than the room's mean, blue ones cooler, stronger for a bigger difference.",
			'The CCT spread readout is the difference between the warmest and coolest points in mired. Equal steps in mired look about equally large.',
		],
		use: [
			'Lamps of one nominal CCT usually land within about 10 mired of each other; a spread much larger shows a mismatched fitting or daylight getting in.',
		],
	},
} satisfies Record<string, GraphHelpEntry>;
