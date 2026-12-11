import { ActionButton, SettingsCard } from 'components/settings/SettingsCard';
import { Button, Checkbox, Combobox, Dialog, IconButton, Stack, Text, TextField } from 'components/ui';
import { type MemoryItem, useGlobalState } from 'lib/global';
import { getDateTime } from 'lib/locale';
import { calcRefMeas } from 'lib/spd';
import * as std from 'lib/spdIlluminants';
import { MemoryStick, Trash2 } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';

function MemoryList({ style }: { style?: CSSProperties }) {
	const [memory, setMemory] = useGlobalState('memory');
	const [isClient, setIsClient] = useState(false);

	// Hack to avoid hydration errors.
	useEffect(() => {
		setIsClient(true);
	}, []);

	return (
		<ul className="olm-list" style={style}>
			{isClient &&
				memory.map((item: MemoryItem, i: number) => {
					const id = `memory-item-${i}`;
					const toggle = (recall: boolean) =>
						setMemory(memory.map((m: MemoryItem) => (m === item ? { ...m, recall } : m)));
					const deleteItem = () => setMemory(memory.filter((m: MemoryItem) => m !== item));

					return (
						<li key={`${item.created}-${i}`} className="olm-list-item">
							<Checkbox id={id} checked={item.recall ?? false} onCheckedChange={toggle} />
							<label htmlFor={id}>{item.name}</label>
							<IconButton label={`Delete ${item.name}`} size="small" onClick={deleteItem}>
								<Trash2 />
							</IconButton>
						</li>
					);
				})}
			{isClient && memory.length === 0 && (
				<li className="olm-list-empty">
					<Text muted>Nothing saved yet.</Text>
				</li>
			)}
		</ul>
	);
}

export default function Memory() {
	const [meas] = useGlobalState('res_lm_measurement');
	const [memory, setMemory] = useGlobalState('memory');
	const [name, setName] = useState<string>('');
	const handleSave = () =>
		setMemory([
			...memory,
			{
				name: name.length > 0 ? name : `${getDateTime(new Date())}: ${meas.CCT.toFixed(0)} K`,
				created: Date.now(),
				type: 'LM3',
				recall: false,
				meas: Object.freeze(meas),
			},
		]);
	const [openRecall, setOpenRecall] = useState(false);

	return (
		<Stack direction="row" gap={8} align="flex-end" role="group" aria-label="Memory function">
			<TextField label="Name" value={name} onValueChange={setName} width="18ch" style={{ margin: 0 }} />
			<Button variant="primary" sfx="confirm" onClick={handleSave}>
				Save
			</Button>
			<Button onClick={() => setOpenRecall(true)}>Recall</Button>
			<Dialog
				open={openRecall}
				onOpenChange={setOpenRecall}
				title="Recall"
				description="Select the measurement(s) to be recalled."
				actions={<Button onClick={() => setOpenRecall(false)}>Close</Button>}
			>
				<MemoryList style={{ height: 300 }} />
			</Dialog>
		</Stack>
	);
}

