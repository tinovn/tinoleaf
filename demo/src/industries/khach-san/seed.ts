// Deterministic seed generator for `khach-san` (Khách sạn).
// Guarantees: every booking has check_out_date > check_in_date, nights = diffDays >= 1,
// extra_service_total equals exact sum of linked extra services, total_amount = nights * nightly_rate + extra_service_total,
// evenly distributed 95-day check-in history (realistic period deltas, no end-day spike), chronological today turnovers,
// weighted room-type distribution, and every foreign key exists.
import type { PanelNotificationItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoPerson,
  demoPhone,
  diffDays,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";
import { ROOM_TYPES } from "./shared";

const NATIONALITIES = ["Việt Nam", "Nhật Bản", "Hàn Quốc", "Singapore", "Úc", "Pháp"] as const;
const GUEST_PREFS = ["Tầng cao yên tĩnh", "Gối mềm", "Không hút thuốc", "Nhận phòng sớm", "Trả phòng muộn"] as const;
const ROOM_AMENITIES = ["ban_cong", "bon_tam", "ban_lam_viec", "may_pha_ca_phe", "giuong_phu"] as const;
const CLEANING_STAFF = [
  "Nguyễn Thị Hoa",
  "Trần Thị Mai",
  "Lê Thị Hạnh",
  "Phạm Thị Oanh",
  "Vũ Thị Tuyết",
  "Đặng Thị Bình",
] as const;

// Weighted room distribution across 30 rooms: 12 tiêu chuẩn, 9 cao cấp, 6 gia đình, 3 hạng sang
const ROOM_TYPE_DISTRIBUTION = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  1, 1, 1, 1, 1, 1, 1, 1, 1,
  2, 2, 2, 2, 2, 2,
  3, 3, 3,
] as const;

const EXTRA_SERVICE_TEMPLATES: ReadonlyArray<{
  readonly category: string;
  readonly name: string;
  readonly priceK: number;
}> = [
  { category: "am_thuc", name: "Bữa sáng phục vụ tại phòng", priceK: 280 },
  { category: "am_thuc", name: "Khay trà chiều và bánh ngọt", priceK: 360 },
  { category: "giat_ui", name: "Giặt ủi nhanh giao trong 4 giờ", priceK: 190 },
  { category: "giat_ui", name: "Ủi hơi bộ trang phục công sở", priceK: 140 },
  { category: "dua_don", name: "Xe riêng đón tiễn sân bay một chiều", priceK: 550 },
  { category: "thu_gian", name: "Liệu trình thư giãn toàn thân 60 phút", priceK: 680 },
  { category: "tham_quan", name: "Đặt tour tham quan vịnh nửa ngày", priceK: 750 },
];

