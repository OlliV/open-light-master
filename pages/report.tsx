import MyHead from 'components/MyHead';
import { SettingRow, SettingsCard } from 'components/settings/SettingsCard';
import Title from 'components/Title';
import { Button, ButtonRow, Checkbox, IconButton, Page, Select, Text, TextField } from 'components/ui';
import downloadBlob from 'lib/download_blob';
import { fmtUnit } from 'lib/format';
import { type LM3Measurement, type MemoryItem, useGlobalState } from 'lib/global';
import { analyse, fromMemory, type ReportMeasurement } from 'lib/report/analyse';
import { buildReport, type ReportBranding, type ReportSection, reportSections } from 'lib/report/document';
import { loadSurvey, type Survey } from 'lib/survey';
import { Building2, FileDown, FileText, ImagePlus, ListChecks, Ruler, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

const STORAGE_KEY = 'olm_report';
/** Logos bigger than this are not kept between visits: localStorage is small. */
const MAX_LOGO_BYTES = 400_000;

const accents = [
	{ value: '#1f4e79', label: 'Navy' },
	{ value: '#00798c', label: 'Teal' },
	{ value: '#2e6b3a', label: 'Forest' },
	{ value: '#8c2d19', label: 'Brick' },
	{ value: '#5b3f8c', label: 'Violet' },
	{ value: '#2b2d31', label: 'Graphite' },
];

const defaultBranding: ReportBranding = {
	company: '',
	logo: '',
	accent: accents[0].value,
	title: 'Lighting measurement report',
	project: '',
	client: '',
	location: '',
	author: '',
	notes: '',
};

const defaultSections: ReportSection[] = reportSections
	.map((s) => s.id)
	.filter((id) => id !== 'flicker' && id !== 'plant');

const targets = [
	{ value: '', label: 'No correction' },
	{ value: '3200', label: '3200 K (tungsten)' },
	{ value: '4300', label: '4300 K' },
	{ value: '5600', label: '5600 K (daylight)' },
	{ value: '6500', label: '6500 K (D65)' },
];

type Saved = { branding: ReportBranding; sections: ReportSection[]; target: string; photoperiod: string };

function loadSaved(): Saved {
	try {
		const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
		if (s && typeof s === 'object') {
			return {
				branding: { ...defaultBranding, ...s.branding },
				sections: Array.isArray(s.sections) ? s.sections : defaultSections,
				target: typeof s.target === 'string' ? s.target : '5600',
				photoperiod: typeof s.photoperiod === 'string' ? s.photoperiod : '16',
			};
		}
	} catch {
		// unreadable: start over
	}
	return { branding: defaultBranding, sections: defaultSections, target: '5600', photoperiod: '16' };
}

function saveSaved(s: Saved) {
	const branding = s.branding.logo.length > MAX_LOGO_BYTES ? { ...s.branding, logo: '' } : s.branding;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...s, branding }));
	} catch {
		// full: the report still works, it just isn't remembered
	}
}

/** A 'ref' item's SPD comes back from localStorage as a plain object. */
function restoreSpd(item: MemoryItem): MemoryItem {
	if (item.type !== 'ref') return item;
	const meas = item.meas as unknown as { SPD: unknown };
	if (meas.SPD instanceof Float64Array) return item;
	return { ...item, meas: { ...item.meas, SPD: new Float64Array(Object.values(meas.SPD as object)) } } as MemoryItem;
}

function fileSlug(s: string) {
	return (
		s
			.normalize('NFKD')
			.replace(/[^\w]+/g, '-')
			.replace(/^-|-$/g, '')
			.toLowerCase() || 'report'
	);
}

/** A text field that is one row of the branding card. */
function Field({
	label,
	value,
	onChange,
	placeholder,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	placeholder?: string;
}) {
	return (
		<SettingRow title={label}>
			<TextField label={label} value={value} onValueChange={onChange} placeholder={placeholder} width="100%" />
		</SettingRow>
	);
}

