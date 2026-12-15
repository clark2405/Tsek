/**
 * The path the site is served under: "/" locally, "/Tsek" on GitHub Pages
 * (set at build time with VITE_BASE_PATH). The browser router and the
 * prerender must both use it, or prerendered links miss the prefix.
 */
const baseUrl = import.meta.env.BASE_URL || '/';

export const routerBasename = baseUrl === '/' ? '/' : baseUrl.replace(/\/+$/, '');

/** Turns a URL path into an app route: "/tsek/login/" -> "/login". */
export function toAppPath(pathname: string, basename: string = routerBasename): string {
  let p = pathname || '/';
  if (basename !== '/' && (p === basename || p.startsWith(`${basename}/`))) {
    p = p.slice(basename.length) || '/';
  }
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p || '/';
}

/** Turns an app route into a URL path: "/login" -> "/tsek/login". */
export function toUrlPath(route: string, basename: string = routerBasename): string {
  if (basename === '/') return route;
  return route === '/' ? `${basename}/` : `${basename}${route}`;
}
