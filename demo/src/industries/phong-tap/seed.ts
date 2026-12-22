// Deterministic seed generator for `phong-tap` (Phòng tập).
// Guarantees: every member's end_date = addDays(start_date, plan.duration_days), remaining_days = diffDays(anchorDate, end_date),
// member status matches remaining_days, class registered_count <= capacity, uneven plan category distribution,
// evenly distributed 95-day receipt history for realistic period deltas, and receipt total_amount = sum(items) - discount.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoEmail,
  demoPerson,
  demoPhone,
  diffDays,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";
import { GYM_CLUBS } from "./shared";

const PLAN_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly category: string;
  readonly days: number;
  readonly sessions: number;
  readonly priceK: number;
  readonly sauna: boolean;
}> = [
  { name: "Gói Cơ bản 1 tháng", category: "tu_tap", days: 30, sessions: 0, priceK: 690, sauna: false },
  { name: "Gói Tiêu chuẩn 3 tháng", category: "tu_tap", days: 90, sessions: 1, priceK: 1850, sauna: true },
  { name: "Gói Tiết kiệm 6 tháng", category: "tu_tap", days: 180, sessions: 2, priceK: 3400, sauna: true },
  { name: "Gói Hội viên 12 tháng", category: "toan_dien", days: 365, sessions: 4, priceK: 6200, sauna: true },
  { name: "Gói Lớp tập nhóm 1 tháng", category: "lop_nhom", days: 30, sessions: 0, priceK: 950, sauna: false },
  { name: "Gói Yoga và Pilates 3 tháng", category: "lop_nhom", days: 90, sessions: 0, priceK: 2650, sauna: true },
  { name: "Gói Toàn diện 3 tháng", category: "toan_dien", days: 90, sessions: 2, priceK: 2950, sauna: true },
  { name: "Gói Toàn diện 6 tháng", category: "toan_dien", days: 180, sessions: 4, priceK: 5400, sauna: true },
  { name: "Gói Kèm riêng 12 buổi (2 tháng)", category: "kem_rieng", days: 60, sessions: 12, priceK: 7200, sauna: true },
  { name: "Gói Kèm riêng 24 buổi (4 tháng)", category: "kem_rieng", days: 120, sessions: 24, priceK: 13600, sauna: true },
  { name: "Gói Kèm riêng phục hồi 36 buổi", category: "kem_rieng", days: 180, sessions: 36, priceK: 19200, sauna: true },
  { name: "Gói Khung giờ sáng 3 tháng", category: "tu_tap", days: 90, sessions: 0, priceK: 1450, sauna: false },
];

// Clearly varied plan assignment: ~44% tự tập, ~28% toàn diện, ~18% kèm riêng, ~10% lớp nhóm
const WEIGHTED_PLAN_INDICES = [
  0, 1, 1, 2, 2, 11, 1, 2, 0,
  3, 6, 6, 7, 7, 3,
  8, 8, 9, 10,
  4, 5,
] as const;

