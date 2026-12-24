// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
// TinoUIProvider: chỗ duy nhất tino-ui chạm tới router, URL và chữ của app. Component không import
// react-router: app truyền `link` (thẻ liên kết), `navigate`, `labels` và `searchParams` (đọc/ghi URL).
// Không có provider thì component vẫn chạy với mặc định: <a>, location.assign, tiếng Việt, location.search.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type ComponentType,
  type ReactNode,
} from "react";
import { installFocusModality } from "../focus-modality";
import type { Labels } from "../labels/types";
import { vi } from "../labels/vi";

/** Thuộc tính tino-ui truyền cho thẻ liên kết. Adapter của app chuyển `href` thành `to` của router. */
export type UILinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children?: ReactNode;
};
export type UILink = ComponentType<UILinkProps>;

/** Đọc/ghi query string. `setParams` thay URL hiện tại (mặc định replace, không thêm lịch sử). */
export interface SearchParamsAdapter {
  params: URLSearchParams;
  setParams: (next: URLSearchParams, options?: { replace?: boolean }) => void;
}

export interface TinoUIValue {
  Link: UILink;
  navigate: (href: string) => void;
  labels: Labels;
  searchParams: SearchParamsAdapter;
}

export interface TinoUIProviderProps {
  link?: UILink;
  navigate?: (href: string) => void;
  /** Chỉ cần các khoá muốn đè; phần còn lại lấy bản tiếng Việt. */
  labels?: Partial<Labels>;
  searchParams?: SearchParamsAdapter;
  children: ReactNode;
}

function DefaultLink({ href, children, ...rest }: UILinkProps) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}

const defaultNavigate = (href: string) => window.location.assign(href);

// Mặc định của searchParams: location.search, báo đổi qua popstate và sự kiện riêng khi chính tino-ui ghi.
const URL_EVENT = "tino-ui:urlchange";
function subscribeUrl(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(URL_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(URL_EVENT, onChange);
  };
}
const readSearch = () => window.location.search;
const readSearchOnServer = () => "";

function useLocationSearchParams(): SearchParamsAdapter {
  const search = useSyncExternalStore(subscribeUrl, readSearch, readSearchOnServer);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const setParams = useCallback((next: URLSearchParams, options?: { replace?: boolean }) => {
    const query = next.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    if (options?.replace === false) window.history.pushState(window.history.state, "", url);
    else window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(URL_EVENT));
  }, []);
  return useMemo(() => ({ params, setParams }), [params, setParams]);
}

// Hai context: link/navigate/labels ít khi đổi; adapter searchParams của app đổi theo mỗi lần URL đổi. Tách ra để
// component chỉ dùng nhãn hay liên kết không vẽ lại theo URL.
const TinoUIContext = createContext<Omit<TinoUIValue, "searchParams">>({
  Link: DefaultLink,
  navigate: defaultNavigate,
  labels: vi,
});
const SearchParamsContext = createContext<SearchParamsAdapter | undefined>(undefined);

export function TinoUIProvider({ link, navigate, labels, searchParams, children }: TinoUIProviderProps) {
  // Viền focus chỉ cho bàn phím (2.7.0), cài một lần cho cả trang.
  useEffect(installFocusModality, []);
  const value = useMemo(
    () => ({
      Link: link ?? DefaultLink,
      navigate: navigate ?? defaultNavigate,
      labels: labels ? { ...vi, ...labels } : vi,
    }),
    [link, navigate, labels],
  );
  return (
    <TinoUIContext.Provider value={value}>
      <SearchParamsContext.Provider value={searchParams}>{children}</SearchParamsContext.Provider>
    </TinoUIContext.Provider>
  );
}

/** Link, navigate, labels và searchParams đang dùng (của provider gần nhất, hoặc mặc định).
 *  Nghe đổi URL khi app không truyền searchParams: component chỉ cần nhãn hay liên kết thì dùng
 *  useLabels() / useTinoLink() để khỏi vẽ lại theo URL. */
export function useTinoUI(): TinoUIValue {
  const ctx = useContext(TinoUIContext);
  const searchParams = useSearchParamsAdapter();
  return useMemo(() => ({ ...ctx, searchParams }), [ctx, searchParams]);
}

/** Bộ nhãn đang dùng. */
export function useLabels(): Labels {
  return useContext(TinoUIContext).labels;
}

/** Thẻ liên kết và hàm chuyển trang của app. */
export function useTinoLink(): Pick<TinoUIValue, "Link" | "navigate"> {
  const { Link, navigate } = useContext(TinoUIContext);
  return useMemo(() => ({ Link, navigate }), [Link, navigate]);
}

/** Adapter query string: của app nếu có, không thì location.search + history.replaceState. */
export function useSearchParamsAdapter(): SearchParamsAdapter {
  const fromApp = useContext(SearchParamsContext);
  const fallback = useLocationSearchParams();
  return fromApp ?? fallback;
}
