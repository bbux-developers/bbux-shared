import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemeProvider, useTheme as useMode } from 'next-themes';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { cn } from './cn';
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from './dropdown-menu';
import { Label } from './label';
import { RadioGroup, RadioGroupItem } from './radio-group';
import { Tabs, TabsList, TabsTrigger } from './tabs';
import { DEFAULT_THEME, isThemeId, THEMES, type ThemeId } from './themes';

const MODES = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
] as const;

interface AppTheme {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
}

const AppThemeContext = createContext<AppTheme | null>(null);

const page = () => document.documentElement.dataset.theme;
const known = (value: unknown): ThemeId => (isThemeId(value) ? value : DEFAULT_THEME);

/**
 * The colour theme and light or dark for the whole app. The theme is kept in this browser under
 * `storageKey`, which the script in index.html reads to paint the right colours first.
 */
export function AppThemeProvider({
  storageKey,
  children,
}: {
  storageKey: string;
  children: ReactNode;
}) {
  const [theme, setShown] = useState(() => known(page()));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const follow = (e: StorageEvent) => {
      if (e.key === storageKey && isThemeId(e.newValue)) setShown(e.newValue);
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [storageKey]);
  const setTheme = useCallback(
    (next: ThemeId) => {
      setShown(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {}
    },
    [storageKey],
  );
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return (
    <AppThemeContext.Provider value={value}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        {children}
      </ThemeProvider>
    </AppThemeContext.Provider>
  );
}

/** The colour theme in use, and how to change it. */
export function useAppTheme(): AppTheme {
  const value = useContext(AppThemeContext);
  if (!value) throw new Error('useAppTheme needs an AppThemeProvider above it');
  return value;
}

/** A small page drawn in a theme, whatever theme the app is in. */
export function ThemeSwatch({ theme, mode }: { theme: ThemeId; mode: 'light' | 'dark' }) {
  return (
    <div
      data-theme={theme}
      aria-hidden
      className={cn(
        mode === 'dark' ? 'dark' : 'theme-light',
        'flex h-24 bg-background text-foreground',
      )}
    >
      <div className="flex w-7 flex-col items-center gap-1.5 bg-sidebar py-2">
        <span className="size-2.5 rounded-full bg-primary" />
        <span className="size-2.5 rounded-full bg-sidebar-foreground opacity-40" />
        <span className="size-2.5 rounded-full bg-sidebar-foreground opacity-40" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-2">
        <span className="h-1.5 w-3/5 rounded-full bg-foreground" />
        <span className="h-1.5 w-4/5 rounded-full bg-muted-foreground opacity-60" />
        <div className="mt-auto flex items-center gap-1.5">
          <span className="h-3.5 w-10 rounded-sm bg-primary" />
          <span className="h-3.5 w-8 rounded-sm bg-warning-subtle" />
        </div>
      </div>
    </div>
  );
}

/**
 * Every theme, each shown in light and dark. On its own it changes the app's theme. An app that
 * saves the choice somewhere else passes `value` and `onChange`.
 */
export function ThemePicker({
  value,
  onChange,
  className,
}: {
  value?: ThemeId;
  onChange?: (theme: ThemeId) => void;
  className?: string;
}) {
  const { theme, setTheme } = useAppTheme();
  const id = useId();
  const selected = value ?? theme;
  const change = onChange ?? setTheme;
  return (
    <RadioGroup
      value={selected}
      onValueChange={(next) => {
        if (isThemeId(next) && next !== selected) change(next);
      }}
      className={cn('grid gap-3 sm:grid-cols-2', className)}
      aria-label="Theme"
    >
      {THEMES.map((t) => (
        <Label
          key={t.id}
          htmlFor={`${id}-${t.id}`}
          data-testid={`theme-option-${t.id}`}
          data-selected={t.id === selected}
          className={cn(
            'flex cursor-pointer flex-col items-stretch gap-3 rounded-md border border-border bg-card p-3 font-normal transition-colors hover:border-border-strong',
            t.id === selected && 'border-primary ring-1 ring-primary hover:border-primary',
          )}
        >
          <div className="grid grid-cols-2 overflow-hidden rounded-md border border-border">
            <ThemeSwatch theme={t.id} mode="light" />
            <ThemeSwatch theme={t.id} mode="dark" />
          </div>
          <div className="flex items-start gap-2">
            <RadioGroupItem
              id={`${id}-${t.id}`}
              value={t.id}
              aria-label={t.name}
              className="mt-0.5"
            />
            <div className="grid gap-0.5">
              <span className="text-sm font-medium text-text">{t.name}</span>
              <span className="text-xs text-text-muted">{t.description}</span>
            </div>
          </div>
        </Label>
      ))}
    </RadioGroup>
  );
}

/** Light, dark, or whatever the computer is set to. Kept in this browser. */
export function ModePicker({ className }: { className?: string }) {
  const { theme, setTheme } = useMode();
  return (
    <Tabs value={theme ?? 'system'} onValueChange={setTheme} className={className}>
      <TabsList aria-label="Mode">
        {MODES.map(({ value, label, icon: Icon }) => (
          <TabsTrigger key={value} value={value} data-testid={`mode-option-${value}`}>
            <Icon aria-hidden />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** The same choice as `ModePicker`, as rows for a dropdown menu. */
export function ModeMenuItems({ label = 'Theme' }: { label?: string }) {
  const { theme, setTheme } = useMode();
  return (
    <>
      <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
      <DropdownMenuGroup>
        {MODES.map(({ value, label: name, icon: Icon }) => (
          <DropdownMenuItem key={value} onSelect={() => setTheme(value)}>
            <Icon />
            {name}
            {theme === value ? (
              <span className="ml-auto text-xs text-muted-foreground">Current</span>
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </>
  );
}
