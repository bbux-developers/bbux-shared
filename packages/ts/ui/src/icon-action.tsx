import type { ReactNode } from 'react';
import { Button } from './button';
import { Kbd } from './kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';
import { cn } from './cn';

export function IconAction({
  label,
  kbd,
  icon,
  onClick,
  disabled,
  testid,
  small,
  disabledReason,
  variant = 'ghost',
  className,
}: {
  label: string;
  kbd?: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  testid?: string;
  small?: boolean;
  disabledReason?: string;
  variant?: 'ghost' | 'outline';
  className?: string;
}) {
  const explain = !!disabled && !!disabledReason;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={variant}
          size="icon-sm"
          className={cn(
            small && 'size-5 [&_svg]:size-3',
            className,
            explain && 'cursor-not-allowed opacity-50 hover:bg-transparent',
          )}
          onClick={explain ? undefined : onClick}
          disabled={disabled && !explain}
          aria-disabled={explain || undefined}
          aria-label={label}
          data-testid={testid}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent className={explain ? 'max-w-xs' : 'inline-flex items-center gap-1'}>
        {explain ? (
          disabledReason
        ) : (
          <>
            {label}
            {kbd ? <Kbd>{kbd}</Kbd> : null}
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
