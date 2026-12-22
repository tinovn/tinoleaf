// Deterministic seed generator for `nha-hang` (Nhà hàng).
// Guarantees: bill totals equal exact sum(items) + service_fee - discount, non-negative ingredient stock,
// evenly distributed 95-day billing history (realistic period deltas, no end-day spike), chronological today reservations,
// uneven menu category distribution, and every foreign key exists.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoOrganization,
  demoPerson,
  demoPhone,
  roundVnd,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";
import { RESTAURANT_ZONES } from "./shared";

const INGREDIENT_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly group: string;
  readonly unit: string;
  readonly stock: number;
  readonly min: number;
  readonly costK: number;
}> = [
  { name: "Thịt thăn bò nội tươi", group: "thit_hai_san", unit: "Kilôgam", stock: 18, min: 8, costK: 340 },
  { name: "Tôm sú tươi cỡ lớn", group: "thit_hai_san", unit: "Kilôgam", stock: 6, min: 8, costK: 390 },
  { name: "Cá chẽm phi lê tươi", group: "thit_hai_san", unit: "Kilôgam", stock: 14, min: 6, costK: 260 },
  { name: "Sườn non heo tuyển chọn", group: "thit_hai_san", unit: "Kilôgam", stock: 22, min: 10, costK: 185 },
  { name: "Mực ống tươi làm sạch", group: "thit_hai_san", unit: "Kilôgam", stock: 4, min: 6, costK: 310 },
  { name: "Gà ta thả vườn làm sạch", group: "thit_hai_san", unit: "Kilôgam", stock: 16, min: 8, costK: 155 },
  { name: "Cải thìa hữu cơ Đà Lạt", group: "rau_cu", unit: "Kilôgam", stock: 15, min: 6, costK: 38 },
  { name: "Nấm đùi gà tươi", group: "rau_cu", unit: "Kilôgam", stock: 9, min: 5, costK: 95 },
  { name: "Xà lách thủy canh trộn gỏi", group: "rau_cu", unit: "Kilôgam", stock: 3, min: 5, costK: 52 },
  { name: "Ngó sen tươi sơ chế", group: "rau_cu", unit: "Kilôgam", stock: 8, min: 4, costK: 88 },
  { name: "Cà chua bi hữu cơ", group: "rau_cu", unit: "Kilôgam", stock: 7, min: 4, costK: 48 },
  { name: "Hành tây và tỏi khô", group: "rau_cu", unit: "Kilôgam", stock: 24, min: 8, costK: 42 },
  { name: "Nước mắm nhĩ truyền thống", group: "gia_vi", unit: "Lít", stock: 20, min: 6, costK: 115 },
  { name: "Dầu ô liu nguyên chất", group: "gia_vi", unit: "Lít", stock: 11, min: 5, costK: 240 },
  { name: "Tương ớt lên men thủ công", group: "gia_vi", unit: "Lít", stock: 12, min: 5, costK: 75 },
  { name: "Sốt tiêu đen ủ thảo mộc", group: "gia_vi", unit: "Lít", stock: 3, min: 4, costK: 130 },
  { name: "Me chín cô đặc nấu lẩu", group: "gia_vi", unit: "Kilôgam", stock: 9, min: 4, costK: 92 },
  { name: "Tiêu sọ xanh nguyên hạt", group: "gia_vi", unit: "Kilôgam", stock: 4, min: 2, costK: 290 },
  { name: "Gạo thơm hạt dài đặc sản", group: "do_kho", unit: "Kilôgam", stock: 65, min: 25, costK: 32 },
  { name: "Bún tươi sợi nhỏ đóng gói", group: "do_kho", unit: "Kilôgam", stock: 18, min: 8, costK: 26 },
  { name: "Bánh phồng tôm thủ công", group: "do_kho", unit: "Hộp", stock: 25, min: 10, costK: 45 },
  { name: "Hạt sen khô ninh chè", group: "do_kho", unit: "Kilôgam", stock: 6, min: 3, costK: 210 },
  { name: "Trà ô long lá nguyên", group: "pha_che", unit: "Kilôgam", stock: 5, min: 3, costK: 420 },
  { name: "Cà phê rang mộc nguyên hạt", group: "pha_che", unit: "Kilôgam", stock: 8, min: 4, costK: 310 },
  { name: "Chanh dây tươi ép cốt", group: "pha_che", unit: "Kilôgam", stock: 10, min: 6, costK: 55 },
  { name: "Đào ngâm miếng đóng hộp", group: "pha_che", unit: "Hộp", stock: 14, min: 8, costK: 68 },
  { name: "Sữa tươi thanh trùng không đường", group: "pha_che", unit: "Lít", stock: 0, min: 8, costK: 44 },
  { name: "Mật ong hoa rừng tự nhiên", group: "pha_che", unit: "Lít", stock: 6, min: 3, costK: 280 },
];

