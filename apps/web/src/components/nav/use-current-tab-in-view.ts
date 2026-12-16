import { type RefObject, useEffect } from 'react';

/** Room left beside the tab once it is in view: the bar's own inline padding (`px-4`). */
const MARGIN = 16;

/**
 * Brings the current tab (`aria-current="page"`) into view in a tab bar that scrolls sideways,
 * after every navigation: with many tabs, the current one can sit past the bar's edge. Only the
 * bar scrolls, never the page, and the arithmetic holds in both writing directions (scrolling by a
 * positive `left` always shows more of what lies to the right).
 */
export function useCurrentTabInView(bar: RefObject<HTMLElement | null>, pathname: string): void {
  useEffect(() => {
    const element = bar.current;
    if (element === null) return;
    const tab = element.querySelector<HTMLElement>('[aria-current="page"]');
    if (tab === null) return;
    const outer = element.getBoundingClientRect();
    const inner = tab.getBoundingClientRect();
    if (inner.left < outer.left) {
      element.scrollBy({ left: inner.left - outer.left - MARGIN });
    } else if (inner.right > outer.right) {
      element.scrollBy({ left: inner.right - outer.right + MARGIN });
    }
  }, [bar, pathname]);
}
