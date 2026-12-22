// Deterministic seed generator for `kho-hang` (Kho hàng).
// Spreads 68 inbound receipts and 72 outbound slips evenly across 95 days for realistic deltas (~+10%..+20%),
// chronological same-day statuses, non-negative stock quantities, exact totals/variances, and synthetic identifiers.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoEmail,
  demoOrganization,
  demoPerson,
  demoPhone,
  randomWorkHoursIso,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";

export const WAREHOUSE_SITES = [
  { value: "kho-bac", label: "Kho trung tâm Hà Nội", note: "Long Biên, Thành phố Hà Nội" },
  { value: "kho-nam", label: "Kho trung tâm Thành phố Hồ Chí Minh", note: "Thành phố Thủ Đức, Thành phố Hồ Chí Minh" },
  { value: "kho-trung", label: "Kho khu vực Đà Nẵng", note: "Liên Chiểu, Thành phố Đà Nẵng" },
] as const;

export const WAREHOUSE_CATEGORIES = [
  { value: "vat_tu_dien", label: "Vật tư điện công nghiệp" },
  { value: "linh_kien_co_khi", label: "Linh kiện cơ khí" },
  { value: "bao_bi_dong_goi", label: "Bao bì và đóng gói" },
  { value: "phu_kien_lap_rap", label: "Phụ kiện lắp ráp" },
  { value: "thiet_bi_an_toan", label: "Thiết bị an toàn lao động" },
] as const;

const ITEM_BASES: ReadonlyArray<{
  readonly category: string;
  readonly baseName: string;
  readonly unit: string;
  readonly costK: number;
}> = [
  { category: "vat_tu_dien", baseName: "Cầu dao tự động hai cực dòng 32 ampe", unit: "Cái", costK: 145 },
  { category: "vat_tu_dien", baseName: "Cuộn dây điện lõi đồng hai lớp cách điện", unit: "Cuộn", costK: 680 },
  { category: "vat_tu_dien", baseName: "Bộ khởi động từ điều khiển động cơ", unit: "Bộ", costK: 390 },
  { category: "vat_tu_dien", baseName: "Đèn nhà xưởng công suất 100 oát chống bụi", unit: "Cái", costK: 520 },
  { category: "vat_tu_dien", baseName: "Tủ điện kim loại sơn tĩnh điện gắn tường", unit: "Cái", costK: 860 },
  { category: "vat_tu_dien", baseName: "Ổ cắm công nghiệp ba chấu chống ẩm", unit: "Cái", costK: 115 },
  { category: "linh_kien_co_khi", baseName: "Vòng bi cầu thép chịu tải tiêu chuẩn", unit: "Hộp", costK: 240 },
  { category: "linh_kien_co_khi", baseName: "Bu lông lục giác thép không gỉ hộp trăm chiếc", unit: "Hộp", costK: 185 },
  { category: "linh_kien_co_khi", baseName: "Thanh ray dẫn hướng tuyến tính chiều dài một mét", unit: "Thanh", costK: 470 },
  { category: "linh_kien_co_khi", baseName: "Khớp nối trục mềm hợp kim nhôm", unit: "Cái", costK: 215 },
  { category: "linh_kien_co_khi", baseName: "Dây curoa truyền động răng cưa chịu nhiệt", unit: "Sợi", costK: 160 },
  { category: "linh_kien_co_khi", baseName: "Van bi đồng ren trong đường kính 27 milimét", unit: "Cái", costK: 135 },
  { category: "bao_bi_dong_goi", baseName: "Thùng giấy năm lớp chịu lực khổ tiêu chuẩn", unit: "Bó", costK: 290 },
  { category: "bao_bi_dong_goi", baseName: "Cuộn màng quấn kiện hàng khổ năm mươi phân", unit: "Cuộn", costK: 175 },
  { category: "bao_bi_dong_goi", baseName: "Băng keo dán thùng độ dính cao thùng hai mươi cuộn", unit: "Thùng", costK: 310 },
  { category: "bao_bi_dong_goi", baseName: "Cuộn xốp hơi chống sốc bảo vệ linh kiện", unit: "Cuộn", costK: 260 },
  { category: "bao_bi_dong_goi", baseName: "Dây đai nhựa buộc kiện hàng cuộn lớn", unit: "Cuộn", costK: 225 },
  { category: "phu_kien_lap_rap", baseName: "Ke góc liên kết khung nhôm định hình hộp năm mươi chiếc", unit: "Hộp", costK: 195 },
  { category: "phu_kien_lap_rap", baseName: "Bản lề giảm chấn chịu lực cho cửa tủ kỹ thuật", unit: "Cặp", costK: 110 },
  { category: "phu_kien_lap_rap", baseName: "Bộ chân tăng chỉnh chịu tải cho kệ công nghiệp", unit: "Bộ", costK: 155 },
  { category: "phu_kien_lap_rap", baseName: "Nẹp nhựa luồn dây điện có nắp cài", unit: "Bó", costK: 140 },
  { category: "thiet_bi_an_toan", baseName: "Mũ bảo hộ kỹ sư có núm vặn điều chỉnh", unit: "Cái", costK: 165 },
  { category: "thiet_bi_an_toan", baseName: "Găng tay chống cắt sợi tổng hợp bó mười đôi", unit: "Bó", costK: 210 },
  { category: "thiet_bi_an_toan", baseName: "Giày bảo hộ mũi thép đế chống trượt", unit: "Đôi", costK: 480 },
  { category: "thiet_bi_an_toan", baseName: "Áo phản quang lưới thoáng khí cho nhân viên kho", unit: "Cái", costK: 95 },
  { category: "thiet_bi_an_toan", baseName: "Kính bảo hộ trong suốt chống bụi và tia bắn", unit: "Cái", costK: 85 },
  { category: "thiet_bi_an_toan", baseName: "Bình chữa cháy bột khô bốn kilôgam kèm giá treo", unit: "Bình", costK: 340 },
  { category: "phu_kien_lap_rap", baseName: "Khay nhựa xếp chồng đựng linh kiện cỡ trung", unit: "Lốc", costK: 250 },
];

