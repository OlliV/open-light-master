import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { IconButton, playSfx, TextField } from './controls';

export type GridColumn<Row> = {
	field: string;
	headerName: string;
	align?: 'left' | 'right';
	/** Rendered cell text; the raw value is used for sorting and CSV export. */
	format?: (value: unknown, row: Row) => ReactNode;
	sortable?: boolean;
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
 * Button (CSV export, pages). Which columns it has is up to the page (the Text
 * page shows one per recalled measurement).
 * Replaces MUI X `DataGrid` for the Text page.
 *
 * The quick filter splits its text on spaces and keeps rows in which any
 * word appears in any cell (case-insensitive), like the MUI quick
 * filter with the OR operator.
 *
 * With `pageSize="fit"` the grid fills its container's height and shows as many rows
 * per page as fit in it, measured again whenever the size changes (rotating a phone,
 * resizing a window), so the page never has to scroll.
 */
export function DataGrid<Row extends { id: number | string }>({
	rows,
	columns,
	pageSize = 10,
	defaultFilter = '',
	exportName = 'data',
	actions,
}: {
	rows: readonly Row[];
	columns: GridColumn<Row>[];
	pageSize?: number | 'fit';
	defaultFilter?: string;
	exportName?: string;
	/** Controls of the page that share the grid's toolbar row (after the search). */
	actions?: ReactNode;
}) {
	const [filter, setFilter] = useState(defaultFilter);
	const [sort, setSort] = useState<Sort>(null);
	const [page, setPage] = useState(0);
	const fit = pageSize === 'fit';
	const wrapRef = useRef<HTMLDivElement>(null);
	const [fitSize, setFitSize] = useState(10);
	useEffect(() => {
		const el = wrapRef.current;
		if (!fit || !el) return;
		const measure = () => {
			// clientHeight leaves out a horizontal scrollbar; the rows are one line high (ui.css)
			const head = el.querySelector('thead')?.getBoundingClientRect().height || 37;
			const row = el.querySelector('tbody tr')?.getBoundingClientRect().height || 37;
			setFitSize(Math.max(1, Math.floor((el.clientHeight - head) / row)));
		};
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		measure();
		return () => ro.disconnect();
	}, [fit]);
	const perPage = fit ? fitSize : pageSize;

	const cellText = (c: GridColumn<Row>, r: Row) => {
		const v = (r as Record<string, unknown>)[c.field];
		const f = c.format ? c.format(v, r) : v;
		return typeof f === 'string' || typeof f === 'number' ? `${f}` : `${v ?? ''}`;
	};

	// A few dozen rows: filtering and sorting on every render is cheap.
	const filtered = (() => {
		const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
		let out = words.length
			? rows.filter((r) => columns.some((c) => words.some((w) => cellText(c, r).toLowerCase().includes(w))))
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

	const pages = Math.max(1, Math.ceil(filtered.length / perPage));
	const current = Math.min(page, pages - 1);
	const shown = filtered.slice(current * perPage, (current + 1) * perPage);

	const toggleSort = (field: string) =>
		setSort((s) => (s?.field !== field ? { field, dir: 1 } : s.dir === 1 ? { field, dir: -1 } : null));

	const exportCsv = () => {
		const lines = [
			columns.map((c) => toCsvCell(c.headerName)).join(','),
			...filtered.map((r) => columns.map((c) => toCsvCell((r as Record<string, unknown>)[c.field])).join(',')),
		];
		const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `${exportName}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	const first = filtered.length === 0 ? 0 : current * perPage + 1;
	const last = Math.min(filtered.length, (current + 1) * perPage);

	return (
		<div className="olm-grid" data-fit={fit ? '' : undefined}>
			<div className="olm-grid-toolbar">
				<IconButton label="Export CSV" sfx="confirm" onClick={exportCsv}>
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
					style={{ margin: 0, flex: '1 1 160px', maxWidth: 420 }}
				/>
				{actions && <div className="olm-grid-actions">{actions}</div>}
			</div>
			<div className="eu-table-wrap" ref={wrapRef}>
				<table className="eu-table">
					<thead>
						<tr>
							{columns.map((c) => (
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
										<button
											type="button"
											onClick={() => {
												toggleSort(c.field);
												playSfx('select');
											}}
										>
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
								{columns.map((c) => {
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
								<td colSpan={columns.length} className="olm-muted">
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
