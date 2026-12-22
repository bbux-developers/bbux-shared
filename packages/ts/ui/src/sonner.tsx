'use client';

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      // richColors enables sonner's per-type data-attribute CSS hooks
      // (data-type="success|warning|error|info") that read the
      // --success-bg / --warning-bg / etc. vars we override below.
      // Without it, every variant collapses onto --normal-* and the
      // icons are the only cue.
      richColors
      closeButton
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--success-bg': 'color-mix(in srgb, var(--success) 14%, var(--popover))',
          '--success-text': 'var(--success)',
          '--success-border': 'var(--success)',
          '--warning-bg': 'color-mix(in srgb, var(--warning) 14%, var(--popover))',
          '--warning-text': 'var(--warning)',
          '--warning-border': 'var(--warning)',
          '--error-bg': 'color-mix(in srgb, var(--danger) 14%, var(--popover))',
          '--error-text': 'var(--danger)',
          '--error-border': 'var(--danger)',
          '--info-bg': 'color-mix(in srgb, var(--info) 14%, var(--popover))',
          '--info-text': 'var(--info)',
          '--info-border': 'var(--info)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
