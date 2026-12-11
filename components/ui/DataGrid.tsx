import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, Search } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Checkbox, IconButton, TextField } from './controls';
import { ButtonPopover } from './overlays';

export type GridColumn<Row> = {
	field: string;
	headerName: string;
	align?: 'left' | 'right';
	/** Rendered cell text; the raw value is used for sorting and CSV export. */
	format?: (value: unknown, row: Row) => ReactNode;
	sortable?: boolean;
	/** Can be hidden from the Columns menu. */
	hideable?: boolean;
	/** Draw the values in the live-data colour. */
	live?: boolean;
};

type Sort = { field: string; dir: 1 | -1 } | null;

function toCsvCell(v: unknown) {
	const s = v == null ? '' : `${v}`;
	return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * A data table built from EVA-UI parts: Table, Input (quick filter),
 * Popover + Checkbox (column visibility), Button (CSV export, pages).
 * Replaces MUI X `DataGrid` for the Text page.
 *
 * The quick filter splits its text on spaces and keeps rows in which any
 * word appears in any visible cell (case-insensitive), like the MUI quick
 * filter with the OR operator.
 */
export function DataGrid<Row extends { id: number | string }>({
	rows,
	columns,
	pageSize = 10,
	defaultFilter = '',
	exportName = 'data',
}: {
	rows: readonly Row[];
	columns: GridColumn<Row>[];
	pageSize?: number;
	defaultFilter?: string;
	exportName?: string;
}) {
	const [filter, setFilter] = useState(defaultFilter);
	const [hidden, setHidden] = useState<string[]>([]);
	const [sort, setSort] = useState<Sort>(null);
	const [page, setPage] = useState(0);

	const visible = columns.filter((c) => !hidden.includes(c.field));
	const cellText = (c: GridColumn<Row>, r: Row) => {
		const v = (r as Record<string, unknown>)[c.field];
		const f = c.format ? c.format(v, r) : v;
		return typeof f === 'string' || typeof f === 'number' ? `${f}` : `${v ?? ''}`;
	};

	// A few dozen rows: filtering and sorting on every render is cheap.
	const filtered = (() => {
		const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
		let out = words.length
			? rows.filter((r) => visible.some((c) => words.some((w) => cellText(c, r).toLowerCase().includes(w))))
			: [...rows];
		if (sort) {
			out = out.sort((a, b) => {
				const va = (a as Record<string, unknown>)[sort.field];
				const vb = (b as Record<string, unknown>)[sort.field];
				return (
					(typeof va === 'number' && typeof vb === 'number' ? va - vb : `${va}`.localeCompare(`${vb}`)) *
					sort.dir
				);
			});
		}
		return out;
	})();

	const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
	const current = Math.min(page, pages - 1);
	const shown = filtered.slice(current * pageSize, (current + 1) * pageSize);

	const toggleSort = (field: string) =>
		setSort((s) => (s?.field !== field ? { field, dir: 1 } : s.dir === 1 ? { field, dir: -1 } : null));

	const exportCsv = () => {
		const lines = [
			visible.map((c) => toCsvCell(c.headerName)).join(','),
			...filtered.map((r) => visible.map((c) => toCsvCell((r as Record<string, unknown>)[c.field])).join(',')),
		];
		const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `${exportName}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	const hideable = columns.filter((c) => c.hideable);
	const first = filtered.length === 0 ? 0 : current * pageSize + 1;
	const last = Math.min(filtered.length, (current + 1) * pageSize);

	return (
		<div className="olm-grid">
			<div className="olm-grid-toolbar">
				{hideable.length > 0 && (
					<ButtonPopover
						className="olm-grid-columns"
						trigger={
							<>
								<Columns3 aria-hidden /> Columns
							</>
						}
					>
						<div className="eu-check-group">
							{hideable.map((c) => (
								// biome-ignore lint/a11y/noLabelWithoutControl: the Checkbox inside renders the control
								<label key={c.field} className="eu-check-row">
									<Checkbox
										aria-label={c.headerName}
										checked={!hidden.includes(c.field)}
										onCheckedChange={(on) =>
											setHidden((h) => (on ? h.filter((f) => f !== c.field) : [...h, c.field]))
										}
									/>
									<span className="eu-check-label">{c.headerName}</span>
								</label>
							))}
						</div>
					</ButtonPopover>
				)}
				<IconButton label="Export CSV" onClick={exportCsv}>
					<Download />
				</IconButton>
				<div className="olm-spacer" />
				<TextField
					label="Search"
					value={filter}
					onValueChange={(v) => {
						setFilter(v);
						setPage(0);
					}}
					start={<Search aria-hidden />}
					style={{ margin: 0, flex: '1 1 240px', maxWidth: 420 }}
				/>
			</div>
			<div className="eu-table-wrap">
				<table className="eu-table">
					<thead>
						<tr>
							{visible.map((c) => (
								<th
									key={c.field}
									data-align={c.align}
									aria-sort={
										sort?.field === c.field
											? sort.dir === 1
												? 'ascending'
												: 'descending'
											: undefined
									}
								>
									{c.sortable === false ? (
										c.headerName
									) : (
										<button type="button" onClick={() => toggleSort(c.field)}>
											{c.headerName}
											{sort?.field === c.field &&
												(sort.dir === 1 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />)}
										</button>
									)}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{shown.map((r) => (
							<tr key={r.id}>
								{visible.map((c) => {
									const v = (r as Record<string, unknown>)[c.field];
									return (
										<td
											key={c.field}
											className="eu-td-mono"
											data-align={c.align}
											data-live={c.live ? '' : undefined}
										>
											{c.format ? c.format(v, r) : `${v ?? ''}`}
										</td>
									);
								})}
							</tr>
						))}
						{shown.length === 0 && (
							<tr>
								<td colSpan={visible.length} className="olm-muted">
									No rows
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
			<div className="olm-grid-footer">
				<span className="olm-muted">
					{first}–{last} of {filtered.length}
				</span>
				<IconButton
					label="Previous page"
					size="small"
					disabled={current === 0}
					onClick={() => setPage(current - 1)}
				>
					<ChevronLeft />
				</IconButton>
				<IconButton
					label="Next page"
					size="small"
					disabled={current >= pages - 1}
					onClick={() => setPage(current + 1)}
				>
					<ChevronRight />
				</IconButton>
			</div>
		</div>
	);
}
