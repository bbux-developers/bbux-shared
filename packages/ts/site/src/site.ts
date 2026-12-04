// Site-wide config (bbux cms-design/27, "E4 contract" → "Pages and Make
// editable"). A site calls `configureSite` once (e.g. in main.tsx) with the
// pages it has; the editor's page switcher lists them via the preview's `ready`.

/** One page of the site, as the editor's page switcher lists it. */
export interface SitePage {
  /** The page's path ("/", "/services"), as `<BbuxPage path>` uses it. */
  path: string;
  /** The page's title (used when "Make editable" creates the draft). */
  title: string;
}

export interface SiteConfig {
  pages: readonly SitePage[];
  /** True when the site's router ends with `<BbuxCatchAll>`, so pages created
   *  in bbux (at paths the code doesn't know) are served. The editor's
   *  "New page" stays disabled without it. */
  catchAll?: boolean;
}

let sitePages: SitePage[] | null = null;
let siteCatchAll = false;

/**
 * Tell bbux about the site's pages. Call once, before rendering. A later call
 * replaces the earlier config. Entries are copied as plain `{ path, title }`.
 */
export function configureSite(config: SiteConfig): void {
  sitePages = config.pages.map(({ path, title }) => ({ path, title }));
  siteCatchAll = config.catchAll === true;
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
}
