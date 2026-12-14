// Signs in the first administrator once and keeps the session in ADMIN_STATE for the specs that only need a
// signed-in admin. The panel allows 20 login attempts per IP in 15 minutes, failures included, and every spec
// signs in from 127.0.0.1. Specs that sign out, switch users or test the login itself sign in on their own:
// signing out would end this shared session for the specs after them.
import { test as setup } from "@playwright/test";
import { ADMIN, ADMIN_STATE, signIn } from "./fixtures/login";

setup("sign in the first administrator", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.context().storageState({ path: ADMIN_STATE });
});