const SPDs: {
	label: string;
	desc: string;
	SPD: Float64Array | ((CCT: number) => Float64Array);
}[] = [
	{ label: 'Planck', desc: 'Planckian locus.', SPD: std.SPDofPlanck },
	{
		label: 'A',
		desc: 'CIE standard illuminant A is intended to represent typical 2856 K tungsten-filament lighting.',
		SPD: std.SPDofA,
	},
	{ label: 'D', desc: 'CIE standard illuminant series D represents natural daylight locus.', SPD: std.SPDofD },
	{ label: 'D50', desc: 'CIE horizon light.', SPD: std.SPDofD(5000) },
	{ label: 'D55', desc: 'CIE mid-morning / mid-afternoon daylight.', SPD: std.SPDofD(5500) },
	{ label: 'D60', desc: '6000 K illuminant D', SPD: std.SPDofD(6000) },
	{ label: 'D65', desc: 'CIE noon daylight.', SPD: std.SPDofD(6500) },
	{ label: 'D75', desc: 'CIE North sky daylight.', SPD: std.SPDofD(7500) },
	{ label: 'D93', desc: 'high-efficiency blue phosphor monitors', SPD: std.SPDofD(9300) },
	{
		label: 'E',
		desc: 'Equal-energy radiator, an illuminant that gives equal weight to all wavelengths.',
		SPD: std.SPDofE,
	},
	{ label: 'FL1', desc: 'CIE 6430 K daylight fluorescent.', SPD: std.SPDofFL1 },
	{ label: 'FL2', desc: 'CIE 4230 K cool white fluorescent.', SPD: std.SPDofFL2 },
	{ label: 'FL3', desc: 'CIE 3450 K white fluorescent.', SPD: std.SPDofFL3 },
	{ label: 'FL4', desc: 'CIE 2940 K warm white fluorescent.', SPD: std.SPDofFL4 },
	{ label: 'FL5', desc: 'CIE 6350 K daylight fluorescent.', SPD: std.SPDofFL5 },
	{ label: 'FL6', desc: 'CIE 4150 K light white fluorescent.', SPD: std.SPDofFL6 },
	{ label: 'FL7', desc: 'CIE broadband D65 simulator.', SPD: std.SPDofFL7 },
	{ label: 'FL8', desc: 'CIE broadband D50 simulator.', SPD: std.SPDofFL8 },
	{ label: 'FL9', desc: 'CIE broadband 4150 K cool white deluxe fluorescent.', SPD: std.SPDofFL9 },
	{ label: 'FL10', desc: 'CIE 3-band 5000 K', SPD: std.SPDofFL10 },
	{ label: 'FL11', desc: 'CIE 3-band 4000 K', SPD: std.SPDofFL11 },
	{ label: 'FL12', desc: 'CIE 3-band 3000 K', SPD: std.SPDofFL12 },
	{ label: 'FL3.1', desc: 'CIE 2932 K Standard halophosphate lamp', SPD: std.SPDofFL3_1 },
	{ label: 'FL3.2', desc: 'CIE 3965 K Standard halophosphate lamp.', SPD: std.SPDofFL3_2 },
	{ label: 'FL3.3', desc: 'CIE 6280 K Standard halophosphate lamp', SPD: std.SPDofFL3_3 },
	{ label: 'FL3.4', desc: 'CIE 2904 K Standard DeLuxe type lamp', SPD: std.SPDofFL3_4 },
	{ label: 'FL3.5', desc: 'CIE 4086 K Standard DeLuxe type lamp', SPD: std.SPDofFL3_5 },
	{ label: 'FL3.6', desc: 'CIE 4894 K Standard DeLuxe type lamp', SPD: std.SPDofFL3_6 },
	{ label: 'FL3.7', desc: 'CIE 2979 K 3 Band', SPD: std.SPDofFL3_7 },
	{ label: 'FL3.8', desc: 'CIE 4006 K 3 Band', SPD: std.SPDofFL3_8 },
	{ label: 'FL3.9', desc: 'CIE 4853 K 3 Band', SPD: std.SPDofFL3_9 },
	{ label: 'FL3.10', desc: 'CIE 5000 K 3 Band', SPD: std.SPDofFL3_10 },
	{ label: 'FL3.11', desc: 'CIE 5854 K 3 Band', SPD: std.SPDofFL3_11 },
	{ label: 'FL3.12', desc: 'CIE 2984 K Multi Band', SPD: std.SPDofFL3_12 },
	{ label: 'FL3.13', desc: 'CIE 3896 K Multi Band', SPD: std.SPDofFL3_13 },
	{ label: 'FL3.14', desc: 'CIE 5045 K Multi Band', SPD: std.SPDofFL3_14 },
	{ label: 'FL3.15', desc: 'CIE 6509 K Multi Band', SPD: std.SPDofFL3_15 },
	{ label: 'Xenon', desc: '6044 K', SPD: std.SPDofXenon },
	{ label: 'HMI 6002 K', desc: 'Hydrargyrum medium-arc iodide (HMI) lamp.', SPD: std.SPDofHMI1 },
	{ label: 'HMI 5630 K', desc: 'Hydrargyrum medium-arc iodide (HMI) lamp.', SPD: std.SPDofHMI2 },
	{ label: 'LED-B1', desc: '2733 K phosphor-converted blue.', SPD: std.SPDofLED_B1 },
	{ label: 'LED-B2', desc: '2998 K phosphor-converted blue.', SPD: std.SPDofLED_B2 },
	{ label: 'LED-B3', desc: '4103 K phosphor-converted blue.', SPD: std.SPDofLED_B3 },
	{ label: 'LED-B4', desc: '5109 K phosphor-converted blue.', SPD: std.SPDofLED_B4 },
	{ label: 'LED-B5', desc: '6598 K phosphor-converted blue.', SPD: std.SPDofLED_B5 },
	{ label: 'LED-BH1', desc: '2851 K mixing of phosphor-converted blue LED and red LED.', SPD: std.SPDofLED_BH1 },
	{ label: 'LED-RGB1', desc: '2840 K mixing of red, green, and blue LEDs.', SPD: std.SPDofLED_RGB1 },
	{ label: 'LED-V1', desc: '2724 K violet-pumped phosphor-type LEDs.', SPD: std.SPDofLED_V1 },
	{ label: 'LED-V2', desc: '4070 K violet-pumped phosphor-type LEDs.', SPD: std.SPDofLED_V2 },
	{ label: 'HP1', desc: 'CIE 1959 K Standard high pressure sodium lamp', SPD: std.SPDofHP1 },
	{ label: 'HP2', desc: 'CIE 2506 K Colour enhanced high pressure sodium lamp', SPD: std.SPDofHP2 },
	{ label: 'HP3', desc: 'CIE 3144 K High pressure metal halide lamp', SPD: std.SPDofHP3 },
	{ label: 'HP4', desc: 'CIE 4002 K High pressure metal halide lamp', SPD: std.SPDofHP4 },
	{ label: 'HP5', desc: 'CIE 4039 K High pressure metal halide lamp', SPD: std.SPDofHP5 },
];

