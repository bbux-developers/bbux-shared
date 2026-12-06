// Site-wide config (bbux cms-design/27, "E4 contract" → "Pages and Make
// editable"). A site calls `configureSite` once (e.g. in main.tsx) with the
// pages and site-wide regions it has; the editor's page switcher lists them via
// the preview's `ready`.

/** One page of the site, as the editor's page switcher lists it. */
import {
  configureCollection,
  type ConfiguredSiteCollection,
  type SiteCollection,
} from './collections';
import type { BlockRegistry } from './registry';
import type { Block } from './types';

export interface SitePage {
  /** The page's path ("/", "/services"), as `<BbuxPage path>` uses it. */
  path: string;
  /** The page's title (used when "Make editable" creates the draft). */
  title: string;
}

/** A site-wide region (header, footer) bbux can edit, shown by `<BbuxRegion name>`. */
export interface SiteRegion {
  /** What the editor calls it ("Header"); defaults to the name, capitalised. */
  label?: string;
  /** The blocks this region can hold (kept apart from the pages' registry). */
  registry: BlockRegistry;
  /** The site's hardcoded region: rendered until bbux has published blocks,
   *  and what the editor's "Make editable" starts from. */
  defaultBlocks: readonly Block[];
}

/** A region as `getSiteRegions` returns it. */
export interface ConfiguredSiteRegion extends SiteRegion {
  name: string;
  label: string;
}

export const REGION_NAME_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

export interface SiteConfig {
  pages: readonly SitePage[];
  /** True when the site's router ends with `<BbuxCatchAll>`, so pages created
   *  in bbux (at paths the code doesn't know) are served. The editor's
   *  "New page" stays disabled without it. */
  catchAll?: boolean;
  /** Site-wide regions by name (`header`, `footer`): lowercase letters,
   *  digits and dashes, starting with a letter. */
  regions?: Readonly<Record<string, SiteRegion>>;
  /** Collections by name (`projects`): a bbux definition's entries, each with
   *  a page at the collection's `path` (render it with `<BbuxEntryPage>`). */
  collections?: Readonly<Record<string, SiteCollection>>;
}

let sitePages: SitePage[] | null = null;
let siteCatchAll = false;
let siteRegions: ConfiguredSiteRegion[] = [];
let siteCollections: ConfiguredSiteCollection[] = [];

function regionLabel(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, ' ');
}

/**
 * Tell bbux about the site's pages. Call once, before rendering. A later call
 * replaces the earlier config. Entries are copied as plain `{ path, title }`.
 */
export function configureSite(config: SiteConfig): void {
  sitePages = config.pages.map(({ path, title }) => ({ path, title }));
  siteCatchAll = config.catchAll === true;
  siteRegions = Object.entries(config.regions ?? {}).flatMap(([name, region]) => {
    if (!REGION_NAME_PATTERN.test(name)) {
      console.warn(`@bbux/site: region "${name}" ignored: use lowercase letters, digits and dashes`);
      return [];
    }
    return [{ ...region, name, label: region.label ?? regionLabel(name) }];
  });
  siteCollections = Object.entries(config.collections ?? {}).flatMap(([name, c]) => {
    const configured = configureCollection(name, c);
    if (typeof configured === 'string') {
      console.warn(`@bbux/site: collection "${name}" ignored: ${configured}`);
      return [];
    }
    return [configured];
  });
}

/** The collections given to `configureSite`, in declaration order. */
export function getSiteCollections(): ConfiguredSiteCollection[] {
  return siteCollections.map((c) => ({ ...c }));
}

/** One configured collection, or null when `configureSite` didn't declare it. */
export function getSiteCollection(name: string): ConfiguredSiteCollection | null {
  return siteCollections.find((c) => c.name === name) ?? null;
}

/** The regions given to `configureSite`, in declaration order. */
export function getSiteRegions(): ConfiguredSiteRegion[] {
  return siteRegions.map((r) => ({ ...r }));
}

/** One configured region, or null when `configureSite` didn't declare it. */
export function getSiteRegion(name: string): ConfiguredSiteRegion | null {
  return siteRegions.find((r) => r.name === name) ?? null;
}

/** Whether `configureSite` said the site has a catch-all route. */
export function getSiteCatchAll(): boolean {
  return siteCatchAll;
}

/** The pages given to `configureSite`, or null when it hasn't been called. */
export function getSitePages(): SitePage[] | null {
  return sitePages ? sitePages.map((p) => ({ ...p })) : null;
}

/** Tests only: forget the config. */
export function resetSiteConfig(): void {
  sitePages = null;
  siteCatchAll = false;
  siteRegions = [];
  siteCollections = [];
}
