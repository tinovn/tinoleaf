// The link tino-ui draws (TinoUIProvider `link`): a real <a href>, and a plain left click inside the panel goes
// through the router instead of a page load. Modified clicks, other targets, downloads, other origins and native
// link actions (`NativeLinkLabel`) stay native so the browser performs a full-page load.
import { useContext, type MouseEvent } from "react";
import { cx, type UILink, type UILinkProps } from "./tino-ui";
import { findNativeLinkMeta } from "./actions/link-action";
import type { Router } from "./router";
import { BadgeTonesContext } from "./shell/nav-badge";

export function createRouterLink(router: Router): UILink {
  return function RouterLink({ href, onClick, target, rel, download, className, children, ...rest }: UILinkProps) {
    const badgeTone = useContext(BadgeTonesContext).get(href);
    const nativeMeta = findNativeLinkMeta(children);
    const resolvedTarget = target ?? (nativeMeta?.newTab ? "_blank" : undefined);
    const resolvedRel = resolvedTarget === "_blank" ? (rel ?? "noopener noreferrer") : rel;
    const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (nativeMeta) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (resolvedTarget && resolvedTarget !== "_self") return;
      if (download !== undefined) return;
      if (new URL(href, window.location.href).origin !== window.location.origin) return;
      event.preventDefault();
      router.navigate(href);
    };
    return (
      <a
        href={href}
        target={resolvedTarget}
        rel={resolvedRel}
        download={download}
        onClick={handleClick}
        className={badgeTone ? cx(className, badgeTone) : className}
        {...rest}
      >
        {children}
      </a>
    );
  };
}