// Clearly varied menu distribution: 12 Món chính (40%), 7 Lẩu & nướng (23%), 5 Khai vị (17%), 4 Thức uống (13%), 2 Tráng miệng (7%)
const DISH_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly category: string;
  readonly prep: number;
  readonly priceK: number;
  readonly costK: number;
  readonly sig?: boolean;
  readonly ingIdx: readonly number[];
}> = [
  { name: "Gỏi ngó sen tôm thịt truyền thống", category: "khai_vi", prep: 12, priceK: 145, costK: 52, sig: true, ingIdx: [1, 9, 12] },
  { name: "Chả giò hải sản chiên giòn", category: "khai_vi", prep: 15, priceK: 135, costK: 48, ingIdx: [1, 4, 20] },
  { name: "Xà lách trộn sốt dầu giấm ô liu", category: "khai_vi", prep: 10, priceK: 95, costK: 30, ingIdx: [8, 10, 13] },
  { name: "Súp nấm đùi gà thanh ngọt", category: "khai_vi", prep: 14, priceK: 85, costK: 28, ingIdx: [5, 7, 11] },
  { name: "Mực ống nướng muối ớt xanh", category: "khai_vi", prep: 18, priceK: 195, costK: 85, sig: true, ingIdx: [4, 14, 17] },
  { name: "Cơm chiên hải sản hạt sen", category: "mon_chinh", prep: 16, priceK: 175, costK: 62, ingIdx: [1, 18, 21] },
  { name: "Thăn bò áp chảo sốt tiêu đen", category: "mon_chinh", prep: 20, priceK: 285, costK: 118, sig: true, ingIdx: [0, 15, 17] },
  { name: "Cá chẽm hấp xì dầu gừng hành", category: "mon_chinh", prep: 22, priceK: 265, costK: 105, sig: true, ingIdx: [2, 6, 11] },
  { name: "Sườn non nướng mật ong lá chanh", category: "mon_chinh", prep: 25, priceK: 245, costK: 94, ingIdx: [3, 12, 27] },
  { name: "Gà ta quay lu da giòn kèm xôi", category: "mon_chinh", prep: 28, priceK: 320, costK: 128, sig: true, ingIdx: [5, 12, 18] },
  { name: "Cải thìa xào nấm đông cô dầu hào", category: "mon_chinh", prep: 10, priceK: 110, costK: 34, ingIdx: [6, 7, 11] },
  { name: "Tôm sú rang me chua ngọt", category: "mon_chinh", prep: 16, priceK: 295, costK: 132, ingIdx: [1, 16, 11] },
  { name: "Bò lúc lắc khoai tây chiên", category: "mon_chinh", prep: 18, priceK: 255, costK: 108, ingIdx: [0, 10, 15] },
  { name: "Cá chẽm sốt cà chua thì là", category: "mon_chinh", prep: 20, priceK: 240, costK: 96, ingIdx: [2, 10, 11] },
  { name: "Sườn non kho tiêu xanh nồi đất", category: "mon_chinh", prep: 22, priceK: 215, costK: 82, ingIdx: [3, 12, 17] },
  { name: "Mực ống xào cần tỏi kiểu truyền thống", category: "mon_chinh", prep: 15, priceK: 230, costK: 98, ingIdx: [4, 11, 12] },
  { name: "Gà ta hấp muối lá chanh", category: "mon_chinh", prep: 26, priceK: 310, costK: 122, ingIdx: [5, 12, 17] },
  { name: "Lẩu hải sản chua cay gia truyền", category: "lau_nuong", prep: 25, priceK: 480, costK: 195, sig: true, ingIdx: [1, 4, 16, 19] },
  { name: "Lẩu gà lá giang nồi vừa", category: "lau_nuong", prep: 24, priceK: 390, costK: 155, ingIdx: [5, 19, 12] },
  { name: "Lẩu cá chẽm măng chua", category: "lau_nuong", prep: 22, priceK: 420, costK: 168, ingIdx: [2, 10, 19] },
  { name: "Khay thịt nướng tổng hợp sân vườn", category: "lau_nuong", prep: 26, priceK: 520, costK: 220, sig: true, ingIdx: [0, 3, 15] },
  { name: "Nầm bò nướng tiêu xanh kèm rau", category: "lau_nuong", prep: 20, priceK: 310, costK: 130, ingIdx: [0, 8, 17] },
  { name: "Lẩu nấm thiên nhiên thanh đạm", category: "lau_nuong", prep: 20, priceK: 360, costK: 140, ingIdx: [6, 7, 11] },
  { name: "Tôm sú nướng mọi muối ớt", category: "lau_nuong", prep: 18, priceK: 340, costK: 148, ingIdx: [1, 14, 17] },
  { name: "Chè hạt sen long nhãn thanh mát", category: "trang_mieng", prep: 8, priceK: 55, costK: 18, ingIdx: [21] },
  { name: "Trái cây tươi theo mùa đĩa lớn", category: "trang_mieng", prep: 10, priceK: 115, costK: 42, ingIdx: [24] },
  { name: "Trà đào cam sả ủ lạnh", category: "do_uong", prep: 6, priceK: 58, costK: 18, sig: true, ingIdx: [22, 25] },
  { name: "Trà ô long sen vàng bình ấm", category: "do_uong", prep: 7, priceK: 95, costK: 26, ingIdx: [22, 21] },
  { name: "Nước ép chanh dây mật ong", category: "do_uong", prep: 5, priceK: 55, costK: 17, ingIdx: [24, 27] },
  { name: "Cà phê phin nguyên chất", category: "do_uong", prep: 7, priceK: 48, costK: 14, ingIdx: [23] },
];

