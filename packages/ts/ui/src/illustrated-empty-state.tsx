import { Button } from './button';
import { cn } from './cn';
import { Kbd } from './kbd';
import {
  Calendar,
  Hash,
  Image,
  Link2,
  Loader2,
  type LucideIcon,
  Tag,
  ToggleLeft,
  Type,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
  kbd?: string;
  testid?: string;
  disabled?: boolean;
  busy?: boolean;
}

export interface IllustratedEmptyStateProps {
  icon: LucideIcon;
  iconClassName?: string;
  satellites?: ReadonlyArray<LucideIcon>;
  title: string;
  description?: ReactNode;
  primary?: EmptyStateAction;
  secondary?: EmptyStateAction;
  className?: string;
  testid?: string;
}

export const FIELD_KIND_ICONS: ReadonlyArray<LucideIcon> = [
  ToggleLeft,
  Image,
  Calendar,
  Link2,
  Hash,
  Tag,
  Type,
];

const SPOTS: ReadonlyArray<[number, number]> = [
  [0, -104],
  [108, -64],
  [150, 22],
  [62, 84],
  [-86, 78],
  [-152, 30],
  [-112, -52],
];
const RINGS = [120, 210, 300, 390];

export function IllustratedEmptyState({
  icon: Icon,
  iconClassName,
  satellites = FIELD_KIND_ICONS,
  title,
  description,
  primary,
  secondary,
  className,
  testid,
}: IllustratedEmptyStateProps) {
  return (
    <div
      className={cn(
        'es-wrap flex flex-col items-center justify-center px-6 py-10 text-center',
        className,
      )}
      data-testid={testid ?? 'empty-state'}
    >
      <div className="es-art relative h-[250px] w-[420px] max-w-full overflow-hidden" aria-hidden>
        {RINGS.map((d) => (
          <span
            key={d}
            className="es-ring absolute top-1/2 left-1/2 rounded-full border border-border"
            style={{ width: d, height: d }}
          />
        ))}
        {satellites.slice(0, SPOTS.length).map((Sat, i) => {
          const [x, y] = SPOTS[i];
          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions, never reordered
              key={i}
              className="es-sat absolute top-[calc(50%-17px)] left-[calc(50%-17px)] flex size-[34px] items-center justify-center rounded-[10px] border border-border bg-background text-text-muted shadow-xs"
              style={{ '--x': `${x}px`, '--y': `${y}px`, '--d': `${-i * 0.65}s` } as CSSProperties}
            >
              <Sat className="size-4" />
            </span>
          );
        })}
        <span className="es-core absolute top-[calc(50%-32px)] left-[calc(50%-32px)] flex size-16 items-center justify-center rounded-[18px] border border-border bg-background shadow-[0_8px_24px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.08)]">
          <Icon className={cn('size-7', iconClassName)} />
        </span>
      </div>
      <h2 className="mt-2 text-base font-semibold text-text">{title}</h2>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm text-text-muted">{description}</p>
      ) : null}
      {primary || secondary ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {primary ? (
            <Button
              size="sm"
              onClick={primary.onClick}
              disabled={primary.disabled || primary.busy}
              data-testid={primary.testid ?? 'empty-primary'}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              <ActionIcon action={primary} />
              {primary.label}
              {primary.kbd ? (
                <Kbd className="border border-background/40 bg-transparent text-background">
                  {primary.kbd}
                </Kbd>
              ) : null}
            </Button>
          ) : null}
          {secondary ? (
            <Button
              size="sm"
              variant="outline"
              onClick={secondary.onClick}
              disabled={secondary.disabled || secondary.busy}
              data-testid={secondary.testid ?? 'empty-secondary'}
            >
              <ActionIcon action={secondary} />
              {secondary.label}
              {secondary.kbd ? <Kbd>{secondary.kbd}</Kbd> : null}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ActionIcon({ action }: { action: EmptyStateAction }) {
  if (action.busy) return <Loader2 className="animate-spin" />;
  return action.icon ? <action.icon /> : null;
}
