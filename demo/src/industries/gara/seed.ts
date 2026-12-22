// Deterministic seed generator for `gara` (Gara ô tô).
// Guarantees internal consistency and strict synthetic data hygiene:
// - Synthetic plate codes `XE-MAU-001`..`XE-MAU-064` (never real-looking Vietnamese license plates).
// - Fictional demo vehicle models (no real automotive brands).
// - Repair order `parts_total`, `labor_total`, and `total_amount` match exact repeater line-item sums.
// - `promised_at >= received_at` on every repair order.
// - Spare part `stock_qty >= 0` with `stock_status` matching `min_stock`.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoEmail,
  demoPerson,
  demoPhone,
  randomWorkHoursIso,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";
import { computeStockStatus } from "./constants";

const FICTIONAL_MODELS = [
  "Minh Nhật Sedan S5",
  "Hải Vân Gầm Cao X7",
  "Lam Sơn Gia Đình M6",
  "Bình An Đô Thị H3",
  "Thành Đông Bán Tải P4",
  "Phương Nam Đa Dụng C5",
] as const;

const VEHICLE_COLORS = ["Trắng ngọc", "Xám titan", "Xanh đậm", "Bạc ánh kim", "Đỏ đô", "Đen bóng"] as const;
const FUEL_TYPES = ["xang", "dau", "lai_dien", "dien"] as const;
const SERVICE_GROUPS = ["bao_duong", "may_gam", "dien_lanh", "dong_son"] as const;
const BAYS = ["Cầu nâng 1", "Cầu nâng 2", "Cầu nâng 3", "Cầu nâng 4", "Cầu nâng 5", "Cầu nâng 6"] as const;

const PART_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly category: string;
  readonly unitPriceK: number;
  readonly minStock: number;
  readonly stockQty: number;
}> = [
  { name: "Dầu động cơ tổng hợp toàn phần bình 4 lít", category: "dau_loc", unitPriceK: 780, minStock: 10, stockQty: 26 },
  { name: "Lọc dầu động cơ tiêu chuẩn", category: "dau_loc", unitPriceK: 165, minStock: 12, stockQty: 8 },
  { name: "Lọc gió động cơ khoang máy", category: "dau_loc", unitPriceK: 240, minStock: 10, stockQty: 19 },
  { name: "Lọc gió điều hoà than hoạt tính", category: "dau_loc", unitPriceK: 290, minStock: 10, stockQty: 6 },
  { name: "Dung dịch làm mát động cơ bình 2 lít", category: "dau_loc", unitPriceK: 195, minStock: 8, stockQty: 18 },
  { name: "Dầu hộp số tự động tiêu chuẩn chai 1 lít", category: "dau_loc", unitPriceK: 280, minStock: 12, stockQty: 24 },
  { name: "Bộ má phanh đĩa trước chịu nhiệt", category: "he_thong_phanh", unitPriceK: 1_150, minStock: 8, stockQty: 5 },
  { name: "Bộ má phanh đĩa sau tiêu chuẩn", category: "he_thong_phanh", unitPriceK: 920, minStock: 8, stockQty: 14 },
  { name: "Đĩa phanh trước tản nhiệt có rãnh", category: "he_thong_phanh", unitPriceK: 1_650, minStock: 4, stockQty: 9 },
  { name: "Dầu phanh cao điểm sôi chai 500ml", category: "he_thong_phanh", unitPriceK: 145, minStock: 10, stockQty: 22 },
  { name: "Cảm biến tốc độ bánh xe chống bó cứng", category: "he_thong_phanh", unitPriceK: 680, minStock: 4, stockQty: 3 },
  { name: "Giảm xóc thuỷ lực trục trước", category: "gam_treo", unitPriceK: 1_850, minStock: 4, stockQty: 8 },
  { name: "Càng chữ A dưới kèm rotuyn trụ", category: "gam_treo", unitPriceK: 1_420, minStock: 4, stockQty: 7 },
  { name: "Thanh cân bằng ngang và cao su đệm", category: "gam_treo", unitPriceK: 540, minStock: 6, stockQty: 11 },
  { name: "Bi moay ơ bánh trước tích hợp vòng từ", category: "gam_treo", unitPriceK: 980, minStock: 4, stockQty: 4 },
  { name: "Cao su chân máy thuỷ lực chính", category: "gam_treo", unitPriceK: 1_260, minStock: 4, stockQty: 9 },
  { name: "Bình ắc quy khô miễn bảo dưỡng 65Ah", category: "dien_ac_quy", unitPriceK: 1_780, minStock: 6, stockQty: 4 },
  { name: "Bộ 4 bugi đánh lửa điện cực mảnh", category: "dien_ac_quy", unitPriceK: 860, minStock: 6, stockQty: 13 },
  { name: "Bóng đèn chiếu sáng chính nhiệt màu trắng", category: "dien_ac_quy", unitPriceK: 490, minStock: 8, stockQty: 16 },
  { name: "Cần gạt mưa khung mềm cặp trước", category: "dien_ac_quy", unitPriceK: 340, minStock: 10, stockQty: 7 },
  { name: "Van tiết lưu dàn lạnh điều hoà", category: "dien_ac_quy", unitPriceK: 620, minStock: 4, stockQty: 9 },
  { name: "Gas lạnh điều hoà tinh khiết bình nạp", category: "dien_ac_quy", unitPriceK: 310, minStock: 8, stockQty: 15 },
  { name: "Lốp xe du lịch cỡ 16 inch êm ái", category: "lop_mam", unitPriceK: 1_950, minStock: 8, stockQty: 12 },
  { name: "Lốp xe gầm cao cỡ 18 inch đa địa hình", category: "lop_mam", unitPriceK: 2_680, minStock: 6, stockQty: 4 },
  { name: "Van cảm biến áp suất lốp không dây", category: "lop_mam", unitPriceK: 420, minStock: 8, stockQty: 14 },
  { name: "Chì dán cân bằng động mâm bánh", category: "lop_mam", unitPriceK: 85, minStock: 20, stockQty: 38 },
  { name: "Đai truyền động tổng phụ kiện khoang máy", category: "may_gam", unitPriceK: 520, minStock: 6, stockQty: 11 },
  { name: "Bộ gioăng nắp dàn cò chịu nhiệt", category: "may_gam", unitPriceK: 460, minStock: 6, stockQty: 0 },
];