export function seedKhachSan({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-khach-san-v2");

  // 1. Rooms (`phong`, 30 records across 5 floors and 2 buildings)
  const rooms: DemoStoredRecord[] = Array.from({ length: 30 }, (_, idx) => {
    const key = String(idx + 1);
    const floor = 2 + Math.floor(idx / 6);
    const unit = (idx % 6) + 1;
    const roomNo = `${floor}0${unit}`;
    const building = idx % 2 === 0 ? "toa-bien" : "toa-vuon";
    const rt = ROOM_TYPES[ROOM_TYPE_DISTRIBUTION[idx]!]!;
    const hkStatuses = ["sach_se", "sach_se", "cho_don", "dang_don", "sach_se", "bao_tri"] as const;
    const occStatuses = ["trong", "co_khach", "co_khach", "giu_cho", "trong"] as const;

    return {
      _key: key,
      _order: idx + 1,
      code: `P.${roomNo}`,
      name: `Phòng ${roomNo} - ${rt.label}`,
      building,
      floor,
      room_type: rt.value,
      max_guests: rt.maxGuests,
      nightly_rate: vnd(rt.rateK),
      housekeeping_status: hkStatuses[idx % hkStatuses.length]!,
      occupancy_status: occStatuses[idx % occStatuses.length]!,
      amenities: rng.pickMany(ROOM_AMENITIES, rng.int(2, 4)),
      notes: building === "toa-bien" ? "Cửa kính lớn đón gió biển tự nhiên." : "Cạnh lối đi ra khu vườn và hồ bơi.",
    };
  });

  // 2. Guests (`khach-luu-tru`, 64 records)
  const tiers = ["moi", "than_thiet", "bac", "vang"] as const;
  const guests: DemoStoredRecord[] = Array.from({ length: 64 }, (_, idx) => {
    const key = String(idx + 1);
    const person = demoPerson(rng, 400 + idx);
    const code = demoCode("KH", 3001 + idx, 4);
    return {
      _key: key,
      code,
      display_title: `${code} · ${person.fullName}`,
      full_name: person.fullName,
      phone: demoPhone(400 + idx),
      email: person.email,
      nationality: NATIONALITIES[idx % NATIONALITIES.length]!,
      address: person.address,
      loyalty_tier: tiers[idx % tiers.length]!,
      total_stays: 1,
      preferences: rng.pickMany(GUEST_PREFS, rng.int(1, 2)),
      building: idx % 2 === 0 ? "toa-bien" : "toa-vuon",
      notes: idx % 5 === 0 ? "Khách thường xuyên đi công tác, cần xuất hoá đơn công ty khi trả phòng." : "",
    };
  });

  // 3. Bookings (`dat-phong`, 96 active + 2 soft-deleted = 98 records)
  // Chronological today turnovers first (4 check-outs morning -> 4 check-ins afternoon),
  // then 10 upcoming, then 78 evenly spread over -1..-94 days so 30d vs prev 30d delta is ~+10%..+16% with NO spike on anchorDate!
  const sources = ["truc_tiep", "dien_thoai", "trang_chu", "doi_tac"] as const;
  const bookings: DemoStoredRecord[] = Array.from({ length: 98 }, (_, idx) => {
    const key = String(idx + 1);
    const isTrashed = idx >= 96;
    const room = rooms[(idx * 7) % rooms.length]!;
    const guest = guests[(idx * 3) % guests.length]!;
    const code = demoCode("DP", 6001 + idx, 4);

    let checkInDate: string;
    let checkOutDate: string;
    let status: string;

    if (idx < 4) {
      // Check-out today: early ones already checked out, midday still checking out
      const stay = 2 + (idx % 2);
      checkInDate = addDays(anchorDate, -stay);
      checkOutDate = anchorDate;
      status = idx < 2 ? "da_tra_phong" : "dang_o";
    } else if (idx < 8) {
      // Check-in today (only 4 check-ins today -> matches normal daily volume, no spike!)
      const stay = 1 + (idx % 3);
      checkInDate = anchorDate;
      checkOutDate = addDays(anchorDate, stay);
      status = idx < 6 ? "dang_o" : "da_dat";
    } else if (idx < 18) {
      // Upcoming reservations (+1..+15 days)
      const startIn = 1 + ((idx - 8) * 3) % 15;
      const stay = 2 + (idx % 3);
      checkInDate = addDays(anchorDate, startIn);
      checkOutDate = addDays(checkInDate, stay);
      status = "da_dat";
    } else {
      // Past 94 days starting at day -5 so the last 5-day bucket (which already includes the 8 today turnovers) stays balanced with no spike!
      const pastIdx = idx - 18;
      const startAgo = 5 + Math.floor((pastIdx * 89) / 80);
      const stay = 2 + (pastIdx % 2);
      checkInDate = addDays(anchorDate, -startAgo);
      checkOutDate = addDays(checkInDate, stay);
      if (checkOutDate > anchorDate) {
        status = "dang_o";
      } else {
        status = pastIdx % 21 === 0 ? "da_huy" : "da_tra_phong";
      }
    }

    const actualNights = Math.max(1, diffDays(checkInDate, checkOutDate));
    const nightlyRate = Number(room.nightly_rate ?? vnd(1500));
    const roomCharge = actualNights * nightlyRate;
    const depositPaid = status === "da_huy" ? 0 : Math.round((roomCharge * 0.3) / 100_000) * 100_000;

    return {
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code,
      display_title: `${code} · ${String(guest.full_name)}`,
      guest_id: guest._key,
      room_id: room._key,
      building: String(room.building),
      room_type: String(room.room_type),
      check_in_date: checkInDate,
      check_out_date: checkOutDate,
      nights: actualNights,
      adults: Math.min(Number(room.max_guests ?? 2), 1 + (idx % 3)),
      nightly_rate: nightlyRate,
      extra_service_total: 0,
      total_amount: roomCharge,
      deposit_paid: depositPaid,
      source: sources[idx % sources.length]!,
      status,
      special_notes:
        idx % 4 === 0
          ? "Yêu cầu chuẩn bị thêm một bộ khăn tắm và nước ấm khi nhận phòng."
          : "Không có yêu cầu đặc biệt.",
    };
  });

  // 4. Extra Services (`dich-vu-them`, 64 records linked to non-cancelled bookings; booking #1 has service #1)
  const validBookings = bookings.filter((b) => !b._trashed && b.status !== "da_huy");
  const extraServices: DemoStoredRecord[] = Array.from({ length: 64 }, (_, idx) => {
    const key = String(idx + 1);
    const booking = validBookings[idx % validBookings.length]!;
    const tpl = EXTRA_SERVICE_TEMPLATES[idx % EXTRA_SERVICE_TEMPLATES.length]!;
    const qty = 1 + (idx % 2);
    const unitPrice = vnd(tpl.priceK);
    const total = qty * unitPrice;
    const status =
      booking.status === "da_tra_phong"
        ? "da_tinh_vao_phong"
        : idx < 5
          ? "cho_phuc_vu"
          : idx % 2 === 0
            ? "da_tinh_vao_phong"
            : "da_phuc_vu";

    return {
      _key: key,
      code: demoCode("DV", 7001 + idx, 4),
      booking_id: booking._key,
      room_id: String(booking.room_id),
      building: String(booking.building),
      service_category: tpl.category,
      service_name: tpl.name,
      quantity: qty,
      unit_price: unitPrice,
      total_amount: total,
      used_at: workHoursIso(String(booking.check_in_date), 0, 9 + (idx % 9), (idx % 2) * 30),
      status,
      notes: "Phục vụ theo yêu cầu trực tiếp từ khách lưu trú.",
    };
  });

  const extraByBooking = new Map<string, number>();
  for (const svc of extraServices) {
    if (svc.status === "da_tinh_vao_phong" || svc.status === "da_phuc_vu") {
      const bid = String(svc.booking_id);
      extraByBooking.set(bid, (extraByBooking.get(bid) ?? 0) + Number(svc.total_amount ?? 0));
    }
  }
  for (const bk of bookings) {
    const extra = extraByBooking.get(bk._key) ?? 0;
    bk.extra_service_total = extra;
    bk.total_amount = Number(bk.nights ?? 1) * Number(bk.nightly_rate ?? 0) + extra;
  }

  const stayCounts = new Map<string, number>();
  for (const bk of bookings) {
    if (!bk._trashed && bk.status !== "da_huy") {
      const gid = String(bk.guest_id);
      stayCounts.set(gid, (stayCounts.get(gid) ?? 0) + 1);
    }
  }
  for (const g of guests) {
    g.total_stays = Math.max(1, stayCounts.get(g._key) ?? 1);
  }

  // 5. Housekeeping tasks (`don-phong`, 42 records, including 8 chronological today tasks)
  const taskTypes = ["don_tra_phong", "don_hang_ngay", "chuan_bi_khach_den", "kiem_tra_ky_thuat"] as const;
  const hkCheckItems = ["ga_goi", "phong_tam", "nuoc_tra", "dieu_hoa"] as const;
  const todayHkSchedule: ReadonlyArray<{ readonly h: number; readonly status: string }> = [
    { h: 9, status: "hoan_tat" },
    { h: 10, status: "hoan_tat" },
    { h: 11, status: "cho_kiem_tra" },
    { h: 11, status: "cho_kiem_tra" },
    { h: 12, status: "dang_don" },
    { h: 13, status: "dang_don" },
    { h: 14, status: "cho_don" },
    { h: 15, status: "cho_don" },
  ];
  const cleaningTasks: DemoStoredRecord[] = Array.from({ length: 42 }, (_, idx) => {
    const key = String(idx + 1);
    const room = rooms[idx % rooms.length]!;
    const isToday = idx < todayHkSchedule.length;
    const dayOffset = isToday ? 0 : -(1 + Math.floor(((idx - todayHkSchedule.length) * 28) / (42 - todayHkSchedule.length)));
    const status = isToday ? todayHkSchedule[idx]!.status : "hoan_tat";
    const hour = isToday ? todayHkSchedule[idx]!.h : 9 + (idx % 7);
    return {
      _key: key,
      code: demoCode("HK", 9001 + idx, 4),
      room_id: room._key,
      building: String(room.building),
      task_type: taskTypes[idx % taskTypes.length]!,
      staff_name: CLEANING_STAFF[idx % CLEANING_STAFF.length]!,
      priority: idx % 4 === 0 ? "gap" : "thuong",
      scheduled_at: workHoursIso(anchorDate, dayOffset, hour, (idx % 2) * 30),
      status,
      checklist: status === "hoan_tat" ? [...hkCheckItems] : rng.pickMany(hkCheckItems, 2),
      notes: idx % 4 === 0 ? "Khách đoàn nhận phòng lúc 14:00, cần hoàn thiện trước 13:15." : "Thực hiện theo quy trình buồng phòng chuẩn.",
    };
  });

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-ks-1",
      status: "info",
      title: "4 lượt nhận phòng và 4 lượt trả phòng hôm nay",
      body: "Kiểm tra danh sách nhận trả phòng để phối hợp sớm giữa tiền sảnh và bộ phận buồng phòng.",
      href: "/demo/khach-san/nhan-tra-phong-hom-nay",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 20),
    },
    {
      id: "notif-ks-2",
      status: "warning",
      title: "2 phòng đang chờ giám sát buồng phòng duyệt sạch",
      body: "Duyệt nhanh trạng thái phòng đạt chuẩn để lễ tân giao chìa khoá đúng giờ cho khách đến sớm.",
      href: "/demo/khach-san/don-phong?tab=cho-xu-ly",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 10, 5),
    },
    {
      id: "notif-ks-3",
      status: "success",
      title: "Đã đối soát xong doanh thu dịch vụ thêm hôm qua",
      body: "Tất cả phiếu giặt ủi và đưa đón sân bay đã được cộng chính xác vào hoá đơn phòng.",
      href: "/demo/khach-san/dich-vu-them",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 21, 30),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "dat-phong": [
      {
        id: "sv-ks-1",
        name: "Phòng hạng sang đang lưu trú",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "dang-luu-tru",
          filters: { room_type: "hang_sang" },
        },
      },
    ],
  };

  return {
    records: {
      "dat-phong": bookings,
      phong: rooms,
      "khach-luu-tru": guests,
      "dich-vu-them": extraServices,
      "don-phong": cleaningTasks,
    },
    notifications,
    savedViews,
    customForms: {
      "nhan-tra-phong-hom-nay/ghi-chu-tien-sanh": {
        front_desk_lead: "Đặng Minh Khôi",
        duty_shift: "sang",
        vip_rooms_inspected: true,
        front_desk_note: "Phòng 404 đón gia đình có trẻ nhỏ lúc 14:00, đã bố trí sẵn giường phụ và hoa quả chào mừng.",
      },
    },
  };
}
