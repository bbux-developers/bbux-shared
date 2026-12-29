import {
  type ActiveFilters,
  type FilterField,
  isDefaultTableSettings,
  type ListSchema,
  type TableSettings,
} from '@bbux/types';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  IconAction,
  Input,
  Kbd,
  ModalPanel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useKeyShortcuts,
  useModals,
} from '@bbux/ui';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Dot, ListFilter, Plus, Search, Settings2 } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { ChartView, type RunCounts } from './chart-view';
import { TableSettingsContent } from './display-options';
import { FilterMenuItems } from './filter-popover';

export const LIST_SHORTCUTS = {
  filter: { key: 'F', description: 'Filter' },
  search: { key: '/', description: 'Search' },
  display: { key: 'D', description: 'Display options' },
  chart: { key: 'C', description: 'Chart view' },
  create: { key: 'N', description: 'New' },
} as const;

export interface ListToolbarProps {
  title: string;
  total?: number;
  /** A search box behind an icon. Without it, `/` opens the filter menu. */
  search?: { label: string; value: string; onChange: (next: string) => void };
  filterFields?: ReadonlyArray<FilterField>;
  activeFilters?: ActiveFilters;
  onFiltersChange?: (next: ActiveFilters) => void;
  schema?: ListSchema;
  tableSettings?: TableSettings;
  onTableSettingsChange?: (next: TableSettings) => void;
  /** What Reset returns to and the changed dot compares with. Default: every column, ungrouped. */
  defaultSettings?: TableSettings;
  /** Turns the chart button on: count(where) → total. */
  chartCount?: (where: Record<string, unknown>) => Promise<number>;
  chartBaseWhere?: Record<string, unknown>;
  chartDefinitionId?: string;
  newLabel?: string;
  onNew?: () => void;
  tools?: ReactNode;
}

const dateFields = (schema?: ListSchema) =>
  (schema?.columns ?? [])
    .filter((c) => c.type === 'relative-time' && c.filter_key)
    .map((c) => ({ key: c.filter_key ?? c.key, label: c.label }));

const runChartCounts: RunCounts = (key, run) => {
  const { data, isLoading, error } = useQuery({ queryKey: ['chart-counts', key], queryFn: run });
  return { data, isLoading, error: Boolean(error) };
};

const sameSettings = (a: TableSettings, b: TableSettings) =>
  a.groupBy === b.groupBy &&
  a.subGroupBy === b.subGroupBy &&
  a.orderBy === b.orderBy &&
  a.orderDirection === b.orderDirection &&
  Object.keys(a.columnWidths).length === Object.keys(b.columnWidths).length &&
  [...a.visibleColumns].sort().join() === [...b.visibleColumns].sort().join();

