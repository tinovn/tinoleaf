// Deterministic seed generator for `ban-hang` (Cửa hàng bán lẻ).
// Guarantees exact order totals (subtotal - discount + shipping), consistent customer spend totals,
// non-negative stock quantities, valid promotion date windows, and strictly synthetic identifiers.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoPerson,
  demoPhone,
  randomWorkHoursIso,
  roundVnd,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";

export const RETAIL_STORES = [
  { value: "cua-hang-q1", label: "Cửa hàng Nguyễn Huệ", note: "Quận 1, Thành phố Hồ Chí Minh" },
  { value: "cua-hang-q7", label: "Cửa hàng Tân Phong", note: "Quận 7, Thành phố Hồ Chí Minh" },
  { value: "cua-hang-hn", label: "Cửa hàng Cầu Giấy", note: "Quận Cầu Giấy, Thành phố Hà Nội" },
] as const;

const CATEGORY_TEMPLATES: ReadonlyArray<{
  readonly code: string;
  readonly name: string;
  readonly description: string;
}> = [
  { code: "DM-01", name: "Gia dụng tiện ích", description: "Đồ dùng sinh hoạt hằng ngày gọn nhẹ cho gia đình." },
  { code: "DM-02", name: "Đồ bếp hiện đại", description: "Dụng cụ nấu nướng, bảo quản thực phẩm và pha chế." },
  { code: "DM-03", name: "Chăm sóc cá nhân", description: "Sản phẩm chăm sóc sức khoẻ và vệ sinh cá nhân dịu nhẹ." },
  { code: "DM-04", name: "Văn phòng phẩm", description: "Sổ tay, bút viết, phụ kiện sắp xếp bàn làm việc." },
  { code: "DM-05", name: "Phụ kiện thiết bị", description: "Cáp sạc, giá đỡ và phụ kiện bảo vệ thiết bị di động." },
  { code: "DM-06", name: "Quà tặng thủ công", description: "Hộp quà trang trí, nến thơm và đồ lưu niệm thủ công." },
];

