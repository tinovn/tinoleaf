// Language switch (design: showcase tinoleaf frame): a two-way Segmented on the top bar and the sign-in page, and a
// radio group in the account menu (the top bar hides the Segmented below 768 px). Each language is named in itself.
import { Check } from "lucide-react";
import { cx, FOCUS_RING, Segmented } from "../tino-ui";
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

export function LangMenuItems({ onChange }: { onChange: (locale: Locale) => void }) {
  const t = useText();
  const locale = useLocale();
  return (
    <div role="group" aria-label={t.langGroup} className="mb-1 flex flex-col">
      <span className="px-2.5 pt-1 pb-1 text-[11px] font-bold tracking-[0.07em] text-ink-3 uppercase">
        {t.langGroup}
      </span>
      {useOptions().map(([value, name]) => (
        <button
          key={value}
          type="button"
          role="menuitemradio"
          aria-checked={locale === value}
          onClick={() => onChange(value)}
          className={cx(
            "flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
            FOCUS_RING,
          )}
        >
          <span lang={value} className="flex-1">
            {name}
          </span>
          <Check aria-hidden="true" className={cx("size-4 text-brand-ink", locale !== value && "opacity-0")} />
        </button>
      ))}
    </div>
  );
}
