import { useTranslations } from 'next-intl';
import { describeGap, type Language } from '@/lib/catalog/forms';

interface PublishGapsProps {
  gaps: readonly string[];
  languages: readonly Language[];
}

/** What publishing still needs, in words, from the API's pointers. */
export function PublishGaps({ gaps, languages }: PublishGapsProps) {
  const t = useTranslations('admin.catalog.gaps');
  const tTranslations = useTranslations('admin.catalog.translations');
  if (gaps.length === 0) return <p className="text-body-sm text-success">{t('none')}</p>;
  const languageName = (code: string) =>
    languages.find((language) => language.code === code)?.nativeName ?? code;
  return (
    <ul className="list-inside list-disc space-y-1 text-body-sm">
      {gaps.map((pointer) => {
        const gap = describeGap(pointer);
        return (
          <li key={pointer}>
            {gap.kind === 'translation'
              ? t('translation', {
                  field: tTranslations(gap.field),
                  language: languageName(gap.language),
                })
              : gap.kind === 'field'
                ? t(gap.field)
                : gap.pointer}
          </li>
        );
      })}
    </ul>
  );
}
