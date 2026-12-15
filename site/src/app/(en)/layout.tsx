import type { Metadata } from "next";
import type { ReactNode } from "react";
import { RootDocument } from "../../components/root-document";
import { rootMetadata } from "../../lib/metadata";
import "../globals.css";

export const metadata: Metadata = rootMetadata("en");

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <RootDocument lang="en">{children}</RootDocument>;
}
