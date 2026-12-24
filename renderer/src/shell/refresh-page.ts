// useRouter().refresh(): the data of the open page again, in place.
import type { QueryKey } from "@tanstack/react-query";
import { mergedRefresh } from "./merged-refresh";

const merged = mergedRefresh();

export const setPageRefresher = merged.set;
export const refreshPage = merged.run;

const PAGE_DATA = new Set<unknown>(["schema", "infolist", "rows", "relation-rows", "widget"]);

/** What a page shows. Records loaded into forms are left alone: a refresh must not touch what someone is typing. */
export const isPageData = (key: QueryKey): boolean => PAGE_DATA.has(key[0]) || (key[0] === "custom-page" && key[2] === "table");
