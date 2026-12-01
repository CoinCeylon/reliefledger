export type AppRoute =
  | { view: 'portal-home' }
  | { view: 'portal-campaigns' }
  | { view: 'portal-campaign-detail'; campaignId: string }
  | { view: 'dashboard' };

/**
 * Parses a browser pathname into a strongly typed route descriptor.
 * Keeps `/portal`, `/portal/campaigns`, `/portal/campaigns/:id`, and `/dashboard` cleanly separated.
 */
export function parseRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean === '/dashboard' || clean.startsWith('/dashboard/')) {
    return { view: 'dashboard' };
  }

  if (clean === '/portal/campaigns') {
    return { view: 'portal-campaigns' };
  }

  if (clean.startsWith('/portal/campaigns/')) {
    const id = decodeURIComponent(clean.slice('/portal/campaigns/'.length));
    if (id) {
      return { view: 'portal-campaign-detail', campaignId: id };
    }
    return { view: 'portal-campaigns' };
  }

  // Root `/` and `/portal` both render the Public Transparency Portal homepage
  return { view: 'portal-home' };
}

/**
 * Navigates via History API and notifies listeners without full page reloads.
 */
export function navigateTo(to: string): void {
  if (typeof window === 'undefined') return;
  const [pathOnly, hashOnly] = to.split('#');
  const targetPath = pathOnly || window.location.pathname;
  const currentFull = window.location.pathname + window.location.hash;
  const nextFull = hashOnly ? `${targetPath}#${hashOnly}` : targetPath;

  if (currentFull !== nextFull) {
    window.history.pushState({}, '', nextFull);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }

  if (hashOnly) {
    window.setTimeout(() => {
      const el = document.getElementById(hashOnly);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
