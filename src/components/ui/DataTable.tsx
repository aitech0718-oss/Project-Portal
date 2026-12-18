import React, { useState, useMemo } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
} from '@tanstack/react-table';
import { Search, ChevronLeft, ChevronRight, LayoutGrid, Table as TableIcon } from 'lucide-react';

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  searchPlaceholder?: string;
  emptyMessage?: string;
  pageSize?: number;
  mobileCardRender?: (row: T) => React.ReactNode;
  defaultView?: 'cards' | 'table';
}

export function DataTable<T>({
  data,
  columns,
  searchPlaceholder = 'Search records...',
  emptyMessage = 'No matching records found.',
  pageSize = 12,
  mobileCardRender,
  defaultView = 'cards',
}: DataTableProps<T>) {
  const [globalFilter, setGlobalFilter] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(mobileCardRender ? defaultView : 'table');

  const memoCols = useMemo(() => columns, [columns]);

  const table = useReactTable({
    data,
    columns: memoCols,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  });

  const rows = table.getRowModel().rows;
  const activeView = mobileCardRender ? viewMode : 'table';

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={globalFilter ?? ''}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-body-md bg-light-surface border border-light-outline-variant rounded focus:outline-none focus:ring-2 focus:ring-light-primary/30 focus:border-light-primary"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <p className="text-label-md text-light-on-surface-variant">
            {table.getFilteredRowModel().rows.length} record{table.getFilteredRowModel().rows.length === 1 ? '' : 's'}
          </p>

          {mobileCardRender && (
            <div
              role="group"
              aria-label="View mode"
              className="inline-flex items-center p-1 rounded-full bg-light-surface border border-light-outline-variant shadow-sm"
            >
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-label-md transition-colors ${
                  activeView === 'cards'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-label-md transition-colors ${
                  activeView === 'table'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-8 text-center text-body-md text-light-on-surface-variant">
          {emptyMessage}
        </div>
      ) : activeView === 'cards' && mobileCardRender ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((row) => (
            <div key={row.id}>{mobileCardRender(row.original)}</div>
          ))}
        </div>
      ) : (
        <div className="bg-light-surface border border-light-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="bg-light-surface-container-low border-b border-light-outline-variant">
                  {hg.headers.map((header) => (
                    <th key={header.id} className="px-4 py-3 text-label-md text-light-on-surface-variant whitespace-nowrap">
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-light-surface-container-low/60 transition-colors">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 text-body-md text-light-on-surface align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-between pt-1">
          <span className="text-label-md text-light-on-surface-variant">
            Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="p-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface disabled:opacity-40 hover:bg-light-surface-container"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="p-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface disabled:opacity-40 hover:bg-light-surface-container"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
