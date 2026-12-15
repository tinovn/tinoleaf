import type { Metadata } from "next";
import { RootDocument } from "../components/root-document";
import { notFoundMetadata, rootMetadata } from "../lib/metadata";
import { SiteNotFound } from "../views/not-found";
import "./globals.css";

export const metadata: Metadata = {
  ...rootMetadata("en"),
  ...notFoundMetadata("en"),
};

export default function GlobalNotFound() {
  return (
    <RootDocument lang="en">
      <SiteNotFound />
    </RootDocument>
  );
}