export default function Report() {
	const [memory] = useGlobalState('memory');
	const [live] = useGlobalState('res_lm_measurement');
	const [flicker] = useGlobalState('res_lm_freq');
	const [gelBrand] = useGlobalState('gelBrand');
	const [tintScale] = useGlobalState('tintScale');
	const [configLoaded] = useGlobalState('configLoaded');

	const [loaded, setLoaded] = useState(false);
	const [branding, setBranding] = useState<ReportBranding>(defaultBranding);
	const [sections, setSections] = useState<ReportSection[]>(defaultSections);
	const [target, setTarget] = useState('5600');
	const [photoperiod, setPhotoperiod] = useState('16');
	const hours = Number(photoperiod);
	const hoursValid = photoperiod.trim() !== '' && hours >= 0 && hours <= 24;
	const [survey, setSurvey] = useState<Survey | null>(null);
	/** The Survey page's choice of view: its smoothed hex mesh unless set to the grid. */
	const [surveyHex, setSurveyHex] = useState(true);
	const [chosen, setChosen] = useState<Set<string> | null>(null);
	/** The live reading as it was when ticked: the preview doesn't follow every update. */
	const [liveSnap, setLiveSnap] = useState<{ meas: LM3Measurement; at: number } | null>(null);
	const [logoNote, setLogoNote] = useState('');
	const frame = useRef<HTMLIFrameElement>(null);
	const logoInput = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const s = loadSaved();
		setBranding(s.branding);
		setSections(s.sections);
		setTarget(s.target);
		setPhotoperiod(s.photoperiod);
		setSurvey(loadSurvey());
		setSurveyHex(localStorage.getItem('olm_survey_view') !== 'grid');
		setLoaded(true);
	}, []);
	useEffect(() => {
		if (loaded) saveSaved({ branding, sections, target, photoperiod });
	}, [loaded, branding, sections, target, photoperiod]);

	const hasLive = live.CCT > 0 && live.Lux > 0;
	const liveRef = useRef(live);
	liveRef.current = live;
	const available = useMemo<ReportMeasurement[]>(() => {
		const saved = memory
			.map(restoreSpd)
			.map(fromMemory)
			.filter((m): m is ReportMeasurement => m !== null);
		// The live reading is offered while the meter reads; its values are taken when ticked,
		// so the preview doesn't follow every update.
		const now: ReportMeasurement[] =
			liveSnap || hasLive
				? [
						{
							id: 'live',
							name: liveSnap ? `Live reading ${fmtUnit(liveSnap.meas.CCT, 'K')}` : 'Live reading',
							created: liveSnap?.at ?? 0,
							source: 'live',
							meas: liveSnap?.meas ?? liveRef.current,
						},
					]
				: [];
		return [...saved, ...now];
	}, [memory, liveSnap, hasLive]);

	// Until the user picks, the report takes every saved LM3 reading.
	const selected = useMemo(() => {
		const ids = chosen ?? new Set(available.filter((m) => m.source === 'LM3').map((m) => m.id));
		return available.filter((m) => ids.has(m.id));
	}, [available, chosen]);
	const toggleMeasurement = (id: string, on: boolean) => {
		if (id === 'live') setLiveSnap(on ? { meas: { ...live }, at: Date.now() } : null);
		const next = new Set(selected.map((m) => m.id));
		if (on) next.add(id);
		else next.delete(id);
		setChosen(next);
	};

	const analysed = useMemo(() => selected.map(analyse), [selected]);
	const html = useMemo(
		() =>
			loaded
				? buildReport({
						branding,
						sections,
						measurements: analysed,
						target: target ? Number(target) : null,
						gelBrand,
						tintScale,
						flicker: flicker.wave.length ? flicker : null,
						survey,
						surveyHex,
						photoperiod: hoursValid ? hours : 16,
						date: new Date(),
					})
				: '',
		[
			loaded,
			branding,
			sections,
			analysed,
			target,
			gelBrand,
			tintScale,
			flicker,
			survey,
			surveyHex,
			hoursValid,
			hours,
		]
	);

	const set = (k: keyof ReportBranding) => (v: string) => setBranding((b) => ({ ...b, [k]: v }));
	const toggleSection = (id: ReportSection, on: boolean) =>
		setSections((s) =>
			on ? reportSections.map((r) => r.id).filter((r) => r === id || s.includes(r)) : s.filter((r) => r !== id)
		);

	const pickLogo = (file: File | undefined) => {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const url = String(reader.result);
			setBranding((b) => ({ ...b, logo: url }));
			setLogoNote(url.length > MAX_LOGO_BYTES ? 'Large logo: used now, but not remembered next time.' : '');
		};
		reader.readAsDataURL(file);
	};

	const print = () => frame.current?.contentWindow?.print();
	const downloadHtml = () =>
		downloadBlob(new Blob([html], { type: 'text/html' }), `${fileSlug(branding.project || branding.title)}.html`);

	const sectionRows = (scope: 'report' | 'sheet') =>
		reportSections
			.filter((s) => s.scope === scope)
			.map((s) => {
				const id = `report-section-${s.id}`;
				return (
					<li key={s.id} className="olm-list-item olm-report-item">
						<Checkbox
							id={id}
							checked={sections.includes(s.id)}
							onCheckedChange={(v) => toggleSection(s.id, v)}
						/>
						<label htmlFor={id}>
							{s.label}
							<span className="olm-report-hint">{s.hint}</span>
						</label>
					</li>
				);
			});

	return (
		<Page className="olm-report-page">
			<MyHead title="Report" />
			<Title href="/" jp="報告書">
				Report
			</Title>
			<div className="olm-report">
				<div className="olm-report-controls">
					<SettingsCard
						index="01"
						icon={<ListChecks />}
						title="Measurements"
						meta={`${selected.length} of ${available.length}`}
						actions={
							<ButtonRow>
								<Button onClick={() => setChosen(new Set(available.map((m) => m.id)))}>All</Button>
								<Button onClick={() => setChosen(new Set())}>None</Button>
							</ButtonRow>
						}
					>
						<ul className="olm-list">
							{configLoaded &&
								available.map((m) => {
									const id = `report-meas-${m.id}`;
									return (
										<li key={m.id} className="olm-list-item">
											<Checkbox
												id={id}
												checked={selected.some((s) => s.id === m.id)}
												onCheckedChange={(v) => toggleMeasurement(m.id, v)}
											/>
											<label htmlFor={id}>{m.name}</label>
											<span className="olm-list-tag">
												{m.source === 'ref' ? 'REF' : m.source === 'live' ? 'LIVE' : 'LM3'}
											</span>
											<span />
										</li>
									);
								})}
							{configLoaded && available.length === 0 && (
								<li className="olm-list-empty">
									<Text muted>
										Save measurements with Memory on any measuring page, or connect the meter.
									</Text>
								</li>
							)}
						</ul>
					</SettingsCard>

					<SettingsCard index="02" icon={<FileText />} title="Sections">
						<Text muted>Whole report</Text>
						<ul className="olm-list">{sectionRows('report')}</ul>
						<Text muted>Each measurement</Text>
						<ul className="olm-list">{sectionRows('sheet')}</ul>
						<SettingRow title="Correct to" description="White the gel and lens-filter advice aims for.">
							<Select label="Correct to" value={target} options={targets} onValueChange={setTarget} />
						</SettingRow>
						{sections.includes('plant') && (
							<SettingRow title="Photoperiod" description="Hours of light a day, for the plant DLI.">
								<TextField
									label="Photoperiod"
									value={photoperiod}
									onValueChange={setPhotoperiod}
									inputMode="decimal"
									end="h"
									error={!hoursValid}
									helperText={hoursValid ? undefined : '0–24 hours'}
									width="12ch"
								/>
							</SettingRow>
						)}
					</SettingsCard>

					<SettingsCard index="03" icon={<Building2 />} title="Branding & details">
						<Field
							label="Company"
							value={branding.company}
							onChange={set('company')}
							placeholder="Your company"
						/>
						<SettingRow title="Logo" description={logoNote || 'PNG, JPEG or SVG; shown on every page.'}>
							<div className="olm-report-logo">
								{/* biome-ignore lint/performance/noImgElement: a local data URL, nothing to optimise */}
								{branding.logo ? <img src={branding.logo} alt="Logo" /> : null}
								<input
									ref={logoInput}
									type="file"
									accept="image/png,image/jpeg,image/svg+xml,image/webp"
									hidden
									onChange={(e) => {
										pickLogo(e.target.files?.[0]);
										e.target.value = '';
									}}
								/>
								<IconButton label="Choose logo" onClick={() => logoInput.current?.click()}>
									<ImagePlus />
								</IconButton>
								{branding.logo ? (
									<IconButton label="Remove logo" onClick={() => set('logo')('')}>
										<Trash2 />
									</IconButton>
								) : null}
							</div>
						</SettingRow>
						<SettingRow title="Colour" description="Accent of headings, bands and tables.">
							<div className="olm-report-swatches">
								{accents.map((a) => (
									<button
										key={a.value}
										type="button"
										aria-pressed={branding.accent === a.value}
										aria-label={a.label}
										title={a.label}
										style={{ background: a.value }}
										onClick={() => set('accent')(a.value)}
									/>
								))}
								<input
									type="color"
									aria-label="Custom accent colour"
									value={branding.accent}
									onChange={(e) => set('accent')(e.target.value)}
								/>
							</div>
						</SettingRow>
						<Field label="Title" value={branding.title} onChange={set('title')} />
						<Field label="Project" value={branding.project} onChange={set('project')} />
						<Field label="Client" value={branding.client} onChange={set('client')} />
						<Field label="Location" value={branding.location} onChange={set('location')} />
						<Field label="Prepared by" value={branding.author} onChange={set('author')} />
						<SettingRow title="Notes" description="Shown on the cover.">
							<textarea
								className="olm-report-notes"
								aria-label="Notes"
								rows={4}
								value={branding.notes}
								onChange={(e) => set('notes')(e.target.value)}
							/>
						</SettingRow>
					</SettingsCard>
				</div>

				<section className="olm-report-preview" aria-label="Report preview">
					<div className="olm-report-toolbar">
						<Ruler aria-hidden />
						<span>A4 preview</span>
						<span className="olm-report-spacer" />
						<Button onClick={downloadHtml} disabled={!html}>
							HTML
						</Button>
						<Button variant="primary" sfx="confirm" icon={<FileDown />} onClick={print} disabled={!html}>
							Save as PDF
						</Button>
					</div>
					<iframe ref={frame} title="Report preview" srcDoc={html} className="olm-report-frame" />
					<Text muted>
						Save as PDF opens the print dialog: choose “Save as PDF” as the destination, and turn on
						background graphics if it is off.
					</Text>
				</section>
			</div>
		</Page>
	);
}
