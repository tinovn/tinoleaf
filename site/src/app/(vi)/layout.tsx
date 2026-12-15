import type { Metadata } from "next";
import type { ReactNode } from "react";
import { RootDocument } from "../../components/root-document";
import { rootMetadata } from "../../lib/metadata";
import "../globals.css";

export const metadata: Metadata = rootMetadata("vi");

export default function VietnameseLayout({ children }: { children: ReactNode }) {
  return <RootDocument lang="vi">{children}</RootDocument>;
}
