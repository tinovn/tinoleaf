import type { Metadata } from "next";
import { homeMetadata } from "../../../lib/metadata";
import { SiteHome } from "../../../views/home";

export const metadata: Metadata = homeMetadata("vi");

export default function VietnameseHomePage() {
  return <SiteHome />;
}