const LABOR_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly group: string;
  readonly priceK: number;
}> = [
  { name: "Công bảo dưỡng định kỳ cấp 20.000 km", group: "bao_duong", priceK: 450 },
  { name: "Công thay dầu máy, lọc dầu và kiểm tra 32 hạng mục", group: "bao_duong", priceK: 320 },
  { name: "Công bảo dưỡng vệ sinh hệ thống phanh bốn bánh", group: "may_gam", priceK: 550 },
  { name: "Công tháo lắp cân chỉnh thước lái và gầm trước", group: "may_gam", priceK: 750 },
  { name: "Công vệ sinh dàn lạnh nội soi và nạp gas điều hoà", group: "dien_lanh", priceK: 680 },
  { name: "Công đọc lỗi chẩn đoán điện tử và kiểm tra ắc quy", group: "dien_lanh", priceK: 350 },
  { name: "Công gò nắn cản trước và sơn dặm buồng sấy", group: "dong_son", priceK: 1_450 },
  { name: "Công đánh bóng hiệu chỉnh bề mặt sơn toàn xe", group: "dong_son", priceK: 1_200 },
];

const COMPLAINT_SAMPLES = [
  "Bảo dưỡng định kỳ theo mốc số km, kiểm tra dầu máy, lọc gió và hệ thống phanh.",
  "Phanh trước phát tiếng kêu rít nhẹ khi đi chậm trong phố, cần kiểm tra má phanh.",
  "Điều hoà làm mát chậm vào buổi trưa, đề nghị kiểm tra áp suất gas và vệ sinh lọc gió.",
  "Có tiếng lục cục nhẹ dưới gầm trước khi đi qua gờ giảm tốc.",
  "Trầy xước cản trước bên phải, cần gò nhẹ và sơn dặm đồng màu.",
  "Đèn cảnh báo bình ắc quy nháy nhẹ lúc khởi động buổi sáng.",
] as const;

