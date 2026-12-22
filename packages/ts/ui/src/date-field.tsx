import { CalendarDays } from 'lucide-react';
import { forwardRef, useState } from 'react';
import { Button } from './button';
import { Calendar } from './calendar';
import { cn } from './cn';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

export const pad2 = (n: number) => String(n).padStart(2, '0');

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDayKey(key: string | null | undefined): Date | null {
  const m = key?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function dateFieldLabel(d: Date): string {
  const weekday = d.toLocaleDateString('en-AU', { weekday: 'short' });
  const month = d.toLocaleDateString('en-AU', { month: 'short' });
  return `${weekday} ${d.getDate()} ${month} ${d.getFullYear()}`;
}

export interface DateFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
  testid?: string;
  'aria-label'?: string;
}

export const DateField = forwardRef<HTMLButtonElement, DateFieldProps>(function DateField(
  {
    id,
    value,
    onChange,
    min,
    disabled,
    invalid,
    placeholder = 'Pick a date',
    className,
    testid,
    ...rest
  },
  ref,
) {
  const [open, setOpen] = useState(false);
  const selected = parseDayKey(value) ?? undefined;
  const earliest = parseDayKey(min);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={ref}
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-label={rest['aria-label']}
          data-testid={testid}
          data-value={value}
          className={cn('min-w-0 flex-1 justify-start font-normal', className)}
        >
          <CalendarDays className="text-text-muted" />
          <span className={cn('truncate', !selected && 'text-text-subtle')}>
            {selected ? dateFieldLabel(selected) : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected ?? earliest ?? undefined}
          weekStartsOn={1}
          disabled={earliest ? { before: earliest } : undefined}
          onSelect={(d) => {
            if (!d) return;
            onChange(dayKey(d));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
});
