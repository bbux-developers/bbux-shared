export const THEMES = [
  {
    id: 'buttercream',
    name: 'Buttercream',
    description: 'Soft buttercream with a coral accent; galactic purple after dark.',
  },
  {
    id: 'rose-pine',
    name: 'Rosé Pine',
    description: 'Dawn parchment by day, moonlit plum by night, rose accents.',
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin',
    description: 'Latte in the light, mocha in the dark, mauve accents.',
  },
  {
    id: 'nord',
    name: 'Nord',
    description: 'Arctic snow storm and polar night with frost blue accents.',
  },
  {
    id: 'synthwave',
    name: 'Synthwave',
    description: 'Neon magenta and cyan glowing on a deep violet night.',
  },
  {
    id: 'gruvbox',
    name: 'Gruvbox',
    description: 'Warm retro parchment and charcoal with burnt orange accents.',
  },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: ThemeId = 'buttercream';

export const isThemeId = (value: unknown): value is ThemeId =>
  THEMES.some((t) => t.id === value);

/** What every theme in `theme.css` has to set, in light and dark. */
export const THEME_TOKENS = [
  'bg',
  'surface-1',
  'surface-2',
  'surface-3',
  'border',
  'border-strong',
  'text',
  'text-muted',
  'text-subtle',
  'primary',
  'primary-foreground',
  'primary-hover',
  'primary-subtle',
  'row-bg-hover',
  'row-bg-selected',
  'row-bg-selected-hover',
  'row-bg-focused',
  'row-bg-focused-hover',
  'success',
  'success-subtle',
  'warning',
  'warning-subtle',
  'danger',
  'danger-subtle',
  'info',
  'info-subtle',
  'skeleton',
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];

/** What a theme sets again for local and staging (`.env-local`). */
export const ENV_TOKENS = [
  'primary',
  'primary-foreground',
  'primary-hover',
  'primary-subtle',
  'row-bg-selected',
  'row-bg-selected-hover',
  'row-bg-focused',
  'row-bg-focused-hover',
] as const satisfies readonly ThemeToken[];
