// Profile page ({path}/profile, `_schema?page=profile`), laid out as the design system pattern "bao-mat": the
// two-step sign-in and password cards side by side from 1241 px (one card alone takes the row), the signed-in
// sessions table across the row.
// What shows follows `Page.profile` (http-contract.md §4).
import { PageGrid, PageHeader } from "../../tino-ui";
import { useText } from "../../i18n";
import type { Page, ProfileCapabilities } from "../../schema";
import { PasswordCard } from "./password-card";
import { SessionsTable } from "./sessions-table";
import { TwoFactorCard } from "./two-factor-card";

export function ProfilePage({ page, profile }: { page: Page; profile: ProfileCapabilities }) {
  const t = useText();
  const twoFactor = profile.two_factor ? <TwoFactorCard enabled={profile.two_factor_enabled} codesLeft={profile.recovery_codes_left ?? 0} /> : null;
  const password = profile.change_password ? <PasswordCard minLength={profile.password_min_length} /> : null;
  return (
    <>
      <PageHeader title={page.page.title} sub={t.profileSub} />
      <PageGrid>
        {twoFactor && password ? (
          <>
            {twoFactor}
            {password}
          </>
        ) : (
          (twoFactor ?? password) && <PageGrid.Full>{twoFactor ?? password}</PageGrid.Full>
        )}
        {profile.sessions && (
          <PageGrid.Full>
            <SessionsTable timezone={page.panel.timezone} />
          </PageGrid.Full>
        )}
      </PageGrid>
    </>
  );
}