const PRODUCT_TEMPLATES: ReadonlyArray<{
  readonly catIdx: number;
  readonly name: string;
  readonly unit: string;
  readonly costK: number;
  readonly priceK: number;
}> = [
  { catIdx: 0, name: "Đèn bàn học chống cận cảm ứng", unit: "Cái", costK: 210, priceK: 345 },
  { catIdx: 0, name: "Hộp đựng đồ gấp gọn nắp trong", unit: "Hộp", costK: 95, priceK: 165 },
  { catIdx: 0, name: "Quạt cầm tay pin sạc ba tốc độ", unit: "Cái", costK: 120, priceK: 215 },
  { catIdx: 0, name: "Kệ để giày bốn tầng khung thép", unit: "Bộ", costK: 185, priceK: 310 },
  { catIdx: 0, name: "Bộ lau nhà tự vắt hai ngăn", unit: "Bộ", costK: 240, priceK: 390 },
  { catIdx: 0, name: "Ô gấp tự động chống nắng hai lớp", unit: "Cái", costK: 110, priceK: 195 },
  { catIdx: 1, name: "Bình giữ nhiệt thép không gỉ 750ml", unit: "Bình", costK: 145, priceK: 260 },
  { catIdx: 1, name: "Bộ năm hộp thuỷ tinh chịu nhiệt", unit: "Bộ", costK: 230, priceK: 385 },
  { catIdx: 1, name: "Chảo chống dính đáy từ đường kính 26cm", unit: "Cái", costK: 270, priceK: 440 },
  { catIdx: 1, name: "Cân điện tử nhà bếp độ chia 1g", unit: "Cái", costK: 115, priceK: 210 },
  { catIdx: 1, name: "Bình pha trà thuỷ tinh có lõi lọc", unit: "Bình", costK: 130, priceK: 235 },
  { catIdx: 1, name: "Khay úp bát đĩa có rãnh thoát nước", unit: "Bộ", costK: 155, priceK: 275 },
  { catIdx: 2, name: "Bàn chải điện đầu mềm kèm hộp du lịch", unit: "Bộ", costK: 290, priceK: 480 },
  { catIdx: 2, name: "Khăn tắm sợi tre thấm hút cao", unit: "Cái", costK: 85, priceK: 155 },
  { catIdx: 2, name: "Gương trang điểm để bàn đèn dịu mắt", unit: "Cái", costK: 165, priceK: 285 },
  { catIdx: 2, name: "Bộ chiết mỹ phẩm du lịch bảy món", unit: "Bộ", costK: 65, priceK: 125 },
  { catIdx: 2, name: "Máy sấy tóc hai chiều nhiệt độ ổn định", unit: "Cái", costK: 310, priceK: 520 },
  { catIdx: 2, name: "Lược gỡ rối đệm khí tay cầm gỗ", unit: "Cái", costK: 55, priceK: 110 },
  { catIdx: 3, name: "Sổ tay bìa vải giấy kem định lượng cao", unit: "Cuốn", costK: 58, priceK: 115 },
  { catIdx: 3, name: "Hộp mười hai bút gel mực nhanh khô", unit: "Hộp", costK: 64, priceK: 120 },
  { catIdx: 3, name: "Khay sắp xếp tài liệu để bàn ba ngăn", unit: "Cái", costK: 105, priceK: 185 },
  { catIdx: 3, name: "Tấm lót bàn làm việc da tổng hợp khổ lớn", unit: "Tấm", costK: 92, priceK: 170 },
  { catIdx: 3, name: "Kẹp tài liệu nam châm bộ mười chiếc", unit: "Bộ", costK: 42, priceK: 85 },
  { catIdx: 3, name: "Đèn kẹp đọc sách ánh sáng ấm", unit: "Cái", costK: 88, priceK: 160 },
  { catIdx: 4, name: "Giá đỡ máy tính xách tay hợp kim nhôm", unit: "Cái", costK: 195, priceK: 340 },
  { catIdx: 4, name: "Cáp sạc bọc dù chiều dài hai mét", unit: "Sợi", costK: 48, priceK: 98 },
  { catIdx: 4, name: "Túi chống sốc máy tính bảng 11 inch", unit: "Cái", costK: 125, priceK: 225 },
  { catIdx: 4, name: "Bộ chia cổng kết nối bốn đầu mở rộng", unit: "Cái", costK: 215, priceK: 375 },
  { catIdx: 4, name: "Đế sạc không dây mỏng đặt bàn làm việc", unit: "Cái", costK: 180, priceK: 320 },
  { catIdx: 4, name: "Hộp sắp xếp dây sạc gọn gàng nắp gỗ", unit: "Hộp", costK: 110, priceK: 195 },
  { catIdx: 5, name: "Nến thơm sáp đậu nành hương cam quế", unit: "Hũ", costK: 105, priceK: 195 },
  { catIdx: 5, name: "Bộ tinh dầu khuếch tán que mây 120ml", unit: "Bộ", costK: 135, priceK: 245 },
  { catIdx: 5, name: "Khung ảnh gỗ sồi để bàn khổ đứng", unit: "Cái", costK: 75, priceK: 145 },
  { catIdx: 5, name: "Cốc gốm men mờ vẽ tay kèm nắp gỗ", unit: "Cái", costK: 82, priceK: 155 },
  { catIdx: 5, name: "Hộp quà sinh nhật giấy mỹ thuật kèm ruy băng", unit: "Hộp", costK: 45, priceK: 95 },
  { catIdx: 5, name: "Chậu cây để bàn gốm tráng men trắng", unit: "Cái", costK: 68, priceK: 135 },
];

