// Language switch (design: showcase tinoleaf frame): a two-way Segmented on the sign-in page, and the TopbarLocale
// configuration passed to tino-ui Topbar (Segmented from 768 px, menuitemradio in the account menu below 768 px).
// Each language is named in itself.
import { Segmented, type TopbarLocale } from "../tino-ui";
import { useLocale, useText } from "../i18n";
import type { Locale } from "../schema";

function useOptions(): Array<[Locale, string]> {
  const t = useText();
  return [
    ["vi", t.langVi],
    ["en", t.langEn],
  ];
}

export function LangSwitch({ onChange, className }: { onChange: (locale: Locale) => void; className?: string }) {
  const t = useText();
  return (
    <Segmented label={t.langGroup} value={useLocale()} onChange={onChange} options={useOptions()} className={className} />
  );
}

export function useTopbarLocale(onChange: (locale: Locale) => void): TopbarLocale {
  const t = useText();
  return {
    label: t.langGroup,
    value: useLocale(),
    options: useOptions(),
    onChange: (value) => {
      if (value === "vi" || value === "en") onChange(value);
    },
  };
}
