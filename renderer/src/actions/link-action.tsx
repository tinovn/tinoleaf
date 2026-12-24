// Link action helpers (schema v1.10): renders safe native `<a href>` link buttons (header actions and empty-state
// CTA buttons) and row menu items that bypass the SPA router (`router-link.tsx` inspects `NativeLinkLabel`), never
// open a dialog or call `_action`, and add `target="_blank" rel="noopener noreferrer"`, an `ExternalLink` icon and
// screen-reader text when `new_tab: true`.
import { ExternalLink } from "lucide-react";
import { isValidElement, type ReactNode } from "react";
import { Button, type ButtonKind, type ButtonSize, type MenuItem } from "../tino-ui";
import { useText } from "../i18n";
import { isSafeExternalUrl, isSafeHeaderUrl, isSafeLinkUrl } from "../router";
import type { CustomAction, EmptyStateAction, Row } from "../schema";
import { actionIcon } from "./action-dialog";

export interface NativeLinkLabelProps {
  label: string;
  newTab?: boolean;
  newTabText?: string;
}

/** Label child for native links rendered through tino-ui `Button` or `Menu`; signals `RouterLink` to skip SPA routing. */
export function NativeLinkLabel({ label, newTab, newTabText }: NativeLinkLabelProps) {
  if (!newTab) return <>{label}</>;
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      <span className="truncate">{label}</span>
      {" "}
      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />
      {newTabText && <span className="sr-only">{newTabText}</span>}
    </span>
  );
}

export interface NativeLinkMeta {
  native: true;
  newTab: boolean;
}

/** Detects a `NativeLinkLabel` inside `<Link>` children (including inside `tino-ui` `Menu` item wrappers). */
export function findNativeLinkMeta(node: ReactNode, depth = 0): NativeLinkMeta | null {
  if (depth > 4 || node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findNativeLinkMeta(child, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (isValidElement<{ children?: ReactNode; newTab?: boolean }>(node)) {
    if (node.type === NativeLinkLabel) {
      return { native: true, newTab: Boolean(node.props.newTab) };
    }
    return findNativeLinkMeta(node.props.children, depth + 1);
  }
  return null;
}

/** `url` when link action `action` may open it: a path of this site, or an `https://` address when it is `external`. */
export function linkActionUrl(action: CustomAction, url: string | undefined): string | undefined {
  const safe = action.external ? isSafeExternalUrl(url) && url.startsWith("https://") : isSafeLinkUrl(url);
  return safe ? url : undefined;
}

export interface LinkActionButtonProps {
  action: CustomAction;
  url: string | undefined;
  kind?: ButtonKind;
  size?: ButtonSize;
}

/** Header link action styled as a tino-ui Button (`<a href>`), hidden when `linkActionUrl` refuses `url`. */
export function LinkActionButton({ action, url, kind = "secondary", size }: LinkActionButtonProps) {
  const t = useText();
  const href = linkActionUrl(action, url);
  if (!href) return null;
  const newTab = action.new_tab || action.external;
  return (
    <Button
      kind={kind}
      size={size}
      icon={actionIcon(action.icon, size === "sm" ? "sm" : "md")}
      href={href}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener noreferrer" : undefined}
    >
      <NativeLinkLabel label={action.label} newTab={newTab} newTabText={t.opensNewTab} />
    </Button>
  );
}

/** Link of a page header, declared in the app's code: a page of the panel opens in place, any other address loads. */
export function HeaderLinkButton({ action, base, kind = "secondary" }: { action: CustomAction; base: string; kind?: ButtonKind }) {
  if (!isSafeHeaderUrl(action.url)) return null;
  if (!action.url.startsWith("/")) return <ExternalHeaderLink action={action} url={action.url} kind={kind} />;
  if (!isPanelUrl(action.url, base) || action.new_tab) return <LinkActionButton action={action} url={action.url} kind={kind} />;
  return (
    <Button kind={kind} icon={actionIcon(action.icon, "md")} href={action.url}>
      {action.label}
    </Button>
  );
}

/** The same link as an item of the menu that holds the page's buttons on a phone. */
export function buildHeaderLinkMenuItem(action: CustomAction, base: string, newTabText: string): MenuItem | null {
  if (!isSafeHeaderUrl(action.url)) return null;
  const inPlace = !action.new_tab && isPanelUrl(action.url, base);
  return {
    key: `custom:${action.name}`,
    label: inPlace ? action.label : <NativeLinkLabel label={action.label} newTab={action.new_tab} newTabText={newTabText} />,
    icon: actionIcon(action.icon, "md"),
    href: action.url,
  };
}

/** Whether `url` is a page of the panel at `base`, which the router opens in place. */
export const isPanelUrl = (url: string, base: string) => url === base || ["/", "?"].some((next) => url.startsWith(base + next));

function ExternalHeaderLink({ action, url, kind }: { action: CustomAction; url: string; kind: ButtonKind }) {
  const t = useText();
  return (
    <Button kind={kind} icon={actionIcon(action.icon, "md")} href={url} target="_blank" rel="noopener noreferrer">
      <NativeLinkLabel label={action.label} newTab newTabText={t.opensNewTab} />
    </Button>
  );
}

/** Builds a row-menu `MenuItem` for a link action when `_can.actions[name]` is true and `_action_urls[name]` is safe. */
export function buildRowLinkMenuItem(action: CustomAction, row: Row, newTabText: string): MenuItem | null {
  if (!action.link) return null;
  if (row._can.actions?.[action.name] !== true) return null;
  const url = linkActionUrl(action, row._action_urls?.[action.name]);
  if (!url) return null;
  return {
    key: `custom:${action.name}`,
    label: (
      <NativeLinkLabel label={action.label} newTab={action.new_tab || action.external} newTabText={newTabText} />
    ),
    icon: actionIcon(action.icon, "md"),
    tone: action.color === "danger" ? "danger" : undefined,
    href: url,
  };
}

/** Primary `<a href>` button for `EmptyState.action`, hidden when `url` fails `isSafeLinkUrl`. */
export function EmptyStateActionButton({ action }: { action: EmptyStateAction }) {
  if (!isSafeLinkUrl(action.url)) return null;
  return (
    <Button kind="primary" href={action.url}>
      <NativeLinkLabel label={action.label} />
    </Button>
  );
}
