export interface FaviconColors {
  /** The theme's accent. */
  primary: string;
  /** The side menu's background. */
  sidebar: string;
}

/** Redraws the tab's icon from `draw` (an SVG) now, and whenever the theme or light/dark changes. */
export function syncFavicon(
  draw: (colors: FaviconColors) => string,
  root: HTMLElement = document.documentElement,
): () => void {
  let current = '';
  const update = () => {
    const style = getComputedStyle(root);
    const primary = style.getPropertyValue('--primary').trim();
    const sidebar = style.getPropertyValue('--sidebar').trim();
    const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!primary || !link) return;
    const href = `data:image/svg+xml,${encodeURIComponent(draw({ primary, sidebar }))}`;
    if (href === current) return;
    current = href;
    link.href = href;
  };
  update();
  const observer = new MutationObserver(update);
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  return () => observer.disconnect();
}