export function ListToolbar({
  title,
  total,
  search,
  filterFields = [],
  activeFilters = {},
  onFiltersChange,
  schema,
  tableSettings,
  onTableSettingsChange,
  defaultSettings,
  chartCount,
  chartBaseWhere,
  chartDefinitionId,
  newLabel = 'New',
  onNew,
  tools,
}: ListToolbarProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { openModal } = useModals();

  const filtered = Object.keys(activeFilters).length > 0;
  const noRows = total === 0 && !filtered && !search?.value;
  const hasFilters = !noRows && filterFields.length > 0 && !!onFiltersChange;
  const hasSettings = !noRows && !!schema && !!tableSettings && !!onTableSettingsChange;
  const hasChart = !noRows && !!chartCount && filterFields.some((f) => f.kind === 'static');
  const customised =
    !!schema &&
    !!tableSettings &&
    !(defaultSettings
      ? sameSettings(tableSettings, defaultSettings)
      : isDefaultTableSettings(tableSettings, schema));

  const openChart = () => {
    if (!chartCount) return;
    openModal(({ close }) => (
      <ModalPanel
        title={
          <span className="inline-flex items-center">
            {title}
            <Dot className="size-4 text-text-subtle" aria-hidden />
            Chart
          </span>
        }
        onClose={close}
        bodyClassName="flex min-h-0 flex-col p-0"
      >
        <ChartView
          mode="count"
          filterFields={filterFields}
          count={chartCount}
          baseWhere={chartBaseWhere ?? {}}
          dateFields={dateFields(schema)}
          scopeKey={chartDefinitionId ?? title}
          runCounts={runChartCounts}
        />
      </ModalPanel>
    ));
  };

  useKeyShortcuts(
    {
      [LIST_SHORTCUTS.filter.key.toLowerCase()]: hasFilters && (() => setFilterOpen((v) => !v)),
      ...(search
        ? {}
        : { [LIST_SHORTCUTS.search.key]: hasFilters && (() => setFilterOpen(true)) }),
      [LIST_SHORTCUTS.display.key.toLowerCase()]:
        hasSettings && (() => setSettingsOpen((v) => !v)),
      [LIST_SHORTCUTS.chart.key.toLowerCase()]: hasChart && openChart,
      [LIST_SHORTCUTS.create.key.toLowerCase()]: onNew,
    },
    { whileOverlay: true },
  );

  return (
    <div className="flex items-center gap-0.5">
      {search && !noRows ? <SearchBox {...search} /> : null}
      <DropdownMenu open={filterOpen} onOpenChange={setFilterOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Filter"
                className="relative"
                disabled={!hasFilters}
              >
                <ListFilter />
                {filtered ? <ChangedDot /> : null}
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent className="inline-flex items-center gap-1">
            Filter <Kbd>{LIST_SHORTCUTS.filter.key}</Kbd>
            {search ? null : (
              <>
                <span className="text-text-subtle">or search</span>
                <Kbd>{LIST_SHORTCUTS.search.key}</Kbd>
              </>
            )}
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          align="end"
          className="flex max-h-[min(60vh,420px)] w-56 flex-col overflow-hidden p-0"
        >
          <FilterMenuItems
            fields={filterFields}
            active={activeFilters}
            onChange={onFiltersChange ?? (() => undefined)}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Display options"
                className="relative"
                disabled={!hasSettings}
              >
                <Settings2 />
                {customised ? <ChangedDot /> : null}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent className="inline-flex items-center gap-1">
            Display options <Kbd>{LIST_SHORTCUTS.display.key}</Kbd>
          </TooltipContent>
        </Tooltip>
        <PopoverContent align="end" className="w-80 p-0">
          {schema && tableSettings && onTableSettingsChange ? (
            <TableSettingsContent
              schema={schema}
              settings={tableSettings}
              onChange={onTableSettingsChange}
              defaults={defaultSettings}
            />
          ) : null}
        </PopoverContent>
      </Popover>

      {chartCount ? (
        <IconAction
          label="Chart view"
          kbd={LIST_SHORTCUTS.chart.key}
          icon={<BarChart3 />}
          onClick={openChart}
          disabled={!hasChart}
        />
      ) : null}

      {tools}
      {onNew ? (
        <IconAction
          label={newLabel}
          kbd={LIST_SHORTCUTS.create.key}
          icon={<Plus />}
          onClick={onNew}
          testid="entity-new"
        />
      ) : null}
    </div>
  );
}

function SearchBox({ label, value, onChange }: NonNullable<ListToolbarProps['search']>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const show = () => {
    setOpen(true);
    ref.current?.focus();
  };
  useKeyShortcuts({ [LIST_SHORTCUTS.search.key]: show });
  if (!open && !value)
    return (
      <IconAction
        label={label}
        kbd={LIST_SHORTCUTS.search.key}
        icon={<Search />}
        onClick={show}
      />
    );
  return (
    <div className="relative w-56">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-text-subtle"
        aria-hidden
      />
      <Input
        ref={ref}
        // biome-ignore lint/a11y/noAutofocus: the person just asked to search
        autoFocus={open}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          onChange('');
          setOpen(false);
          e.currentTarget.blur();
        }}
        placeholder={label}
        aria-label={label}
        className="h-8 pl-8"
      />
    </div>
  );
}

function ChangedDot() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-1 right-1 size-1.5 rounded-full bg-primary ring-1 ring-background"
    />
  );
}
