// Page not found, inside the site frame, with a way back to Home in the same language.
import { IconTile } from "@tino/ui";
import { ArrowLeft } from "lucide-react";
import { LinkButton, SiteFooter, SiteHeader } from "../blocks/site-parts";
import { siteText } from "../content/site-text";
import { useSiteEnv } from "../env";

export function SiteNotFound() {
  const { lang, href } = useSiteEnv();
  const s = siteText(lang);
  return (
    <div className="flex min-h-dvh flex-col bg-panel font-sans text-ink">
      <SiteHeader current="none" />
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col items-center justify-center px-[clamp(16px,4vw,40px)] py-20 text-center">
        <IconTile icon="doc" hue="green" size={52} />
        <p className="mt-5 font-mono text-[13px] font-semibold tracking-[0.06em] text-brand-ink tabular-nums">
          404
        </p>
        <h1 className="mt-1.5 text-[26px] leading-tight font-bold tracking-[-0.03em] text-ink">
          {s.notFoundTitle}
        </h1>
        <p className="mt-2 max-w-[44ch] text-sm leading-relaxed text-ink-3">{s.notFoundText}</p>
        <div className="mt-6">
          <LinkButton
            href={href.home()}
            icon={<ArrowLeft aria-hidden="true" className="size-4" strokeWidth={2.2} />}
          >
            {s.backHome}
          </LinkButton>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
