'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { track } from '@/lib/analytics/client';

interface SearchPerformedProps {
  /** The words as `scrubSearchTerm` kept them; null when it dropped them. */
  term: string | null;
  resultCount: number;
  page: number;
}

/** `search_performed` for a results page with words; renders nothing. */
export function SearchPerformed({ term, resultCount, page }: SearchPerformedProps) {
  useEffect(() => {
    track('search_performed', { term, result_count: resultCount, page });
  }, [term, resultCount, page]);
  return null;
}

/**
 * `search_result_clicked` when a product card of the results is opened: the cards carry
 * `data-product-id` and `data-position`, and one listener here reads them.
 */
export function SearchResultClicks({
  term,
  children,
}: {
  term: string | null;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const onClick = (event: MouseEvent) => {
      const card =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-product-id][data-position]')
          : null;
      const productId = card?.dataset.productId;
      const position = Number(card?.dataset.position);
      if (productId === undefined || !Number.isInteger(position) || position < 1) return;
      track('search_result_clicked', { term, product_id: productId, position });
    };
    element.addEventListener('click', onClick);
    return () => {
      element.removeEventListener('click', onClick);
    };
  }, [term]);
  return <div ref={ref}>{children}</div>;
}
