'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import type { Locale } from '@/i18n/routing';
import { price } from '@/lib/money';
import { axisDays, chartScale, heightOf, largestOf, type SalesDay } from '@/lib/reports/forms';
import { cn } from '@/lib/utils';

/** A calendar day from the API (yyyy-mm-dd) as an instant the `date` format reads. */
const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** The plot is drawn in a 1000 × 1000 box stretched to the card; strokes keep their width. */
const BOX = 1000;

/** A share of the plot as a CSS length. */
const percent = (value: number): string => `${String(value)}%`;

/** A point of the plot's box, from shares of the plot across and down. */
const pointAt = (x: number, y: number): string =>
  `${String((x * BOX) / 100)},${String((y * BOX) / 100)}`;

interface SalesChartProps {
  days: readonly SalesDay[];
  locale: Locale;
}

/**
 * Sales per day as an area: one series, so no legend. The crosshair snaps to the day under the
 * pointer and the readout gives its sales and orders. From the keyboard the plot is a slider over
 * the days (arrows, Page Up and Down for a week, Home and End), and a screen reader hears the
 * day's figures as the slider's value; the table under the chart carries every figure without
 * hovering. Time runs left to right in both languages, as the dates and amounts do.
 */
export function SalesChart({ days, locale }: SalesChartProps) {
  const t = useTranslations('reports.chart');
  const format = useFormatter();
  const [active, setActive] = useState<number | undefined>(undefined);
  const scale = chartScale(largestOf(days.map((day) => day.gmv)));
  const count = days.length;
  const last = count - 1;
  const ticks = axisDays(count);
  /** Across, in percent of the plot: the first day at the start, the last at the end. */
  const xOf = (index: number): number => (count <= 1 ? 50 : (index / last) * 100);
  /** Down, in percent of the plot: the top of the axis at 0, the baseline at 100. */
  const yOf = (day: SalesDay): number => (1 - heightOf(day.gmv, scale)) * 100;
  const points = days.map((day, index) => pointAt(xOf(index), yOf(day)));
  const line = points.length === 0 ? '' : `M${points.join('L')}`;
  const area =
    points.length === 0
      ? ''
      : `M${pointAt(xOf(0), 100)}L${points.join('L')}L${pointAt(xOf(last), 100)}Z`;
  const tickLabel = (value: number) =>
    format.number(value, {
      notation: 'compact',
      maximumFractionDigits: 1,
      numberingSystem: 'latn',
    });
  const shown = active === undefined ? undefined : days[active];
  const orders = (day: SalesDay) =>
    t('orders', { count: day.orders, n: format.number(day.orders, 'integer') });
  /** What a screen reader hears for the slider's day: the latest day until one is chosen. */
  const focused = days[active ?? last];
  const valueText =
    focused === undefined
      ? undefined
      : `${format.dateTime(dayDate(focused.day), 'date')}: ${price(focused.gmv, locale)}, ${orders(focused)}`;

  const moveTo = (event: PointerEvent<HTMLDivElement>) => {
    if (count === 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
    setActive(Math.round(ratio * last));
  };
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    if (count === 0) return;
    const from = active ?? last;
    const keys: Record<string, number> = {
      ArrowLeft: Math.max(from - 1, 0),
      ArrowDown: Math.max(from - 1, 0),
      ArrowRight: Math.min(from + 1, last),
      ArrowUp: Math.min(from + 1, last),
      PageDown: Math.max(from - 7, 0),
      PageUp: Math.min(from + 7, last),
      Home: 0,
      End: last,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };

  return (
    <div className="flex gap-2" dir="ltr">
      {/* The amounts axis: round figures in pounds, compact past a thousand. */}
      <div aria-hidden="true" className="relative h-56 w-12 shrink-0">
        {scale.ticks.map((tick) => (
          <span
            key={tick}
            className="absolute end-0 -translate-y-1/2 text-caption text-muted-foreground tabular-nums"
            style={{ top: percent((1 - tick / scale.top) * 100) }}
          >
            {tickLabel(tick)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div
          role="slider"
          tabIndex={count === 0 ? -1 : 0}
          aria-label={t('label')}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={Math.max(last, 0)}
          aria-valuenow={Math.max(active ?? last, 0)}
          aria-valuetext={valueText}
          className="relative h-56 touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onPointerMove={moveTo}
          onPointerDown={moveTo}
          onPointerLeave={() => {
            setActive(undefined);
          }}
          onFocus={() => {
            setActive((current) => current ?? (count === 0 ? undefined : last));
          }}
          onBlur={() => {
            setActive(undefined);
          }}
          onKeyDown={step}
        >
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${String(BOX)} ${String(BOX)}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {scale.ticks.map((tick) => (
              <line
                key={tick}
                x1={0}
                x2={BOX}
                y1={(1 - tick / scale.top) * BOX}
                y2={(1 - tick / scale.top) * BOX}
                vectorEffect="non-scaling-stroke"
                className="stroke-border"
                strokeWidth={1}
              />
            ))}
            <path d={area} className="fill-chart-1/10" />
            <path
              d={line}
              vectorEffect="non-scaling-stroke"
              className="fill-none stroke-chart-1"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
          {shown !== undefined && active !== undefined && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-px bg-foreground/30"
                style={{ left: percent(xOf(active)) }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-card bg-chart-1"
                style={{ left: percent(xOf(active)), top: percent(yOf(shown)) }}
              />
            </>
          )}
          {count === 1 && days[0] !== undefined && active === undefined && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-card bg-chart-1"
              style={{ left: '50%', top: percent(yOf(days[0])) }}
            />
          )}
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border bg-popover px-3 py-2 text-popover-foreground shadow-md',
              shown === undefined && 'hidden',
            )}
            style={
              active === undefined
                ? undefined
                : {
                    left: percent(xOf(active)),
                    transform:
                      xOf(active) < 20
                        ? 'translateX(8px)'
                        : xOf(active) > 80
                          ? 'translateX(calc(-100% - 8px))'
                          : 'translateX(-50%)',
                  }
            }
          >
            {shown !== undefined && (
              <>
                <p className="text-title" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
                  <bdi>{price(shown.gmv, locale)}</bdi>
                </p>
                <p
                  className="text-caption text-muted-foreground"
                  dir={locale === 'ar' ? 'rtl' : 'ltr'}
                >
                  {format.dateTime(dayDate(shown.day), 'date')}
                  {' · '}
                  {orders(shown)}
                </p>
              </>
            )}
          </div>
        </div>
        {/* The time axis: the first and last days and a few between, every other one on a phone. */}
        <div aria-hidden="true" className="relative mt-1 h-5">
          {ticks.map((index, at) => {
            const day = days[index];
            if (day === undefined) return null;
            const x = xOf(index);
            return (
              <span
                key={day.day}
                className={cn(
                  'absolute top-0 text-caption whitespace-nowrap text-muted-foreground tabular-nums',
                  at % 2 === 1 && at !== ticks.length - 1 && 'max-sm:hidden',
                )}
                style={{
                  left: percent(x),
                  transform:
                    count > 1 && index === 0
                      ? undefined
                      : count > 1 && index === last
                        ? 'translateX(-100%)'
                        : 'translateX(-50%)',
                }}
              >
                {format.dateTime(dayDate(day.day), {
                  day: 'numeric',
                  month: 'short',
                  timeZone: 'UTC',
                  numberingSystem: 'latn',
                })}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