const PROMOTION_TEMPLATES: ReadonlyArray<{
  readonly code: string;
  readonly name: string;
  readonly discountType: "percent" | "fixed";
  readonly discountValue: number;
  readonly maxDiscountK: number;
  readonly minOrderK: number;
  readonly startOffset: number;
  readonly durationDays: number;
  readonly status: string;
}> = [
  { code: "KM-CUOITUAN", name: "Ưu đãi mua sắm cuối tuần", discountType: "percent", discountValue: 10, maxDiscountK: 150, minOrderK: 400, startOffset: -45, durationDays: 75, status: "dang_chay" },
  { code: "KM-THANTHIET", name: "Tri ân khách hàng thân thiết", discountType: "percent", discountValue: 12, maxDiscountK: 200, minOrderK: 500, startOffset: -60, durationDays: 90, status: "dang_chay" },
  { code: "KM-GIADUNG50", name: "Giảm trực tiếp nhóm gia dụng", discountType: "fixed", discountValue: 50_000, maxDiscountK: 50, minOrderK: 350, startOffset: -30, durationDays: 60, status: "dang_chay" },
  { code: "KM-DONLON100", name: "Giảm giá đơn hàng từ một triệu", discountType: "fixed", discountValue: 100_000, maxDiscountK: 100, minOrderK: 1_000, startOffset: -50, durationDays: 80, status: "dang_chay" },
  { code: "KM-TRUCTUYEN", name: "Khuyến khích đặt hàng trực tuyến", discountType: "percent", discountValue: 8, maxDiscountK: 120, minOrderK: 300, startOffset: -25, durationDays: 55, status: "dang_chay" },
  { code: "KM-QUATANG", name: "Ưu đãi hộp quà tặng thủ công", discountType: "percent", discountValue: 15, maxDiscountK: 180, minOrderK: 450, startOffset: -20, durationDays: 45, status: "dang_chay" },
  { code: "KM-THANGMOI", name: "Chào đón bộ sưu tập tháng tới", discountType: "percent", discountValue: 10, maxDiscountK: 150, minOrderK: 500, startOffset: 5, durationDays: 30, status: "sap_dien_ra" },
  { code: "KM-DONXUAN", name: "Chương trình mua sắm đầu mùa", discountType: "fixed", discountValue: 80_000, maxDiscountK: 80, minOrderK: 700, startOffset: 10, durationDays: 35, status: "sap_dien_ra" },
  { code: "KM-DOBEP40", name: "Ưu đãi đồ bếp tuần lễ vàng", discountType: "fixed", discountValue: 40_000, maxDiscountK: 40, minOrderK: 300, startOffset: -70, durationDays: 30, status: "da_ket_thuc" },
  { code: "KM-MUAHE15", name: "Giảm giá giải nhiệt mùa hè", discountType: "percent", discountValue: 15, maxDiscountK: 200, minOrderK: 600, startOffset: -90, durationDays: 40, status: "da_ket_thuc" },
  { code: "KM-VANPHONG", name: "Ưu đãi phụ kiện góc làm việc", discountType: "percent", discountValue: 10, maxDiscountK: 100, minOrderK: 350, startOffset: -18, durationDays: 40, status: "tam_dung" },
  { code: "KM-COMBO3", name: "Giảm giá mua kèm từ ba sản phẩm", discountType: "fixed", discountValue: 60_000, maxDiscountK: 60, minOrderK: 550, startOffset: -15, durationDays: 45, status: "dang_chay" },
];

const CUSTOMER_TAGS = ["Mua định kỳ", "Thích đặt trực tuyến", "Ưu tiên giao sáng", "Khách mua quà", "Thân thiết lâu năm"] as const;
const CHANNELS = ["tai_quay", "truc_tuyen", "dien_thoai"] as const;
const PAYMENT_METHODS = ["tien_mat", "chuyen_khoan", "the_ngan_hang", "vi_dien_tu"] as const;