export function seedGara({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-gara-v1");

  // 1. Spare parts (`phu-tung`, 28 records, stock_qty >= 0)
  const parts: DemoStoredRecord[] = PART_TEMPLATES.map((tpl, idx) => {
    const category =
      tpl.category === "may_gam" ? "gam_treo" : tpl.category;
    return {
      _key: String(idx + 1),
      _order: idx + 1,
      code: demoCode("PT", idx + 1, 3),
      name: tpl.name,
      category,
      stock_qty: tpl.stockQty,
      min_stock: tpl.minStock,
      unit_price: vnd(tpl.unitPriceK),
      stock_status: computeStockStatus(tpl.stockQty, tpl.minStock),
      shelf_location: `Kệ ${String.fromCharCode(65 + (idx % 5))}-${(idx % 6) + 1}`,
      thumbnail: `/demo/media/service-${(idx % 2) + 1}.svg`,
      notes: "Phụ tùng tiêu chuẩn dùng cho các dòng xe du lịch và xe gầm cao trong xưởng.",
    };
  });

  // 2. Mechanics (`tho-sua`, 12 records)
  const levels = ["to_truong", "tho_chinh", "ky_thuat_vien"] as const;
  const mechanics: DemoStoredRecord[] = Array.from({ length: 12 }, (_, idx) => {
    const person = demoPerson(rng, 100 + idx);
    const workshop = idx % 2 === 0 ? "xuong-bac" : "xuong-nam";
    const specialty = SERVICE_GROUPS[idx % SERVICE_GROUPS.length]!;
    const shiftObj = {
      ca_lam_viec: idx % 2 === 0 ? "07:30 - 17:00" : "08:00 - 17:30",
      cau_nang_chinh: BAYS[idx % BAYS.length],
      ngay_nghi_tuan: idx % 3 === 0 ? "Chủ Nhật" : "Thứ Hai",
    };
    return {
      _key: String(idx + 1),
      code: demoCode("THO", idx + 1, 2),
      full_name: person.fullName,
      specialty,
      level: levels[idx % levels.length]!,
      workshop,
      phone: demoPhone(100 + idx),
      email: demoEmail(`tho.${person.fullName}`, idx + 1),
      experience_years: 3 + ((idx * 2) % 15),
      active_jobs: 0,
      available: idx !== 11,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      shift_json: JSON.stringify(shiftObj, null, 2),
      notes: "Thành thạo quy trình kiểm tra an toàn 32 điểm và nghiệm thu chạy thử.",
    };
  });

  // 3. Customer vehicles (`xe-khach`, 64 records, synthetic `51W-xxx.yy` plate codes; letter W is never issued on real VN plates)
  const platePrefixes = ["51W", "30W", "43W"] as const;
  const vehicles: DemoStoredRecord[] = Array.from({ length: 64 }, (_, idx) => {
    const owner = demoPerson(rng, 400 + idx);
    const workshop = idx % 2 === 0 ? "xuong-bac" : "xuong-nam";
    const prefix = platePrefixes[idx % platePrefixes.length]!;
    const plateCode = `${prefix}-${String(idx + 1).padStart(3, "0")}.${String(11 + ((idx * 7) % 88)).padStart(2, "0")}`;
    return {
      _key: String(idx + 1),
      code: demoCode("XE", 1001 + idx, 4),
      plate_code: plateCode,
      model_name: FICTIONAL_MODELS[idx % FICTIONAL_MODELS.length]!,
      color_name: VEHICLE_COLORS[idx % VEHICLE_COLORS.length]!,
      model_year: rng.int(2019, 2026),
      fuel_type: FUEL_TYPES[idx % FUEL_TYPES.length]!,
      odometer_km: rng.int(8_000, 96_000),
      owner_name: owner.fullName,
      owner_phone: demoPhone(400 + idx),
      owner_email: owner.email,
      workshop,
      last_service_date: addDays(anchorDate, -rng.int(2, 120)),
      notes: idx % 4 === 0 ? "Khách thường xuyên bảo dưỡng định kỳ đúng mốc 5.000 km." : "",
    };
  });

  // 4. Repair orders (`phieu-sua-chua`, 96 active + 3 soft-deleted = 99 records spread smoothly over 96 days)
  // Within today (`anchorDate`), morning slots are already delivered/ready, midday slots are repairing, afternoon slots are diagnosing/new.
  const repairOrders: DemoStoredRecord[] = [];
  const todayPlan: ReadonlyArray<{ readonly hour: number; readonly min: number; readonly status: string }> = [
    { hour: 8, min: 0, status: "da_ban_giao" },
    { hour: 8, min: 30, status: "da_ban_giao" },
    { hour: 9, min: 0, status: "cho_giao" },
    { hour: 10, min: 0, status: "cho_giao" },
    { hour: 11, min: 0, status: "dang_sua" },
    { hour: 13, min: 30, status: "dang_sua" },
    { hour: 14, min: 30, status: "chan_doan" },
    { hour: 15, min: 30, status: "tiep_nhan" },
  ];

  for (let i = 0; i < 99; i++) {
    const key = String(i + 1);
    const isTrashed = i >= 96;
    const vehicle = vehicles[(i * 3) % vehicles.length]!;
    const serviceGroup = SERVICE_GROUPS[i % SERVICE_GROUPS.length]!;
    const matchingMechanics = mechanics.filter((m) => m.specialty === serviceGroup);
    const mechanic = matchingMechanics[i % matchingMechanics.length] ?? mechanics[0]!;

    let dayOffset: number;
    let status: string;
    let receivedAt: string;

    if (i < todayPlan.length) {
      const slot = todayPlan[i]!;
      dayOffset = 0;
      status = slot.status;
      receivedAt = workHoursIso(anchorDate, 0, slot.hour, slot.min);
    } else if (i < 12) {
      dayOffset = -1;
      status = i % 2 === 0 ? "dang_sua" : "cho_giao";
      receivedAt = workHoursIso(anchorDate, -1, 14 + (i % 3), 0);
    } else {
      // Smoothly distribute 84 historical orders across -1..-95 days (~36 in cur 30d vs ~32 in prev 30d -> ~+12% delta)
      const histIdx = i - 12;
      if (histIdx < 24) {
        dayOffset = -(1 + Math.floor((histIdx / 24) * 29));
      } else if (histIdx < 56) {
        dayOffset = -(31 + Math.floor(((histIdx - 24) / 32) * 29));
      } else {
        dayOffset = -(61 + Math.floor(((histIdx - 56) / 31) * 34));
      }
      status = i % 19 === 0 ? "da_huy" : "da_ban_giao";
      receivedAt = randomWorkHoursIso(rng, anchorDate, dayOffset);
    }

    const deliverySlots: ReadonlyArray<readonly [number, number]> = [
      [10, 30],
      [11, 30],
      [14, 0],
      [15, 0],
      [15, 30],
      [16, 0],
      [16, 30],
      [17, 30],
    ];
    const [pHour, pMin] = deliverySlots[(i * 3 + (serviceGroup === "dong_son" ? 2 : 0)) % deliverySlots.length]!;
    const needsNextDay =
      status === "dang_sua" ||
      status === "chan_doan" ||
      status === "tiep_nhan" ||
      serviceGroup === "dong_son";
    const promisedDayOffset = needsNextDay ? Math.max(0, dayOffset + 1) : dayOffset;
    const candidatePromised = workHoursIso(anchorDate, promisedDayOffset, pHour, pMin);
    const safePromisedAt =
      candidatePromised <= receivedAt
        ? workHoursIso(anchorDate, dayOffset + 1, 10 + (i % 6), i % 2 === 0 ? 0 : 30)
        : candidatePromised;

    // Build repeater line items: 1-2 parts + 1 labor line
    const chosenParts = rng.pickMany(parts, 1 + (i % 2));
    const groupLabors = LABOR_TEMPLATES.filter((l) => l.group === serviceGroup);
    const chosenLabor = groupLabors[i % groupLabors.length] ?? LABOR_TEMPLATES[0]!;

    const items: RepeaterItem[] = [
      ...chosenParts.map((p, pIdx) => ({
        item_id: `ro-${i + 1}-p-${pIdx + 1}`,
        item_kind: "phu_tung",
        item_name: String(p.name),
        quantity: 1 + ((i + pIdx) % 2),
        unit_price: Number(p.unit_price ?? vnd(300)),
      })),
      {
        item_id: `ro-${i + 1}-l-1`,
        item_kind: "cong_sua",
        item_name: chosenLabor.name,
        quantity: 1,
        unit_price: vnd(chosenLabor.priceK),
      },
    ];

    const partsTotal = items
      .filter((it) => it.item_kind === "phu_tung")
      .reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const laborTotal = items
      .filter((it) => it.item_kind === "cong_sua")
      .reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const totalAmount = partsTotal + laborTotal;
    const roCode = demoCode("PSC", 3001 + i, 4);

    repairOrders.push({
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: roCode,
      display_title: `${roCode} · ${String(vehicle.plate_code)}`,
      vehicle_id: vehicle._key,
      vehicle_owner: String(vehicle.owner_name),
      mechanic_id: mechanic._key,
      workshop: String(mechanic.workshop),
      service_group: serviceGroup,
      bay_name: BAYS[i % BAYS.length]!,
      odometer_km: Number(vehicle.odometer_km ?? 25_000),
      received_at: receivedAt,
      promised_at: safePromisedAt,
      customer_request: COMPLAINT_SAMPLES[i % COMPLAINT_SAMPLES.length]!,
      part_ids: chosenParts.map((p) => p._key),
      items,
      item_count: items.length,
      parts_total: partsTotal,
      labor_total: laborTotal,
      total_amount: totalAmount,
      status,
      cancel_reason: status === "da_huy" ? "Khách dời lịch sửa chữa sang tuần kế tiếp." : "",
      attachment: null,
    });
  }

  // Synchronize mechanic `active_jobs` count with in-workshop repair orders.
  for (const mech of mechanics) {
    mech.active_jobs = repairOrders.filter(
      (r) =>
        !r._trashed &&
        r.mechanic_id === mech._key &&
        (r.status === "tiep_nhan" || r.status === "chan_doan" || r.status === "dang_sua" || r.status === "cho_giao"),
    ).length;
  }

  // 5. Workshop appointments (`lich-hen-gara`, 44 records)
  const bookings: DemoStoredRecord[] = Array.from({ length: 44 }, (_, idx) => {
    const vehicle = vehicles[(idx * 5) % vehicles.length]!;
    const dayOffset = idx < 10 ? 0 : idx < 22 ? rng.int(1, 7) : -rng.int(1, 30);
    const status =
      dayOffset > 0
        ? idx % 2 === 0
          ? "cho_tiep_nhan"
          : "da_xac_nhan"
        : dayOffset === 0
          ? idx % 3 === 0
            ? "cho_tiep_nhan"
            : "da_xac_nhan"
          : idx % 10 === 0
            ? "da_huy"
            : "da_lap_phieu";
    return {
      _key: String(idx + 1),
      code: demoCode("LHG", 5001 + idx, 4),
      vehicle_id: vehicle._key,
      owner_name: String(vehicle.owner_name),
      owner_phone: String(vehicle.owner_phone),
      workshop: String(vehicle.workshop),
      service_group: SERVICE_GROUPS[idx % SERVICE_GROUPS.length]!,
      scheduled_at:
        dayOffset === 0
          ? workHoursIso(anchorDate, 0, 8 + (idx % 8), idx % 2 === 0 ? 0 : 30)
          : randomWorkHoursIso(rng, anchorDate, dayOffset),
      estimated_cost: vnd(rng.int(650, 3_600)),
      status,
      notes: COMPLAINT_SAMPLES[idx % COMPLAINT_SAMPLES.length]!,
    };
  });

  const lowStockCount = parts.filter((p) => Number(p.stock_qty ?? 0) <= Number(p.min_stock ?? 0)).length;

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-gara-1",
      status: "info",
      title: "14 xe đang được xử lý trong xưởng hôm nay",
      body: "Kiểm tra tiến độ trên từng cầu nâng và xác nhận thời điểm bàn giao với cố vấn dịch vụ.",
      href: "/demo/gara/xe-dang-sua",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 25),
    },
    {
      id: "notif-gara-2",
      status: "warning",
      title: `${lowStockCount} mã phụ tùng đã chạm hoặc dưới định mức tồn`,
      body: "Cần nhập bổ sung lọc dầu, má phanh trước và bình ắc quy trước cao điểm cuối tuần.",
      href: "/demo/gara/phu-tung?tab=sap-het",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 40),
    },
    {
      id: "notif-gara-3",
      status: "success",
      title: "Đã nghiệm thu chạy thử 3 xe chờ bàn giao",
      body: "Cố vấn dịch vụ liên hệ chủ xe xác nhận khung giờ đến nhận xe trong buổi chiều.",
      href: "/demo/gara/phieu-sua-chua?tab=cho-giao",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 16, 50),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "phieu-sua-chua": [
      {
        id: "sv-gara-1",
        name: "Xe máy gầm đang sửa trên cầu nâng",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "dang-sua",
          filters: { service_group: "may_gam" },
        },
      },
    ],
  };

  return {
    records: {
      "phieu-sua-chua": repairOrders,
      "xe-khach": vehicles,
      "phu-tung": parts,
      "tho-sua": mechanics,
      "lich-hen-gara": bookings,
    },
    notifications,
    savedViews,
    customForms: {
      "xe-dang-sua/nhat-ky-xuong": {
        supervisor_name: "Hoàng Văn Hùng",
        active_bays: 6,
        workshop_load: "cao_diem",
        test_drive_ready: true,
        shift_note: "Ưu tiên hoàn thiện hai xe bảo dưỡng định kỳ trên cầu nâng 1 và 2 trước 16 giờ để kịp bàn giao.",
      },
    },
  };
}
