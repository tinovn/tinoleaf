// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
import { DuoIcon, type DuoIconName } from "../icons/duo-icon";
import { cx, HUE_CLASS, type Hue } from "./utils";

export type IconTileSize = 32 | 36 | 40 | 42 | 52;

const ICON_TILE_BOX: Record<IconTileSize, string> = {
  32: "size-8 rounded-[10px]",
  36: "size-9 rounded-tile",
  40: "size-10 rounded-tile",
  42: "size-[42px] rounded-tile",
  52: "size-[52px] rounded-2xl",
};

export interface IconTileProps {
  icon: DuoIconName;
  hue?: Hue;
  size?: IconTileSize;
  className?: string;
}

/** Ô icon 2 lớp: 36 (bảng, thẻ số), 42 (thẻ, banner), 52 (đầu trang chi tiết). */
export function IconTile({ icon, hue = "slate", size = 36, className }: IconTileProps) {
  const ic = size >= 52 ? "size-7" : size >= 42 ? "size-[23px]" : "size-5";
  return (
    <span className={cx("grid shrink-0 place-items-center", ICON_TILE_BOX[size], HUE_CLASS[hue], className)}>
      <DuoIcon name={icon} className={ic} />
    </span>
  );
}

export type AvatarSize = 26 | 34 | 36 | 40;

const AVATAR_BOX: Record<AvatarSize, string> = {
  26: "size-[26px] text-[11px]",
  34: "size-[34px] text-[12.5px]",
  36: "size-9 text-[12.5px]",
  40: "size-10 text-sm",
};

export interface AvatarProps {
  initials: string;
  hue?: Hue;
  size?: AvatarSize;
  className?: string;
}

// Chữ tắt là chữ (cần 4,5:1): màu hue trên nền hue nhạt không đạt (xanh lá 3,15:1). Mặc định theo thiết kế
// (Screen.dc.html): nền deep chữ trắng; màu khác: nền hue nhạt, chữ ink.
const AVATAR_TONE: Record<Hue, string> = {
  green: "bg-deep text-white",
  blue: "bg-hue-blue-bg text-ink",
  violet: "bg-hue-violet-bg text-ink",
  amber: "bg-hue-amber-bg text-ink",
  red: "bg-hue-red-bg text-ink",
  teal: "bg-hue-teal-bg text-ink",
  slate: "bg-hue-slate-bg text-ink",
};

/** Ảnh đại diện chữ viết tắt hình tròn. */
export function Avatar({ initials, hue = "green", size = 36, className }: AvatarProps) {
  return (
    <span
      className={cx(
        "grid shrink-0 place-items-center rounded-full font-bold",
        AVATAR_BOX[size],
        AVATAR_TONE[hue],
        className,
      )}
    >
      {initials}
    </span>
  );
}