export function seedBanHang({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-ban-hang-v1");

  // 1. Categories (`danh-muc`, 6 records, reorderable)
  const categories: DemoStoredRecord[] = CATEGORY_TEMPLATES.map((tpl, idx) => ({
    _key: String(idx + 1),
    _order: idx + 1,
    code: tpl.code,
    name: tpl.name,
    product_count: 0,
    active: true,
    description: tpl.description,
  }));

  // 2. Products (`san-pham`, 36 records, stock_qty strictly >= 0)
  const products: DemoStoredRecord[] = PRODUCT_TEMPLATES.map((tpl, idx) => {
    const key = String(idx + 1);
    const cat = categories[tpl.catIdx]!;
    const stockQty = idx % 11 === 0 ? 0 : idx % 5 === 0 ? rng.int(2, 7) : rng.int(12, 95);
    const status = stockQty === 0 ? "ngung_ban" : stockQty <= 8 ? "sap_het" : "dang_ban";
    return {
      _key: key,
      code: demoCode("SP", idx + 1, 3),
      name: tpl.name,
      category_id: cat._key,
      unit: tpl.unit,
      cost_price: vnd(tpl.costK),
      sale_price: vnd(tpl.priceK),
      stock_qty: stockQty,
      status,
      featured: idx % 4 === 0,
      thumbnail: `/demo/media/service-${(idx % 2) + 1}.svg`,
      description: `${tpl.name}, đóng gói tiêu chuẩn theo ${tpl.unit.toLowerCase()}, kiểm tra chất lượng trước khi xuất quầy.`,
    };
  });

  // Update category product counts
  for (const cat of categories) {
    cat.product_count = products.filter((p) => p.category_id === cat._key).length;
  }

  // 3. Customers (`khach-hang`, 52 records)
  const customers: DemoStoredRecord[] = Array.from({ length: 52 }, (_, idx) => {
    const person = demoPerson(rng, 300 + idx);
    const store = RETAIL_STORES[idx % RETAIL_STORES.length]!.value;
    return {
      _key: String(idx + 1),
      code: demoCode("KH", 1001 + idx, 4),
      full_name: person.fullName,
      phone: demoPhone(300 + idx),
      email: person.email,
      address: person.address,
      store,
      tier: "dong",
      loyalty_points: 0,
      order_count: 0,
      total_spent: 0,
      tags: rng.pickMany(CUSTOMER_TAGS, rng.int(1, 2)),
      notes: idx % 5 === 0 ? "Khách thường mua vào cuối tuần, ưu tiên gói quà giấy tái chế." : "",
    };
  });

  // 4. Promotions (`khuyen-mai`, 12 records)
  const promotions: DemoStoredRecord[] = PROMOTION_TEMPLATES.map((tpl, idx) => {
    const startDate = addDays(anchorDate, tpl.startOffset);
    const endDate = addDays(startDate, tpl.durationDays);
    const catKeys = categories
      .filter((_, cIdx) => (cIdx + idx) % 2 === 0)
      .map((c) => c._key);
    return {
      _key: String(idx + 1),
      code: tpl.code,
      name: tpl.name,
      discount_type: tpl.discountType,
      discount_value: tpl.discountValue,
      max_discount: vnd(tpl.maxDiscountK),
      min_order_amount: vnd(tpl.minOrderK),
      start_date: startDate,
      end_date: endDate,
      usage_limit: 200,
      used_count: 0,
      status: tpl.status,
      category_ids: catKeys.length > 0 ? catKeys : ["1"],
      description: `Áp dụng cho đơn từ ${tpl.minOrderK.toLocaleString("vi-VN")}.000 đồng trong thời gian diễn ra chương trình.`,
    };
  });

  const activePromos = promotions.filter((p) => p.status === "dang_chay");
  const sellableProducts = products.filter((p) => Number(p.stock_qty) > 0);

  // 5. Orders (`don-hang`, 96 active + 3 soft-deleted = 99 records; 16 on today for "Bán hàng hôm nay")
  const orders: DemoStoredRecord[] = [];
  for (let i = 0; i < 99; i++) {
    const key = String(i + 1);
    const isTrashed = i >= 96;
    const dayOffset = i < 16 ? 0 : -rng.int(1, 58);
    const customer = customers[(i * 7) % customers.length]!;
    const store = String(customer.store ?? RETAIL_STORES[i % RETAIL_STORES.length]!.value);
    const channel = CHANNELS[i % CHANNELS.length]!;
    const paymentMethod = channel === "tai_quay" ? PAYMENT_METHODS[i % 3]! : PAYMENT_METHODS[(i % 3) + 1]!;

    const itemCount = rng.int(1, 4);
    const pickedProducts = rng.pickMany(sellableProducts, itemCount);
    const items: RepeaterItem[] = pickedProducts.map((prod, pIdx) => {
      const qty = rng.int(1, 3);
      return {
        item_id: `ord-${i + 1}-${pIdx + 1}`,
        product_id: prod._key,
        product_name: String(prod.name),
        category_id: String(prod.category_id),
        quantity: qty,
        unit_price: Number(prod.sale_price),
      };
    });

    const subtotal = items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.unit_price), 0);

    // Apply promotion only when eligible (subtotal >= min_order_amount)
    let promotionId: string | null = null;
    let discountAmount = 0;
    if (i % 3 === 0) {
      const eligible = activePromos.filter((p) => subtotal >= Number(p.min_order_amount));
      if (eligible.length > 0) {
        const promo = eligible[i % eligible.length]!;
        promotionId = promo._key;
        if (promo.discount_type === "percent") {
          const raw = Math.round((subtotal * Number(promo.discount_value)) / 100);
          discountAmount = roundVnd(Math.min(raw, Number(promo.max_discount), subtotal));
        } else {
          discountAmount = Math.min(Number(promo.discount_value), subtotal);
        }
      }
    }

    const shippingFee = channel === "tai_quay" ? 0 : subtotal >= 1_000_000 ? 0 : i % 2 === 0 ? 25_000 : 35_000;
    const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);

    let status: string;
    if (dayOffset === 0) {
      const todayStatuses = ["cho_xac_nhan", "dang_dong_goi", "dang_giao", "hoan_tat"] as const;
      status = channel === "tai_quay" && i % 2 === 0 ? "hoan_tat" : todayStatuses[i % todayStatuses.length]!;
    } else if (i % 15 === 0) {
      status = "da_huy";
    } else if (i % 23 === 0) {
      status = "hoan_tien";
    } else if (dayOffset >= -2 && i % 4 === 0) {
      status = "dang_giao";
    } else {
      status = "hoan_tat";
    }

    const paymentStatus =
      status === "hoan_tien"
        ? "da_hoan_tien"
        : status === "da_huy"
          ? "chua_thu"
          : status === "hoan_tat" || channel === "tai_quay"
            ? "da_thu"
            : i % 2 === 0
              ? "da_thu"
              : "chua_thu";

    const orderedAt =
      dayOffset === 0
        ? workHoursIso(anchorDate, 0, 8 + (i % 10), (i * 15) % 60)
        : randomWorkHoursIso(rng, anchorDate, dayOffset);

    orders.push({
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: demoCode("DH", 4001 + i, 4),
      customer_id: customer._key,
      store,
      channel,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      ordered_at: orderedAt,
      shipping_address: channel === "tai_quay" ? "" : String(customer.address),
      promotion_id: promotionId,
      items,
      item_count: items.length,
      subtotal,
      discount_amount: discountAmount,
      shipping_fee: shippingFee,
      total_amount: totalAmount,
      status,
      cancel_reason:
        status === "da_huy"
          ? "Khách đổi ý và đặt lại đơn khác có thêm sản phẩm."
          : status === "hoan_tien"
            ? "Sản phẩm bị trầy nhẹ khi vận chuyển, đã hoàn tiền đầy đủ."
            : "",
      note: channel === "truc_tuyen" ? "Gọi xác nhận trước khi giao hàng trong giờ hành chính." : "",
    });
  }

  // Reconcile customer metrics and promotion usage counts from active orders
  const spendByCustomer = new Map<string, { count: number; spent: number }>();
  const usedByPromo = new Map<string, number>();

  for (const ord of orders) {
    if (ord._trashed) continue;
    if (ord.promotion_id && ord.status !== "da_huy") {
      const pid = String(ord.promotion_id);
      usedByPromo.set(pid, (usedByPromo.get(pid) ?? 0) + 1);
    }
    if (ord.status === "hoan_tat" || ord.status === "dang_giao") {
      const cid = String(ord.customer_id);
      const cur = spendByCustomer.get(cid) ?? { count: 0, spent: 0 };
      cur.count += 1;
      cur.spent += Number(ord.total_amount ?? 0);
      spendByCustomer.set(cid, cur);
    }
  }

  for (const cust of customers) {
    const stat = spendByCustomer.get(cust._key) ?? { count: 0, spent: 0 };
    cust.order_count = stat.count;
    cust.total_spent = stat.spent;
    cust.loyalty_points = Math.floor(stat.spent / 10_000);
    cust.tier =
      stat.spent >= 4_500_000
        ? "kim_cuong"
        : stat.spent >= 2_500_000
          ? "vang"
          : stat.spent >= 1_000_000
            ? "bac"
            : "dong";
  }

  for (const promo of promotions) {
    const used = usedByPromo.get(promo._key) ?? 0;
    promo.used_count = used;
    promo.usage_limit = Math.max(150, used + 50);
  }

  const pendingTodayCount = orders.filter(
    (o) => !o._trashed && (o.status === "cho_xac_nhan" || o.status === "dang_dong_goi"),
  ).length;
  const lowStockCount = products.filter((p) => Number(p.stock_qty) <= 8).length;

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-bh-1",
      status: "warning",
      title: `Có ${pendingTodayCount} đơn hàng cần xác nhận và đóng gói`,
      body: "Kiểm tra đơn đặt trực tuyến để kịp bàn giao đơn vị giao nhận trong ca chiều.",
      href: "/demo/ban-hang/don-hang?tab=cho-xac-nhan",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 15),
    },
    {
      id: "notif-bh-2",
      status: "info",
      title: `${lowStockCount} sản phẩm đang chạm ngưỡng tồn kho thấp`,
      body: "Xem danh sách sản phẩm bán chạy để lên kế hoạch bổ sung hàng trưng bày.",
      href: "/demo/ban-hang/san-pham",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 10, 30),
    },
    {
      id: "notif-bh-3",
      status: "success",
      title: "Đã khớp sổ thu ngân cuối ngày hôm qua",
      body: "Tổng tiền mặt tại quầy và giao dịch chuyển khoản không phát sinh chênh lệch.",
      href: "/demo/ban-hang/ban-hang-hom-nay",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 18, 0),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "don-hang": [
      {
        id: "sv-bh-1",
        name: "Đơn trực tuyến chờ xác nhận",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "cho-xac-nhan",
          filters: { channel: "truc_tuyen" },
        },
      },
      {
        id: "sv-bh-2",
        name: "Đơn có áp dụng khuyến mãi",
        is_shared: false,
        can_manage: true,
        state: {
          tab: "tat-ca",
        },
      },
    ],
  };

  return {
    records: {
      "don-hang": orders,
      "san-pham": products,
      "khach-hang": customers,
      "danh-muc": categories,
      "khuyen-mai": promotions,
    },
    notifications,
    savedViews,
    customForms: {
      "ban-hang-hom-nay/chot-quy-cuoi-ca": {
        cashier_name: "Lê Phương Thảo",
        opening_cash: 2_000_000,
        counted_cash: 5_450_000,
        transfer_reconciled: true,
        shift_note: "Các đơn trực tuyến buổi sáng đã bàn giao đóng gói đủ; tiền lẻ tại quầy còn đủ cho ca tối.",
      },
    },
  };
}
