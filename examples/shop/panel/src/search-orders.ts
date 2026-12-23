// Search box of the top bar: orders whose code or customer matches, read from the panel's own list endpoint, which
// checks the signed-in user like the Orders page does. An app with a search service of its own calls that here.
import type { GlobalSearchHit, Rows } from '@tinoleaf/renderer';

export async function searchOrders(query: string, signal: AbortSignal): Promise<GlobalSearchHit[]> {
    const response = await fetch(`/admin/_rows/orders?q=${encodeURIComponent(query)}`, {
        headers: { Accept: 'application/json' },
        signal,
    });
    if (!response.ok) throw new Error(`orders: ${response.status}`);
    const rows = (await response.json()) as Rows;
    return rows.data.slice(0, 8).map((row) => ({
        resource: 'orders',
        resource_label: 'Đơn hàng',
        key: row._key,
        title: String(row.code),
        subtitle: String(row['customer.name'] ?? ''),
        href: `/admin/orders/${row._key}`,
    }));
}