const CLASS_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly discipline: string;
  readonly room: string;
  readonly schedule: string;
  readonly capacity: number;
}> = [
  { name: "Yoga phục hồi cột sống buổi sáng", discipline: "yoga", room: "Phòng Tĩnh tâm 01", schedule: "Thứ Hai, Thứ Tư, Thứ Sáu (07:00)", capacity: 20 },
  { name: "Yoga kéo giãn sau giờ làm", discipline: "yoga", room: "Phòng Tĩnh tâm 01", schedule: "Thứ Ba, Thứ Năm (18:15)", capacity: 22 },
  { name: "Yoga cân bằng hơi thở cuối tuần", discipline: "yoga", room: "Phòng Tĩnh tâm 02", schedule: "Thứ Bảy, Chủ Nhật (08:30)", capacity: 18 },
  { name: "Pilates tăng cường cơ lõi", discipline: "pilates", room: "Phòng Pilates 01", schedule: "Thứ Hai, Thứ Tư (18:00)", capacity: 14 },
  { name: "Pilates chỉnh dáng chuyên sâu", discipline: "pilates", room: "Phòng Pilates 01", schedule: "Thứ Ba, Thứ Năm (17:30)", capacity: 14 },
  { name: "Pilates trên thảm cho người mới", discipline: "pilates", room: "Phòng Pilates 02", schedule: "Thứ Sáu, Thứ Bảy (09:00)", capacity: 16 },
  { name: "Đạp xe nhịp độ cao đốt năng lượng", discipline: "nhip_tim", room: "Phòng Đạp xe", schedule: "Thứ Hai, Thứ Tư, Thứ Sáu (18:30)", capacity: 24 },
  { name: "Nhảy thể lực giải phóng năng lượng", discipline: "nhip_tim", room: "Phòng Nhóm lớn", schedule: "Thứ Ba, Thứ Năm (18:45)", capacity: 28 },
  { name: "Chạy bền và sức mạnh toàn thân", discipline: "nhip_tim", room: "Khu Thể lực chức năng", schedule: "Thứ Bảy (07:30)", capacity: 20 },
  { name: "Tập tạ nền tảng cho người mới", discipline: "suc_manh", room: "Khu Tập tạ tự do", schedule: "Thứ Hai, Thứ Năm (17:45)", capacity: 16 },
  { name: "Sức mạnh thân dưới và cơ lõi", discipline: "suc_manh", room: "Khu Thể lực chức năng", schedule: "Thứ Ba, Thứ Sáu (18:00)", capacity: 18 },
  { name: "Vận động cường độ ngắt quãng", discipline: "suc_manh", room: "Khu Thể lực chức năng", schedule: "Thứ Tư, Thứ Bảy (17:30)", capacity: 20 },
  { name: "Quyền anh thể lực căn bản", discipline: "vo_thuat", room: "Phòng Võ thuật", schedule: "Thứ Hai, Thứ Tư (19:15)", capacity: 16 },
  { name: "Tự vệ và phản xạ tốc độ", discipline: "vo_thuat", room: "Phòng Võ thuật", schedule: "Thứ Ba, Thứ Năm (19:15)", capacity: 16 },
  { name: "Giãn cơ chủ động toàn thân", discipline: "yoga", room: "Phòng Tĩnh tâm 02", schedule: "Chủ Nhật (16:30)", capacity: 20 },
  { name: "Thể lực nhóm cuối tuần", discipline: "suc_manh", room: "Phòng Nhóm lớn", schedule: "Thứ Bảy (16:00)", capacity: 24 },
  { name: "Đạp xe leo dốc tăng sức bền", discipline: "nhip_tim", room: "Phòng Đạp xe", schedule: "Thứ Ba, Thứ Năm (06:30)", capacity: 24 },
  { name: "Pilates phục hồi vai gáy", discipline: "pilates", room: "Phòng Pilates 02", schedule: "Thứ Hai, Thứ Năm (12:00)", capacity: 14 },
];

const CERTIFICATIONS = [
  "Chứng chỉ Huấn luyện cá nhân quốc tế",
  "Chứng chỉ Giảng dạy Yoga 500 giờ",
  "Chứng chỉ Pilates phục hồi vận động",
  "Chứng chỉ Dinh dưỡng thể thao ứng dụng",
  "Chứng chỉ Huấn luyện sức mạnh và thể lực",
] as const;

const DISCIPLINES = ["yoga", "pilates", "nhip_tim", "suc_manh", "vo_thuat"] as const;
const GOALS = ["tang_co", "giam_mo", "suc_ben", "deo_dai"] as const;
const MEMBER_TAGS = ["Tập khung giờ sáng", "Quan tâm gói kèm riêng", "Ưu tiên lớp nhóm", "Hội viên lâu năm"] as const;

