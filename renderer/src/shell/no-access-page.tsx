// `_me` answered 403: signed in (often on the app's own pages) but without `view_panel`. No frame, no menu: one
// sentence in the renderer's words and the sign-out button.
import { Button, EmptyState } from "../tino-ui";
import { PanelLogo } from "../brand/tinoleaf-logo";
import { useText } from "../i18n";
import type { Brand } from "../schema";

export function NoAccessPage({ brand, onSignOut }: { brand: Brand; onSignOut: () => void }) {
  const t = useText();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-canvas px-5 py-10 text-ink">
      <PanelLogo brand={brand} />
      <div className="w-full max-w-[460px] rounded-card bg-panel shadow-card">
        <EmptyState
          icon="lock"
          title={t.noAccessTitle}
          text={t.noAccessText}
          action={<Button onClick={onSignOut}>{t.signOut}</Button>}
        />
      </div>
    </main>
  );
}
