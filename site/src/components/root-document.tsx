// Shared HTML shell for the English and Vietnamese root layouts and global 404 page.
// Loads /theme-init.js synchronously before paint so a saved light/dark choice never flashes without inline scripts.
import type { ReactNode } from "react";
import type { Lang } from "../i18n";
import { SiteProviders } from "../providers";

export function RootDocument({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <html lang={lang} data-theme="dark" suppressHydrationWarning>
      <head>
        <script src="/theme-init.js" />
      </head>
      <body className="bg-tl-bg font-sans text-tl-ink antialiased">
        <SiteProviders lang={lang}>{children}</SiteProviders>
      </body>
    </html>
  );
}
