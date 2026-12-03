/**
 * Google tag: the site's Google Analytics 4 stream ("portfolio", G-72HK8GG135), or whatever
 * PUBLIC_GOOGLE_TAG_ID names at build time — a GA4 "G-…" id or a Tag Manager "GTM-…" container.
 * Set it empty to turn analytics off.
 *
 * The CSP allows no inline scripts, so the tag is set up here (a bundled module) instead of the
 * usual inline snippet. It loads after the page is idle so it never delays the first scene, and
 * not at all on localhost or in automated browsers (tests, Lighthouse), so they send no data.
 */

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

export const TAG_ID: string = import.meta.env.PUBLIC_GOOGLE_TAG_ID ?? 'G-72HK8GG135';
const isGtm = /^GTM-[A-Z0-9]+$/i.test(TAG_ID);
const isGa4 = /^G-[A-Z0-9]+$/i.test(TAG_ID);

/** Whether this visit should be measured at all. */
export function analyticsOn(): boolean {
  if (!isGtm && !isGa4) return false;
  if (navigator.webdriver) return false;
  return !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}

/** Load the Google tag (as the container's install snippet does). */
export function initAnalytics(): void {
  if (!analyticsOn() || window.gtag) return;
  window.dataLayer = window.dataLayer ?? [];
  // gtag reads the `arguments` object, so it must be a function expression, not an arrow.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  if (isGa4) window.gtag('config', TAG_ID);
  const s = document.createElement('script');
  s.async = true;
  s.src = isGtm
    ? `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(TAG_ID)}`
    : `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(TAG_ID)}`;
  document.head.append(s);
}

/**
 * Send an event (a no-op when analytics is off). With Tag Manager it is a dataLayer event:
 * use a "Custom Event" trigger with the same name to forward it to GA4.
 */
export function track(event: string, params: Record<string, string | number | boolean> = {}) {
  if (!window.gtag) return;
  if (isGtm) window.dataLayer!.push({ event, ...params });
  else window.gtag('event', event, params);
}