const SPEC_VARIANTS = ["Tiêu chuẩn", "Cỡ trung", "Chịu tải cao"] as const;
const RACK_ZONES = ["Khu A", "Khu B", "Khu C", "Khu D"] as const;
const EXPORT_REASONS = ["xuat_ban", "chuyen_kho", "san_xuat", "tra_ncc"] as const;

export function deriveStockStatus(stockQty: number, minStock: number, maxStock: number): string {
  if (stockQty <= 0) return "het_hang";
  if (stockQty <= minStock) return "sap_het";
  if (stockQty > maxStock) return "vuot_muc";
  return "du_hang";
}

function buildEvenOffsets(todayCount: number, cur29Count: number, prev30Count: number, old35Count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < todayCount; i++) out.push(0);
  for (let i = 0; i < cur29Count; i++) {
    out.push(-Math.min(29, Math.max(1, Math.round(((i + 0.5) * 29) / cur29Count))));
  }
  for (let i = 0; i < prev30Count; i++) {
    out.push(-(30 + Math.min(29, Math.floor((i * 30) / prev30Count))));
  }
  for (let i = 0; i < old35Count; i++) {
    out.push(-(60 + Math.min(34, Math.floor((i * 35) / old35Count))));
  }
  return out;
}

export function seedKhoHang({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-kho-hang-v2");

  // 1. Suppliers (`nha-cung-cap`, 16 records)
  const ratingTiers = ["uu_tien", "tieu_chuan", "can_theo_doi"] as const;
  const suppliers: DemoStoredRecord[] = Array.from({ length: 16 }, (_, idx) => {
    const contact = demoPerson(rng, 500 + idx);
    const orgName = demoOrganization(idx);
    const code = demoCode("NCC", idx + 1, 3);
    return {
      _key: String(idx + 1),
      code,
      name: orgName,
      display_title: `${code} · ${orgName}`,
      contact_name: contact.fullName,
      phone: demoPhone(500 + idx),
      email: demoEmail(`cung.ung.${idx + 1}`),
      address: contact.address,
      lead_time_days: 2 + (idx % 6),
      rating_tier: ratingTiers[idx % ratingTiers.length]!,
      active: idx !== 14,
      notes: idx % 3 === 0 ? "Giao hàng định kỳ sáng thứ Ba và thứ Sáu hằng tuần." : "",
    };
  });

  // 2. Warehouse items (`hang-hoa`, 84 active + 2 trashed = 86 records; stock_qty strictly >= 0)
  const items: DemoStoredRecord[] = [];
  for (let i = 0; i < 86; i++) {
    const isTrashed = i >= 84;
    const base = ITEM_BASES[i % ITEM_BASES.length]!;
    const variant = SPEC_VARIANTS[Math.floor(i / ITEM_BASES.length) % SPEC_VARIANTS.length]!;
    const supplier = suppliers[i % suppliers.length]!;
    const warehouse = WAREHOUSE_SITES[i % WAREHOUSE_SITES.length]!.value;
    const minStock = 10 + (i % 4) * 5;
    const maxStock = minStock * 4 + 20;

    let stockQty: number;
    if (i % 14 === 3) {
      stockQty = 0; // Out of stock interleaved
    } else if (i % 5 === 1) {
      stockQty = rng.int(2, minStock); // Low stock interleaved
    } else if (i % 11 === 2) {
      stockQty = maxStock + rng.int(10, 35); // Overstock interleaved
    } else {
      stockQty = rng.int(minStock + 8, maxStock - 4); // Healthy stock
    }

    const reservedQty = stockQty === 0 ? 0 : Math.min(stockQty, rng.int(0, Math.min(8, stockQty)));
    const availableQty = stockQty - reservedQty;
    const unitCost = vnd(base.costK + (i % 3) * 15);
    const inventoryValue = stockQty * unitCost;
    const rack = `${RACK_ZONES[i % RACK_ZONES.length]!.replace("Khu ", "Kệ ")}${1 + (i % 4)}-${String(1 + (i % 12)).padStart(2, "0")}`;
    const code = demoCode("HH", 1001 + i, 4);
    const fullName = `${base.baseName} (${variant})`;

    items.push({
      _key: String(i + 1),
      ...(isTrashed ? { _trashed: true } : {}),
      code,
      name: fullName,
      display_title: `${code} · ${fullName}`,
      category: base.category,
      unit: base.unit,
      bin_location: rack,
      supplier_id: supplier._key,
      warehouse,
      stock_qty: stockQty,
      reserved_qty: reservedQty,
      available_qty: availableQty,
      min_stock: minStock,
      max_stock: maxStock,
      unit_cost: unitCost,
      inventory_value: inventoryValue,
      stock_status: deriveStockStatus(stockQty, minStock, maxStock),
      inbound_ids: [],
      active: !isTrashed && i !== 79,
      description: `Vật tư lưu trữ tại ${rack}, kiểm tra đóng gói nguyên vẹn trước khi xuất kho.`,
    });
  }

  const activeItems = items.filter((it) => !it._trashed);

  // 3. Inbound receipts (`phieu-nhap`, 68 records over 95 days: 2 today + 22 in -1..-29 vs 21 in -30..-59 vs 23 in -60..-94)
  const inboundOffsets = buildEvenOffsets(2, 22, 21, 23);
  const inboundSlots = [
    { hour: 8, minute: 30, status: "da_nhap_kho" },
    { hour: 14, minute: 45, status: "cho_kiem_dem" },
  ] as const;

  const inboundIdsByItem = new Map<string, Set<string>>();
  const inboundReceipts: DemoStoredRecord[] = inboundOffsets.map((dayOffset, idx) => {
    const supplier = suppliers[idx % suppliers.length]!;
    const warehouse = WAREHOUSE_SITES[idx % WAREHOUSE_SITES.length]!.value;
    const receiver = demoPerson(rng, 600 + idx);
    const lineCount = 2 + (idx % 3);
    const picked = idx < 3
      ? [activeItems[0]!, activeItems[(idx + 1) % activeItems.length]!, activeItems[(idx + 7) % activeItems.length]!]
      : rng.pickMany(activeItems, lineCount);

    const lines: RepeaterItem[] = picked.map((it, lIdx) => ({
      item_id: `pn-${idx + 1}-${lIdx + 1}`,
      product_id: it._key,
      product_name: String(it.name),
      quantity: 8 + ((idx * 3 + lIdx * 2) % 14),
      unit_cost: Number(it.unit_cost),
    }));
    const recKey = String(idx + 1);
    for (const it of picked) {
      const set = inboundIdsByItem.get(it._key) ?? new Set<string>();
      set.add(recKey);
      inboundIdsByItem.set(it._key, set);
    }

    const totalQty = lines.reduce((sum, l) => sum + Number(l.quantity), 0);
    const totalAmount = lines.reduce((sum, l) => sum + Number(l.quantity) * Number(l.unit_cost), 0);
    const slot = idx < inboundSlots.length ? inboundSlots[idx] : undefined;
    const status = slot
      ? slot.status
      : idx === 2
        ? "cho_kiem_dem"
        : idx === 3
          ? "nhap_nhap"
          : idx % 23 === 0
            ? "da_huy"
            : "da_nhap_kho";
    const code = demoCode("PN", 2001 + idx, 4);

    return {
      _key: recKey,
      code,
      display_title: `${code} · ${String(supplier.name)}`,
      supplier_id: supplier._key,
      warehouse,
      received_at: slot
        ? workHoursIso(anchorDate, 0, slot.hour, slot.minute)
        : randomWorkHoursIso(rng, anchorDate, dayOffset),
      received_by: receiver.fullName,
      items: lines,
      total_qty: totalQty,
      total_amount: totalAmount,
      status,
      notes: status === "cho_kiem_dem" ? "Xe hàng đã cập bến cửa số 2, chờ thủ kho kiểm đếm số lượng thực nhận." : "Hàng đủ chứng từ và quy cách đóng gói.",
    };
  });

  // Backfill `inbound_ids` on items for the View page relation manager
  for (const it of items) {
    const linked = Array.from(inboundIdsByItem.get(it._key) ?? []);
    it.inbound_ids = linked.slice(0, 6);
  }

  // 4. Outbound slips (`phieu-xuat`, 72 records over 95 days: 3 today + 23 in -1..-29 vs 23 in -30..-59 vs 23 in -60..-94)
  const outboundOffsets = buildEvenOffsets(3, 23, 23, 23);
  const outboundSlots = [
    { hour: 8, minute: 45, status: "da_xuat_kho" },
    { hour: 11, minute: 15, status: "dang_soan_hang" },
    { hour: 15, minute: 10, status: "cho_soan_hang" },
  ] as const;

  const outboundSlips: DemoStoredRecord[] = outboundOffsets.map((dayOffset, idx) => {
    const warehouse = WAREHOUSE_SITES[idx % WAREHOUSE_SITES.length]!.value;
    const reason = EXPORT_REASONS[idx % EXPORT_REASONS.length]!;
    const recipient = reason === "chuyen_kho" ? WAREHOUSE_SITES[(idx + 1) % WAREHOUSE_SITES.length]!.label : demoOrganization(idx + 3);
    const lineCount = 2 + (idx % 3);
    const stockedPool = activeItems.filter((it) => Number(it.stock_qty) >= 5);
    const picked = rng.pickMany(stockedPool, lineCount);
    const lines: RepeaterItem[] = picked.map((it, lIdx) => ({
      item_id: `px-${idx + 1}-${lIdx + 1}`,
      product_id: it._key,
      product_name: String(it.name),
      quantity: Math.min(Number(it.stock_qty), 7 + ((idx * 3 + lIdx * 2) % 13)),
      unit_cost: Number(it.unit_cost),
    }));
    const totalQty = lines.reduce((sum, l) => sum + Number(l.quantity), 0);
    const totalAmount = lines.reduce((sum, l) => sum + Number(l.quantity) * Number(l.unit_cost), 0);
    const slot = idx < outboundSlots.length ? outboundSlots[idx] : undefined;
    const status = slot
      ? slot.status
      : idx === 3
        ? "cho_soan_hang"
        : idx === 4
          ? "dang_soan_hang"
          : idx % 25 === 0
            ? "da_huy"
            : "da_xuat_kho";
    const code = demoCode("PX", 3001 + idx, 4);

    return {
      _key: String(idx + 1),
      code,
      display_title: `${code} · ${recipient}`,
      warehouse,
      export_reason: reason,
      recipient_name: recipient,
      dispatched_at: slot
        ? workHoursIso(anchorDate, 0, slot.hour, slot.minute)
        : randomWorkHoursIso(rng, anchorDate, dayOffset),
      items: lines,
      total_qty: totalQty,
      total_amount: totalAmount,
      status,
      notes: status === "cho_soan_hang" ? "Ưu tiên soạn hàng trước 15 giờ để kịp chuyến xe chiều." : "Đã đối chiếu mã hàng và ký nhận bàn giao.",
    };
  });

  // 5. Stocktake sessions (`kiem-ke`, 18 records, exact variance_qty and variance_value)
  const stocktakes: DemoStoredRecord[] = Array.from({ length: 18 }, (_, idx) => {
    const dayOffset = idx < 2 ? 0 : -Math.round(((idx - 1) * 80) / 17);
    const warehouse = WAREHOUSE_SITES[idx % WAREHOUSE_SITES.length]!.value;
    const counter = demoPerson(rng, 700 + idx);
    const picked = rng.pickMany(activeItems, 3 + (idx % 3));
    const lines: RepeaterItem[] = picked.map((it, lIdx) => {
      const sysQty = Math.max(5, Number(it.stock_qty));
      const diff = (idx + lIdx) % 4 === 0 ? -1 : (idx + lIdx) % 5 === 0 ? 1 : 0;
      const actualQty = Math.max(0, sysQty + diff);
      return {
        item_id: `kk-${idx + 1}-${lIdx + 1}`,
        product_name: String(it.name),
        system_qty: sysQty,
        actual_qty: actualQty,
        unit_cost: Number(it.unit_cost),
      };
    });
    const varianceQty = lines.reduce(
      (sum, l) => sum + (Number(l.actual_qty) - Number(l.system_qty)),
      0,
    );
    const varianceValue = lines.reduce(
      (sum, l) => sum + (Number(l.actual_qty) - Number(l.system_qty)) * Number(l.unit_cost),
      0,
    );
    const status =
      idx === 0 ? "dang_kiem_ke" : idx <= 2 ? "cho_duyet_chenh_lech" : "da_can_bang";
    const zone = RACK_ZONES[idx % RACK_ZONES.length]!;
    const code = demoCode("KK", 4001 + idx, 4);

    return {
      _key: String(idx + 1),
      code,
      display_title: `${code} · ${zone}`,
      warehouse,
      zone,
      counted_at:
        dayOffset === 0
          ? workHoursIso(anchorDate, 0, 10 + idx, 0)
          : randomWorkHoursIso(rng, anchorDate, dayOffset),
      counter_name: counter.fullName,
      items: lines,
      item_count: lines.length,
      variance_qty: varianceQty,
      variance_value: varianceValue,
      status,
      notes:
        varianceQty === 0
          ? "Tồn thực tế khớp hoàn toàn với sổ sách hệ thống."
          : "Đã rà soát lại biên bản xuất nhập trong tuần để giải trình chênh lệch.",
    };
  });

  const lowCount = activeItems.filter((it) => Number(it.stock_qty) <= Number(it.min_stock)).length;

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-kh-1",
      status: "danger",
      title: `${lowCount} mặt hàng đang ở mức hết tồn hoặc dưới định mức`,
      body: "Mở trang Hàng sắp hết để lập nhanh phiếu nhập bổ sung từ nhà cung cấp ưu tiên.",
      href: "/demo/kho-hang/hang-sap-het",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 20),
    },
    {
      id: "notif-kh-2",
      status: "warning",
      title: "2 phiếu nhập mới đang chờ thủ kho kiểm đếm",
      body: "Kiểm tra số lượng thực nhận và xác nhận nhập kho để cập nhật tồn khả dụng.",
      href: "/demo/kho-hang/phieu-nhap?tab=cho-kiem-dem",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 45),
    },
    {
      id: "notif-kh-3",
      status: "info",
      title: "2 đợt kiểm kê định kỳ đang chờ duyệt chênh lệch",
      body: "Rà soát biên bản chênh lệch trước khi cân bằng tồn kho cuối tuần.",
      href: "/demo/kho-hang/kiem-ke",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 16, 30),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "hang-hoa": [
      {
        id: "sv-kh-1",
        name: "Vật tư điện sắp hết",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "sap-het",
          filters: { category: "vat_tu_dien" },
        },
      },
    ],
  };

  return {
    records: {
      "hang-hoa": items,
      "phieu-nhap": inboundReceipts,
      "phieu-xuat": outboundSlips,
      "kiem-ke": stocktakes,
      "nha-cung-cap": suppliers,
    },
    notifications,
    savedViews,
    customForms: {
      "hang-sap-het/cau-hinh-canh-bao": {
        purchasing_owner: "Phạm Đức Thịnh",
        safety_lead_days: 5,
        auto_alert_enabled: true,
        reorder_note: "Ưu tiên đặt bổ sung vật tư điện và bao bì đóng gói trước thứ Năm hằng tuần.",
      },
    },
  };
}
