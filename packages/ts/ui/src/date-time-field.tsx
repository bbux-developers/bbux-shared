import { type Ref, useState } from 'react';
import { cn } from './cn';
import { DateField, dayKey } from './date-field';
import { TimeField } from './time-field';

export interface DateTime {
  date: string;
  time: string;
}

export interface DateTimeFieldProps {
  value: DateTime | null;
  onChange: (value: DateTime) => void;
  withTime?: boolean;
  defaultTime?: string;
  fallbackDate?: string;
  min?: string;
  id?: string;
  dateRef?: Ref<HTMLButtonElement>;
  dateLabel?: string;
  timeLabel: string;
  placeholder?: string;
  disabled?: boolean;
  timeDisabled?: boolean;
  invalid?: boolean;
  className?: string;
  testid?: string;
}

export function DateTimeField({
  value,
  onChange,
  withTime = true,
  defaultTime = '09:00',
  fallbackDate,
  min,
  id,
  dateRef,
  dateLabel,
  timeLabel,
  placeholder,
  disabled,
  timeDisabled,
  invalid,
  className,
  testid,
}: DateTimeFieldProps) {
  const [today] = useState(() => dayKey(new Date()));
  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <DateField
        ref={dateRef}
        id={id}
        value={value?.date ?? ''}
        onChange={(date) => onChange({ date, time: value?.time || defaultTime })}
        min={min}
        disabled={disabled}
        invalid={invalid}
        placeholder={placeholder}
        aria-label={dateLabel}
        testid={testid && `${testid}-date`}
      />
      {withTime ? (
        <TimeField
          value={value?.time ?? ''}
          onChange={(time) => onChange({ date: value?.date || fallbackDate || today, time })}
          disabled={disabled || timeDisabled}
          invalid={invalid}
          aria-label={timeLabel}
          testid={testid && `${testid}-time`}
        />
      ) : null}
    </div>
  );
}
