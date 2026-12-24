// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
import type { SVGProps } from "react";
import { DUO, type DuoIconName } from "./duo-icons";

export type DuoIconProps = {
  name: DuoIconName;
  title?: string;
} & Omit<SVGProps<SVGSVGElement>, "children">;

export function DuoIcon({ name, title, ...rest }: DuoIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      focusable="false"
      aria-hidden={title ? undefined : "true"}
      role={title ? "img" : undefined}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {DUO[name]}
    </svg>
  );
}

export { DUO, type DuoIconName };
