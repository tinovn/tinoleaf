import type { Metadata } from "next";
import { notFoundMetadata } from "../../../../lib/metadata";
import { SiteNotFound } from "../../../../views/not-found";

export const metadata: Metadata = notFoundMetadata("vi");

export default function VietnameseNotFoundPage() {
  return <SiteNotFound />;
}
