import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { Label } from './label';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

export function DescriptionHint({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="Field help"
          className="ml-1 inline-flex align-middle text-text-subtle hover:text-text"
        >
          <Info className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{text}</TooltipContent>
    </Tooltip>
  );
}

export interface FormFieldLabelProps {
  children: ReactNode;
  htmlFor?: string;
  required?: boolean;
  help?: string;
  className?: string;
}

export function FormFieldLabel({
  children,
  htmlFor,
  required,
  help,
  className,
}: FormFieldLabelProps) {
  return (
    <Label htmlFor={htmlFor} className={className}>
      {children}
      {required ? <span className="ml-0.5 text-danger">*</span> : null}
      <DescriptionHint text={help} />
    </Label>
  );
}

export interface FormFieldProps {
  label: ReactNode;
  children: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  help?: string;
  required?: boolean;
  size?: 'default' | 'sm';
  className?: string;
}

export function FormField({
  label,
  children,
  htmlFor,
  hint,
  error,
  help,
  required,
  size = 'default',
  className,
}: FormFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <FormFieldLabel
        htmlFor={htmlFor}
        required={required}
        help={help}
        className={size === 'sm' ? 'text-xs text-text-muted' : 'text-sm text-text'}
      >
        {label}
      </FormFieldLabel>
      {children}
      {error ? (
        <p
          id={htmlFor ? `${htmlFor}-problem` : undefined}
          role="alert"
          className="text-xs text-danger"
        >
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
