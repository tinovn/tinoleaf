// Frame of the pages before sign-in (login, forgot password, reset password): tino-ui AuthLayout with the panel's
// hero (its image, its logo or the leaf scene), the language switch and the theme toggle. Drawn from Boot only.
import { useState, type ReactNode } from "react";
import { AuthHero, AuthLayout, DuoIcon, IconButton } from "../tino-ui";
import { useText } from "../i18n";
import { isSafeLinkUrl } from "../router";
import type { Boot, Locale } from "../schema";
import { LeafScene } from "../brand/leaf-scene";
import { LoginHeroLogo, PanelLogo, sameOriginLogo } from "../brand/tinoleaf-logo";
import { LangSwitch } from "../shell/lang-switch";
import type { Theme } from "../shell/use-theme";
import { panelAppearanceDefaults } from "../theme/appearance";
import { resolvePaletteColors } from "../theme/palettes";

export interface AuthPageProps {
  boot: Boot;
  theme: Theme;
  onToggleTheme: () => void;
  onLocale: (locale: Locale) => void;
}

function LoginHeroImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !isSafeLinkUrl(src)) return null;
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      onError={() => setFailed(true)}
      className="size-full object-cover select-none"
    />
  );
}

// An empty title, text or footer of the panel means none; a missing one means the default.
export function AuthPageLayout({ boot, theme, onToggleTheme, onLocale, children }: AuthPageProps & { children: ReactNode }) {
  const t = useText();
  const loginHero = boot.panel.brand.login_hero;
  const heroLogo = loginHero || boot.panel.brand.login_scene ? null : sameOriginLogo(boot.panel.brand);
  const defaultChromeColor = resolvePaletteColors(panelAppearanceDefaults(boot.panel).palette, boot.panel.brand).chrome;
  return (
    <AuthLayout
      // The area only draws the staff badge here.
      area={boot.panel.area === "staff" && !boot.panel.hide_staff_badge ? "nhan-vien" : "khach"}
      brand={{ logo: <PanelLogo brand={boot.panel.brand} />, name: boot.panel.brand.name }}
      hero={
        <AuthHero
          canvas={
            loginHero ? (
              <LoginHeroImage key={loginHero.image_url} src={loginHero.image_url} />
            ) : heroLogo ? (
              <LoginHeroLogo src={heroLogo} name={boot.panel.brand.name} />
            ) : (
              <LeafScene chromeColor={defaultChromeColor} />
            )
          }
          label={
            loginHero
              ? loginHero.label || t.loginHeroLabel
              : heroLogo
                ? boot.panel.brand.name
                : t.loginHeroLabel
          }
          title={loginHero?.title ?? t.loginHeroTitle}
          text={loginHero?.text ?? t.loginHeroText}
        />
      }
      actions={
        <>
          {!boot.panel.single_locale && <LangSwitch onChange={onLocale} className="max-sm:hidden" />}
          <IconButton label={t.themeToggle} onClick={onToggleTheme}>
            <DuoIcon name={theme === "dark" ? "sun" : "moon"} className="size-5" />
          </IconButton>
        </>
      }
      foot={boot.panel.brand.login_footer ?? t.loginFoot}
    >
      {children}
    </AuthLayout>
  );
}
