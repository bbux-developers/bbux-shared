import { Clock } from 'lucide-react';
import { useMemo } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';
import { cn } from './cn';
import { pad2 } from './date-field';

export function timeFieldLabel(value: string): string {
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return value;
  return `${h % 12 || 12}:${pad2(m)} ${h < 12 ? 'am' : 'pm'}`;
}

export function timeSlots(value: string, step = 15): string[] {
  const slots: string[] = [];
  for (let min = 0; min < 24 * 60; min += step)
    slots.push(`${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`);
  if (value && !slots.includes(value)) slots.push(value);
  return slots.sort();
}

export function TimeField({
  value,
  onChange,
  disabled,
  invalid,
  className,
  testid,
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  testid?: string;
  'aria-label': string;
}) {
  const slots = useMemo(() => timeSlots(value), [value]);
  return (
    <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-testid={testid}
        data-value={value}
        className={cn('w-36 shrink-0', className)}
      >
        <Clock className="text-text-muted" />
        <SelectValue placeholder="Time" />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {slots.map((t) => (
          <SelectItem key={t} value={t} data-testid={testid ? `${testid}-${t}` : undefined}>
            {timeFieldLabel(t)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
