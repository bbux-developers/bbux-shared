import { cn } from './cn';

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn('bx-pulse rounded-md bg-skeleton', className)}
      {...props}
    />
  );
}

export { Skeleton };