export function seedPhongTap({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-phong-tap-v2");

  // 1. Membership Plans (`goi-tap`, 12 records)
  const plans: DemoStoredRecord[] = PLAN_TEMPLATES.map((tpl, idx) => ({
    _key: String(idx + 1),
    _order: idx + 1,
    code: demoCode("GT", idx + 1, 2),
    name: tpl.name,
    category: tpl.category,
    duration_days: tpl.days,
    pt_sessions: tpl.sessions,
    price: vnd(tpl.priceK),
    includes_sauna: tpl.sauna,
    active: idx !== 11,
    description: `Thời hạn sử dụng ${tpl.days} ngày liên tục kể từ ngày kích hoạt thẻ hội viên.`,
  }));

  // 2. Trainers (`huan-luyen-vien`, 14 records)
  const trainers: DemoStoredRecord[] = Array.from({ length: 14 }, (_, idx) => {
    const key = String(idx + 1);
    const person = demoPerson(rng, 600 + idx);
    const specialty = DISCIPLINES[idx % DISCIPLINES.length]!;
    const club = GYM_CLUBS[idx % GYM_CLUBS.length]!.value;
    const years = 3 + ((idx * 2) % 12);
    const code = demoCode("HL", idx + 1, 3);
    return {
      _key: key,
      code,
      display_title: `${code} · ${person.fullName}`,
      full_name: person.fullName,
      specialty,
      club,
      certification: CERTIFICATIONS[idx % CERTIFICATIONS.length]!,
      phone: demoPhone(600 + idx),
      email: demoEmail(`hlv.${person.fullName}`, idx + 1),
      experience_years: years,
      session_fee: vnd(450 + (idx % 5) * 75),
      active_members: 0,
      active: idx !== 13,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      bio: `Chuyên hướng dẫn cá nhân và lớp nhóm với ${years} năm kinh nghiệm thiết kế giáo án an toàn.`,
    };
  });

  // 3. Group Classes (`lop-tap`, 18 records, registered_count <= capacity)
  const groupClasses: DemoStoredRecord[] = CLASS_TEMPLATES.map((tpl, idx) => {
    const key = String(idx + 1);
    const matchingTrainers = trainers.filter((t) => t.specialty === tpl.discipline);
    const trainer = matchingTrainers[idx % matchingTrainers.length] ?? trainers[0]!;
    const registered = idx % 5 === 0 ? tpl.capacity : Math.max(4, tpl.capacity - 2 - (idx % 7));
    const status = idx === 17 ? "tam_hoan" : registered >= tpl.capacity ? "da_day" : "mo_dang_ky";
    return {
      _key: key,
      code: demoCode("LT", idx + 1, 3),
      name: tpl.name,
      discipline: tpl.discipline,
      trainer_id: trainer._key,
      club: String(trainer.club),
      studio_room: tpl.room,
      schedule_label: tpl.schedule,
      next_session_at: workHoursIso(anchorDate, idx % 4, 7 + (idx % 12), idx % 2 === 0 ? 0 : 30),
      capacity: tpl.capacity,
      registered_count: Math.min(registered, tpl.capacity),
      status,
      notes: "Khuyến khích hội viên mang bình nước cá nhân và đến sớm 10 phút để khởi động.",
    };
  });

  // 4. Members (`hoi-vien`, 92 active + 3 soft-deleted = 95 records)
  // Strict invariant: end_date === addDays(start_date, plan.duration_days), remaining_days === diffDays(anchorDate, end_date)
  const trainerMemberCount = new Map<string, number>();
  const members: DemoStoredRecord[] = Array.from({ length: 95 }, (_, idx) => {
    const key = String(idx + 1);
    const isTrashed = idx >= 92;
    const person = demoPerson(rng, 700 + idx);
    const plan = plans[WEIGHTED_PLAN_INDICES[idx % WEIGHTED_PLAN_INDICES.length]!]!;
    const durationDays = Number(plan.duration_days ?? 90);
    const trainer = trainers[idx % trainers.length]!;
    const club = String(trainer.club);
    const code = demoCode("HV", 5001 + idx, 4);

    let desiredRemaining: number;
    let forcedPaused = false;
    if (idx < 18) {
      desiredRemaining = 1 + (idx % 14);
    } else if (idx < 30) {
      desiredRemaining = -(1 + (idx - 18) * 2);
    } else if (idx < 37) {
      desiredRemaining = 25 + (idx % 40);
      forcedPaused = true;
    } else {
      const maxRem = Math.max(18, durationDays - 5);
      desiredRemaining = Math.min(maxRem, 18 + ((idx * 7) % maxRem));
    }

    const endDate = addDays(anchorDate, desiredRemaining);
    const startDate = addDays(endDate, -durationDays);
    const remainingDays = diffDays(anchorDate, endDate);

    let status: string;
    if (forcedPaused) status = "tam_bao_luu";
    else if (remainingDays < 0) status = "da_het_han";
    else if (remainingDays <= 14) status = "sap_het_han";
    else status = "dang_hoat_dong";

    if (!isTrashed && (status === "dang_hoat_dong" || status === "sap_het_han")) {
      trainerMemberCount.set(trainer._key, (trainerMemberCount.get(trainer._key) ?? 0) + 1);
    }

    const birthYear = rng.int(1978, 2005);
    const birthMonth = String(rng.int(1, 12)).padStart(2, "0");
    const birthDay = String(rng.int(1, 28)).padStart(2, "0");

    return {
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code,
      display_title: `${code} · ${person.fullName}`,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      full_name: person.fullName,
      gender: person.gender,
      birth_date: `${birthYear}-${birthMonth}-${birthDay}`,
      phone: demoPhone(700 + idx),
      email: person.email,
      address: person.address,
      plan_id: plan._key,
      plan_category: String(plan.category),
      trainer_id: trainer._key,
      club,
      start_date: startDate,
      end_date: endDate,
      remaining_days: remainingDays,
      checkin_count_month: status === "da_het_han" ? 0 : status === "tam_bao_luu" ? 2 : 6 + (idx % 18),
      goal: GOALS[idx % GOALS.length]!,
      tags: rng.pickMany(MEMBER_TAGS, rng.int(1, 2)),
      status,
      notes:
        status === "sap_het_han"
          ? "Cần tư vấn ưu đãi gia hạn sớm trước ngày kết thúc gói hiện tại."
          : "Tập luyện đều đặn, sức khoẻ ổn định.",
    };
  });

  for (const tr of trainers) {
    tr.active_members = trainerMemberCount.get(tr._key) ?? 0;
  }

  // 5. Receipts (`phieu-thu`, 110 records evenly across 0..-95 days so 30d vs prev 30d delta is ~+10%..+18%)
  const payMethods = ["chuyen_khoan", "the", "tien_mat"] as const;
  const receipts: DemoStoredRecord[] = Array.from({ length: 110 }, (_, idx) => {
    const key = String(idx + 1);
    const member = members[idx % 92]!;
    const plan = plans.find((p) => p._key === member.plan_id) ?? plans[0]!;
    const dayOffset = -Math.floor((idx * 94) / 110); // Smooth ~1.15 receipts/day, no spike
    const isRecent = dayOffset > -30;
    const receiptType =
      idx % 5 === 0
        ? "goi_kem_rieng"
        : idx % 3 === 0 || (isRecent && idx % 11 === 0)
          ? "gia_han"
          : "dang_ky_moi";
    const items: RepeaterItem[] = [
      {
        item_id: `pt-${idx + 1}-1`,
        item_name: String(plan.name),
        quantity: 1,
        unit_price: Number(plan.price ?? vnd(1850)) + (isRecent ? vnd(450) : 0),
      },
    ];
    if (idx % 4 === 0) {
      items.push({
        item_id: `pt-${idx + 1}-2`,
        item_name: "Phí mở thẻ hội viên và đo chỉ số cơ thể",
        quantity: 1,
        unit_price: vnd(200),
      });
    }
    const subtotal = items.reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const discountAmount = receiptType === "gia_han" ? vnd(200) : 0;
    const totalAmount = Math.max(0, subtotal - discountAmount);
    const status = idx < 3 ? "cho_xac_nhan" : idx % 31 === 0 ? "da_hoan" : "da_thu";
    const code = demoCode("PT", 7001 + idx, 4);

    return {
      _key: key,
      code,
      display_title: `${code} · ${String(member.full_name)}`,
      member_id: member._key,
      plan_id: plan._key,
      club: String(member.club),
      issued_at: workHoursIso(anchorDate, dayOffset, 8 + (idx % 11), (idx % 2) * 30),
      receipt_type: receiptType,
      payment_method: payMethods[idx % payMethods.length]!,
      items,
      subtotal,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      status,
      notes: discountAmount > 0 ? "Áp dụng ưu đãi hội viên gia hạn đúng hạn." : "Đã kích hoạt quyền vào cửa trên thẻ hội viên.",
    };
  });

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-pt-1",
      status: "warning",
      title: "18 hội viên sắp hết hạn gói tập trong 14 ngày tới",
      body: "Bộ phận tư vấn ưu tiên gọi điện chăm sóc nhóm sắp hết hạn trong 7 ngày đầu tiên.",
      href: "/demo/phong-tap/hoi-vien-sap-het-han",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 30),
    },
    {
      id: "notif-pt-2",
      status: "info",
      title: "3 phiếu thu chuyển khoản đang chờ xác nhận",
      body: "Đối chiếu giao dịch ngân hàng để kích hoạt đầy đủ quyền lợi hội viên.",
      href: "/demo/phong-tap/phieu-thu?tab=cho-xac-nhan",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 10, 0),
    },
    {
      id: "notif-pt-3",
      status: "success",
      title: "Tỉ lệ tham gia lớp tập nhóm tuần này vượt 85%",
      body: "Các lớp Pilates buổi tối đã đủ chỗ, xem xét mở thêm ca bổ sung thứ Sáu.",
      href: "/demo/phong-tap/lop-tap",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 19, 15),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "hoi-vien": [
      {
        id: "sv-pt-1",
        name: "Hội viên kèm riêng sắp hết hạn",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "sap-het-han",
          filters: { plan_category: "kem_rieng" },
        },
      },
    ],
  };

  return {
    records: {
      "hoi-vien": members,
      "goi-tap": plans,
      "lop-tap": groupClasses,
      "huan-luyen-vien": trainers,
      "phieu-thu": receipts,
    },
    notifications,
    savedViews,
    customForms: {
      "hoi-vien-sap-het-han/ke-hoach-cham-soc-gia-han": {
        owner_name: "Vũ Bảo Châu",
        renewal_offer: "tang_14_ngay",
        contact_channel: "goi_dien",
        include_free_inbody: true,
        campaign_note: "Ưu tiên liên hệ hội viên có trên 10 buổi tập trong tháng này và mời đo lại chỉ số cơ thể miễn phí.",
      },
    },
  };
}