type ArrayElement<ArrayType extends readonly unknown[]> = ArrayType extends readonly (infer ElementType)[]
	? ElementType
	: never;
type RefIlluminant = ArrayElement<typeof SPDs>;

function SelectReferenceIlluminant({
	open,
	onOpenChange,
	onAdd,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onAdd: (label: string, spd: Float64Array) => void;
}) {
	const [selected, setSelected] = useState<RefIlluminant>();
	const [CCT, setCCT] = useState(6500);
	const hasCCT = !!selected && typeof selected.SPD === 'function';
	const handleAdd = () => {
		if (typeof selected.SPD === 'function') {
			onAdd(`${selected.label} ${CCT.toFixed(0)} K`, selected.SPD(CCT));
		} else {
			onAdd(selected.label, selected.SPD);
		}
	};

	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			title="Add Illuminant"
			actions={
				<>
					<Button onClick={() => onOpenChange(false)}>Close</Button>
					<Button variant="primary" sfx="confirm" disabled={!selected} onClick={handleAdd}>
						Add
					</Button>
				</>
			}
		>
			<Stack direction="row" gap={0} align="flex-start">
				<Combobox<RefIlluminant>
					label="Name"
					options={SPDs}
					getKey={(o) => o.label}
					getLabel={(o) => o.label}
					onSelect={(o) => setSelected(o)}
					width={260}
					placeholder="Search illuminants"
				/>
				<TextField
					label="CCT"
					disabled={!hasCCT}
					width="12ch"
					defaultValue={`${CCT}`}
					inputMode="numeric"
					end="K"
					onValueChange={(v) => {
						const num = Number(v);
						if (v !== '' && !Number.isNaN(num)) setCCT(num);
					}}
				/>
			</Stack>
			<Text muted style={{ minHeight: '3em', margin: '0 8px' }}>
				{selected?.desc}
			</Text>
		</Dialog>
	);
}

export function MemorySettings() {
	const [memory, setMemory] = useGlobalState('memory');
	const [openAdd, setOpenAdd] = useState(false);
	const handleAdd = (label: string, spd: Float64Array) => {
		setMemory([
			...memory,
			{
				name: label,
				created: Date.now(),
				type: 'ref',
				recall: false,
				meas: calcRefMeas(spd),
			},
		]);
	};

	return (
		<SettingsCard
			icon={<MemoryStick />}
			title="Memory"
			actions={<ActionButton onClick={() => setOpenAdd(true)}>Add Illuminant</ActionButton>}
		>
			<MemoryList style={{ height: '10em' }} />
			<SelectReferenceIlluminant open={openAdd} onOpenChange={setOpenAdd} onAdd={handleAdd} />
		</SettingsCard>
	);
}
