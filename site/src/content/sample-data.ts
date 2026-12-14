// Fixed sample rows for the previews (the Shop bakery of examples/shop); drawn with tino-ui, no API call.
import type { Hue, Tone } from "@tino/ui";
import type { Lang } from "../i18n";

export interface Product {
  id: string;
  name: string;
  category: string;
  hue: Hue;
  price: number;
  stock: number;
  visible: boolean;
}

export const PRODUCTS: Product[] = [
  { id: "p1", name: "Bánh kem dâu 20 cm", category: "Bánh kem", hue: "red", price: 390_000, stock: 32, visible: true },
  { id: "p2", name: "Croissant bơ", category: "Bánh ngọt", hue: "amber", price: 35_000, stock: 6, visible: true },
  { id: "p3", name: "Bánh mì bơ tỏi", category: "Bánh mì", hue: "green", price: 45_000, stock: 40, visible: true },
  { id: "p4", name: "Tiramisu hộp", category: "Bánh kem", hue: "red", price: 120_000, stock: 0, visible: true },
];

export type StockStatus = "in" | "low" | "out" | "hidden";

export const stockStatus = (p: Product): StockStatus =>
  !p.visible ? "hidden" : p.stock === 0 ? "out" : p.stock < 10 ? "low" : "in";

export const STOCK_TONE: Record<StockStatus, Tone> = { in: "ok", low: "warn", out: "bad", hidden: "off" };

/** VND as the panel writes it: `390.000 đ` (vi), `₫390,000` (en). */
export const money = (amount: number, lang: Lang): string =>
  lang === "vi" ? `${amount.toLocaleString("vi-VN")} đ` : `₫${amount.toLocaleString("en-US")}`;
