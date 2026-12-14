// axe (WCAG 2.2 AA) and the no-side-scroll check, as in tinowaf/dashboard/e2e/fixtures/axe.ts. No rule is
// switched off.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function expectNoViolations(page: Page, name: string) {
  // Menus and dialogs fade in: measured mid-fade their text reads as low contrast. An animation cancelled
  // meanwhile (a dialog that just closed) rejects `finished`: ignore it.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`,
  );
  expect(summary, `${name}: ${summary.join("\n")}`).toEqual([]);
}

/** The page never scrolls sideways at the current width. */
export async function expectNoSideScroll(page: Page, name: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, name).toBeLessThanOrEqual(0);
}
