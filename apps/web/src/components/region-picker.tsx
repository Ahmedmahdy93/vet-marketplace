import { MapPin } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { RegionSelect } from '@/components/region-select';
import { buttonVariants } from '@/components/ui/button';
import { chooseRegion } from '@/lib/region/actions';
import { currentRegion, loadRegions } from '@/lib/region/server';
import { cn } from '@/lib/utils';

interface RegionPickerProps {
  /** The header's small version; the inline one has a visible label. */
  compact?: boolean;
  className?: string | undefined;
}

/**
 * Where the buyer is: the governorate that decides which offers the storefront shows. The
 * choice is kept in a cookie by a Server Action (see lib/region), so every page honours it.
 */
export async function RegionPicker({ compact = false, className }: RegionPickerProps) {
  const [t, locale] = await Promise.all([getTranslations('region'), getLocale()]);
  const [regions, current] = await Promise.all([loadRegions(locale), currentRegion(locale)]);
  const id = compact ? 'region-header' : 'region-inline';
  return (
    <form
      action={chooseRegion.bind(null, locale)}
      className={cn('flex items-center gap-2', className)}
    >
      <label htmlFor={id} className={compact ? 'sr-only' : 'text-label whitespace-nowrap'}>
        {t('label')}
      </label>
      <MapPin aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      <RegionSelect
        id={id}
        name="region"
        defaultValue={current?.code ?? ''}
        className={compact ? 'h-9 min-w-36 text-body-sm' : 'max-w-xs'}
      >
        <option value="">{t('all')}</option>
        {regions.map((region) => (
          <option key={region.code} value={region.code}>
            {region.name}
          </option>
        ))}
      </RegionSelect>
      <noscript>
        <button type="submit" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {t('apply')}
        </button>
      </noscript>
    </form>
  );
}
