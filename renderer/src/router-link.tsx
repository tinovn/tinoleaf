// The link tino-ui draws (TinoUIProvider `link`): a real <a href>, and a plain left click inside the panel goes
// through the router instead of a page load. Modified clicks, other targets and other origins stay native.
import type { MouseEvent } from "react";
import type { UILink, UILinkProps } from "./tino-ui";
import type { Router } from "./router";

export function createRouterLink(router: Router): UILink {
  return function RouterLink({ href, onClick, target, download, children, ...rest }: UILinkProps) {
    const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (target && target !== "_self") return;
      if (download !== undefined) return;
      if (new URL(href, window.location.href).origin !== window.location.origin) return;
      event.preventDefault();
      router.navigate(href);
    };
    return (
      <a href={href} target={target} download={download} onClick={handleClick} {...rest}>
        {children}
      </a>
    );
  };
}