const SPECIAL_REQUESTS = [
  "Khách yêu cầu bàn yên tĩnh gần cửa sổ.",
  "Có hai ghế ăn dặm cho trẻ nhỏ đi cùng.",
  "Ưu tiên lên món khai vị ngay khi đủ người.",
  "Không dùng đậu phộng và hạn chế ớt cay trong các món gỏi.",
  "Chuẩn bị hoa tươi nhỏ trên bàn mừng kỷ niệm.",
] as const;

export function seedNhaHang({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-nha-hang-v2");

  // 1. Ingredients (`nguyen-lieu`, 28 records)
  const ingredients: DemoStoredRecord[] = INGREDIENT_TEMPLATES.map((tpl, idx) => {
    const key = String(idx + 1);
    const unitCost = vnd(tpl.costK);
    const status = tpl.stock <= 0 ? "het_hang" : tpl.stock <= tpl.min ? "sap_het" : "du_hang";
    return {
      _key: key,
      code: demoCode("NL", idx + 1, 3),
      name: tpl.name,
      group: tpl.group,
      unit: tpl.unit,
      stock_qty: tpl.stock,
      min_stock: tpl.min,
      unit_cost: unitCost,
      stock_value: tpl.stock * unitCost,
      supplier_name: demoOrganization(idx),
      status,
      zone: RESTAURANT_ZONES[idx % RESTAURANT_ZONES.length]!.value,
      notes: status === "du_hang" ? "Bảo quản kho mát tiêu chuẩn." : "Cần lập phiếu nhập bổ sung cho ca tối.",
    };
  });

  // 2. Dining Tables (`ban`, 24 records)
  const tables: DemoStoredRecord[] = Array.from({ length: 24 }, (_, idx) => {
    const key = String(idx + 1);
    const zone = idx < 10 ? "tang-tret" : idx < 18 ? "san-vuon" : "phong-rieng";
    const zoneLabel = zone === "tang-tret" ? "Bàn Sảnh" : zone === "san-vuon" ? "Bàn Vườn" : "Phòng Riêng";
    const seats = zone === "phong-rieng" ? 10 + (idx % 3) * 2 : 4 + (idx % 3) * 2;
    const statuses = ["trong", "dang_phuc_vu", "da_dat", "can_don"] as const;
    return {
      _key: key,
      _order: idx + 1,
      code: demoCode("BN", idx + 1, 2),
      name: `${zoneLabel} ${String((idx % 10) + 1).padStart(2, "0")}`,
      zone,
      seats,
      min_spend: zone === "phong-rieng" ? vnd(3000 + (idx % 3) * 1000) : 0,
      status: statuses[idx % statuses.length]!,
      active: idx !== 23,
      notes: zone === "phong-rieng" ? "Có dàn âm thanh nhẹ và nhân viên phục vụ riêng." : "Bàn gỗ tiêu chuẩn có thể ghép nhóm.",
    };
  });

  // 3. Dishes (`mon-an`, 30 records)
  const dishes: DemoStoredRecord[] = DISH_TEMPLATES.map((tpl, idx) => ({
    _key: String(idx + 1),
    _order: idx + 1,
    code: demoCode("MA", idx + 1, 3),
    name: tpl.name,
    category: tpl.category,
    prep_minutes: tpl.prep,
    unit_price: vnd(tpl.priceK),
    cost_price: vnd(tpl.costK),
    is_signature: Boolean(tpl.sig),
    available: true,
    thumbnail: `/demo/media/service-${(idx % 2) + 1}.svg`,
    ingredient_ids: tpl.ingIdx.map((i) => String(i + 1)),
    description: `Chế biến nóng theo đơn gọi món, thời gian ra món dự kiến ${tpl.prep} phút.`,
  }));

  // 4. Reservations (`dat-ban`, 84 active + 3 soft-deleted = 87 records)
  // First 8 are chronologically ordered today (early lunch completed -> midday dining -> evening confirmed/waiting)
  const todaySlots: ReadonlyArray<{ readonly h: number; readonly m: number; readonly shift: "trua" | "toi"; readonly status: string }> = [
    { h: 11, m: 0, shift: "trua", status: "hoan_tat" },
    { h: 11, m: 30, shift: "trua", status: "hoan_tat" },
    { h: 12, m: 0, shift: "trua", status: "hoan_tat" },
    { h: 12, m: 30, shift: "trua", status: "da_nhan_ban" },
    { h: 13, m: 0, shift: "trua", status: "da_nhan_ban" },
    { h: 18, m: 0, shift: "toi", status: "da_giu_ban" },
    { h: 18, m: 30, shift: "toi", status: "da_giu_ban" },
    { h: 19, m: 30, shift: "toi", status: "cho_xac_nhan" },
  ];

  const occasions = ["thuong", "gia_dinh", "tiep_khach", "sinh_nhat"] as const;
  const reservations: DemoStoredRecord[] = Array.from({ length: 87 }, (_, idx) => {
    const key = String(idx + 1);
    const isTrashed = idx >= 84;
    const person = demoPerson(rng, 300 + idx);
    const table = tables[idx % tables.length]!;
    const code = demoCode("DB", 5001 + idx, 4);

    let shift: "trua" | "toi";
    let reservedAt: string;
    let status: string;

    if (idx < todaySlots.length) {
      const slot = todaySlots[idx]!;
      shift = slot.shift;
      reservedAt = workHoursIso(anchorDate, 0, slot.h, slot.m);
      status = slot.status;
    } else if (idx < 18) {
      const dayOffset = 1 + (idx - todaySlots.length) % 7;
      shift = idx % 2 === 0 ? "toi" : "trua";
      reservedAt = workHoursIso(anchorDate, dayOffset, shift === "trua" ? 11 + (idx % 3) : 18 + (idx % 3), (idx % 2) * 30);
      status = idx % 3 === 0 ? "cho_xac_nhan" : "da_giu_ban";
    } else {
      const pastIdx = idx - 18;
      const dayOffset = -(1 + Math.floor((pastIdx * 90) / 69));
      shift = idx % 2 === 0 ? "toi" : "trua";
      reservedAt = workHoursIso(anchorDate, dayOffset, shift === "trua" ? 11 + (idx % 3) : 18 + (idx % 3), (idx % 2) * 30);
      status = idx % 17 === 0 ? "khong_den" : idx % 23 === 0 ? "da_huy" : "hoan_tat";
    }

    const partySize = Math.min(Number(table.seats ?? 6), 2 + (idx % 8));
    const occasion = occasions[idx % occasions.length]!;
    const depositAmount = partySize >= 6 || table.zone === "phong-rieng" ? vnd(500 + (idx % 4) * 250) : 0;

    return {
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code,
      display_title: `${code} · ${person.fullName}`,
      guest_name: person.fullName,
      guest_phone: demoPhone(300 + idx),
      guest_email: person.email,
      zone: String(table.zone),
      table_id: table._key,
      party_size: partySize,
      shift,
      reserved_at: reservedAt,
      occasion,
      deposit_amount: depositAmount,
      decoration_note: occasion === "sinh_nhat" ? "Chuẩn bị bánh mừng nhỏ và nến sinh nhật khi lên món tráng miệng." : "",
      status,
      special_request: SPECIAL_REQUESTS[idx % SPECIAL_REQUESTS.length]!,
    };
  });

  // 5. Bills (`hoa-don`, 112 records evenly across 0..-92 days so daily line chart is smooth and 30d delta is ~+12%)
  const payMethods = ["chuyen_khoan", "the", "tien_mat"] as const;
  const bills: DemoStoredRecord[] = Array.from({ length: 112 }, (_, idx) => {
    const key = String(idx + 1);
    // Guarantee reservation #1 has bill #1 linked for view page relation table!
    const resv = idx === 0 ? reservations[0]! : reservations[(idx % 84)]!;
    const table = tables.find((t) => t._key === resv.table_id) ?? tables[0]!;
    const dayOffset = idx < 2 ? 0 : -Math.floor(((idx - 1) * 93) / 111); // Smooth ~1.2 bills/day, 2 bills today (no spike!)
    const shift: "trua" | "toi" = idx % 2 === 0 ? "trua" : "toi";
    const hour = shift === "trua" ? 11 + (idx % 3) : 18 + (idx % 3);
    const openedAt = workHoursIso(anchorDate, dayOffset, hour, (idx % 2) * 30);

    const isRecent = dayOffset > -30;
    const itemCount = isRecent ? 4 + (idx % 3) : 3 + (idx % 3);
    const pickedDishes = rng.pickMany(dishes, itemCount);
    const items: RepeaterItem[] = pickedDishes.map((dish, dIdx) => ({
      item_id: `hd-${idx + 1}-${dIdx + 1}`,
      dish_name: String(dish.name),
      quantity: 1 + ((idx + dIdx) % 3),
      unit_price: Number(dish.unit_price ?? vnd(120)),
    }));
    const subtotal = items.reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const serviceFee = roundVnd(subtotal * 0.05);
    const discountAmount = idx % 6 === 0 ? vnd(100) : 0;
    const totalAmount = Math.max(0, subtotal + serviceFee - discountAmount);

    const status =
      idx === 1
        ? "cho_thanh_toan"
        : idx === 2
          ? "dang_mo"
          : idx % 29 === 0
            ? "da_huy"
            : "da_thanh_toan";
    const code = demoCode("HD", 8001 + idx, 4);

    return {
      _key: key,
      code,
      display_title: `${code} · ${String(table.name)}`,
      table_id: table._key,
      reservation_id: resv._key,
      zone: String(table.zone),
      shift,
      guest_count: 2 + (idx % 6) + (isRecent && idx % 4 === 0 ? 1 : 0),
      opened_at: openedAt,
      payment_method: payMethods[idx % payMethods.length]!,
      items,
      item_count: items.length,
      subtotal,
      service_fee: serviceFee,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      status,
      notes: discountAmount > 0 ? "Áp dụng ưu đãi bàn đặt trước cho nhóm gia đình." : "Phục vụ đúng thực đơn gọi món.",
    };
  });

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-nh-1",
      status: "warning",
      title: "Có 5 nguyên liệu tồn kho dưới ngưỡng an toàn",
      body: "Sữa tươi đã hết hàng; tôm sú, mực ống và xà lách cần nhập bổ sung trước ca tối.",
      href: "/demo/nha-hang/nguyen-lieu?tab=can-nhap-them",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 10, 15),
    },
    {
      id: "notif-nh-2",
      status: "info",
      title: "8 bàn đặt trước trong ca trưa và ca tối hôm nay",
      body: "Kiểm tra phân bổ phòng riêng và các bàn có yêu cầu trang trí tiệc sinh nhật.",
      href: "/demo/nha-hang/dat-ban?tab=hom-nay",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 10, 45),
    },
    {
      id: "notif-nh-3",
      status: "success",
      title: "Hoàn tất kết sổ doanh thu ca tối hôm qua",
      body: "Tất cả hoá đơn chuyển khoản và quẹt thẻ đã đối chiếu khớp với ngân hàng.",
      href: "/demo/nha-hang/ca-phuc-vu",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 22, 10),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "dat-ban": [
      {
        id: "sv-nh-1",
        name: "Bàn tiệc phòng riêng ca tối",
        is_shared: true,
        can_manage: true,
        state: {
          filters: { zone: "phong-rieng", shift: "toi" },
        },
      },
    ],
  };

  return {
    records: {
      "dat-ban": reservations,
      ban: tables,
      "mon-an": dishes,
      "hoa-don": bills,
      "nguyen-lieu": ingredients,
    },
    notifications,
    savedViews,
    customForms: {
      "ca-phuc-vu/dieu-phoi-ca-bep": {
        shift_manager: "Trần Quốc Bảo",
        current_shift: "toi",
        kitchen_pace: "on_dinh",
        accepting_walkins: true,
        handover_note: "Bàn Phòng Riêng 02 đặt lẩu hải sản lúc 19:00; bếp chuẩn bị nước dùng trước 20 phút.",
      },
    },
  };
}
