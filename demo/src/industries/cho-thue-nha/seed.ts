// Deterministic seed generator for `cho-thue-nha` (Cho thuê căn hộ).
// Guarantees internal consistency:
// - Building `total_units`, `occupied_units`, and `occupancy_rate` match exact apartment rows.
// - Contract `end_date > start_date`, `building_id` matches apartment's building, `deposit_amount = monthly_rent * deposit_months`.
// - Monthly invoice `electricity_fee = electricity_kwh * 3500`, `water_fee = water_m3 * 18000`,
//   and `total_amount = rent_amount + electricity_fee + water_fee + service_fee`.
import type { PanelNotificationItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoAddress,
  demoCode,
  demoPerson,
  demoPhone,
  roundVnd,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";
import { ELECTRICITY_UNIT_PRICE, WATER_UNIT_PRICE } from "./constants";

const BUILDING_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly blockCode: string;
  readonly zone: string;
  readonly floors: number;
  readonly serviceFeeK: number;
}> = [
  { name: "Toà nhà Lam Sơn", blockCode: "LS", zone: "khu-trung-tam", floors: 7, serviceFeeK: 350 },
  { name: "Khu căn hộ Bình An", blockCode: "BA", zone: "khu-trung-tam", floors: 8, serviceFeeK: 400 },
  { name: "Toà nhà Hải Vân", blockCode: "HV", zone: "khu-trung-tam", floors: 6, serviceFeeK: 320 },
  { name: "Khu lưu trú Minh Nhật", blockCode: "MN", zone: "khu-trung-tam", floors: 7, serviceFeeK: 380 },
  { name: "Toà nhà Phương Nam", blockCode: "PN", zone: "khu-phia-dong", floors: 9, serviceFeeK: 300 },
  { name: "Khu căn hộ Trường Xuân", blockCode: "TX", zone: "khu-phia-dong", floors: 8, serviceFeeK: 280 },
  { name: "Toà nhà Đông Á Mới", blockCode: "DA", zone: "khu-phia-dong", floors: 6, serviceFeeK: 260 },
  { name: "Khu căn hộ Thuận Phát", blockCode: "TP", zone: "khu-phia-dong", floors: 7, serviceFeeK: 310 },
];

const UNIT_TYPES = [
  { type: "studio", areaRange: [26, 34] as const, rentKRange: [5_500, 7_800] as const },
  { type: "mot_phong_ngu", areaRange: [38, 48] as const, rentKRange: [7_800, 10_800] as const },
  { type: "hai_phong_ngu", areaRange: [56, 70] as const, rentKRange: [11_000, 15_500] as const },
  { type: "can_goc", areaRange: [62, 78] as const, rentKRange: [12_500, 17_500] as const },
] as const;

export function seedChoThueNha({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-cho-thue-nha-v1");

  // 1. Buildings (`toa-nha`, 8 records, reorderable)
  const buildings: DemoStoredRecord[] = BUILDING_TEMPLATES.map((tpl, idx) => {
    const manager = demoPerson(rng, 100 + idx);
    return {
      _key: String(idx + 1),
      _order: idx + 1,
      code: demoCode("TN", idx + 1, 2),
      name: tpl.name,
      zone: tpl.zone,
      address: demoAddress(rng),
      floors: tpl.floors,
      total_units: 0,
      occupied_units: 0,
      occupancy_rate: 0,
      service_fee: vnd(tpl.serviceFeeK),
      manager_name: manager.fullName,
      manager_phone: demoPhone(100 + idx),
      active: true,
      thumbnail: `/demo/media/service-${(idx % 2) + 1}.svg`,
      notes: `Hệ thống khoá từ thang máy, khu để xe tầng hầm và vệ sinh hành lang hằng ngày.`,
    };
  });

  // 2. Apartments (`can-ho`, 80 records — 10 per building)
  const apartments: DemoStoredRecord[] = [];
  for (let bIdx = 0; bIdx < buildings.length; bIdx++) {
    const bld = buildings[bIdx]!;
    const tpl = BUILDING_TEMPLATES[bIdx]!;
    for (let u = 0; u < 10; u++) {
      const serial = bIdx * 10 + u + 1;
      const floor = 2 + Math.floor(u / 2);
      const roomSuffix = String(floor * 100 + ((u % 2) + 1));
      const spec = UNIT_TYPES[(bIdx + u) % UNIT_TYPES.length]!;
      const areaSqm = rng.int(spec.areaRange[0], spec.areaRange[1]);
      const monthlyRent = roundVnd(vnd(rng.int(spec.rentKRange[0], spec.rentKRange[1])), 500_000);
      apartments.push({
        _key: String(serial),
        code: `${tpl.blockCode}-${roomSuffix}`,
        name: `Căn hộ ${tpl.blockCode} ${roomSuffix}`,
        building_id: bld._key,
        zone: String(bld.zone),
        floor,
        unit_type: spec.type,
        area_sqm: areaSqm,
        monthly_rent: monthlyRent,
        furnished: u % 5 !== 0,
        status: "con_trong",
        notes: u % 3 === 0 ? "Ban công hướng sáng, đã trang bị máy lạnh và máy nước nóng." : "Nội thất cơ bản đầy đủ, sẵn sàng dọn vào.",
      });
    }
  }

  // 3. Tenants (`khach-thue`, 74 records)
  const tenants: DemoStoredRecord[] = Array.from({ length: 74 }, (_, idx) => {
    const person = demoPerson(rng, 300 + idx);
    const zone = idx % 2 === 0 ? "khu-trung-tam" : "khu-phia-dong";
    const moveInDate = addDays(anchorDate, -rng.int(20, 520));
    const status = idx < 64 ? "dang_luu_tru" : idx < 68 ? "sap_chuyen_vao" : "da_tra_phong";
    return {
      _key: String(idx + 1),
      code: demoCode("KT", 1001 + idx, 4),
      full_name: person.fullName,
      phone: demoPhone(300 + idx),
      email: person.email,
      zone,
      move_in_date: moveInDate,
      occupants: rng.int(1, 3),
      has_parking: rng.chance(0.75),
      status,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      emergency_contact: demoPhone(600 + idx),
      notes: idx % 4 === 0 ? "Ưu tiên nhận thông báo hoá đơn qua thư điện tử vào ngày mùng 1 hằng tháng." : "",
    };
  });

  // 4. Lease contracts (`hop-dong-thue`, 72 active + 2 soft-deleted = 74 records)
  // - First 64 contracts occupy apartments 1..64 (14 of them expiring within 5..28 days -> `sap_het_han`,
  //   10 marked `da_gia_han`, 40 marked `dang_hieu_luc`).
  // - Next 8 contracts (65..72) are historical `da_thanh_ly` on various apartments.
  // - Remaining apartments 65..80 are vacant (`con_trong`) or under maintenance (`bao_tri`).
  const leases: DemoStoredRecord[] = [];
  for (let i = 0; i < 74; i++) {
    const key = String(i + 1);
    const isTrashed = i >= 72;
    const isActiveLease = i < 64;
    const apt = isActiveLease ? apartments[i]! : apartments[(i * 3) % 64]!;
    const tenant = tenants[i % tenants.length]!;
    const depositMonths = i % 3 === 0 ? 2 : 1;
    const monthlyRent = Number(apt.monthly_rent ?? vnd(8_000));
    const depositAmount = monthlyRent * depositMonths;

    let startDate: string;
    let endDate: string;
    let status: string;

    if (i < 14) {
      // Expiring soon: end_date in [anchorDate + 4, anchorDate + 28]
      const daysLeft = 4 + i * 2;
      endDate = addDays(anchorDate, Math.min(29, daysLeft));
      startDate = addDays(endDate, -365);
      status = "sap_het_han";
    } else if (i < 24) {
      // Recently renewed
      startDate = addDays(anchorDate, -rng.int(15, 90));
      endDate = addDays(startDate, 365);
      status = "da_gia_han";
    } else if (i < 64) {
      // Ongoing healthy contracts (end_date in 40..330 days)
      const daysLeft = rng.int(40, 320);
      endDate = addDays(anchorDate, daysLeft);
      startDate = addDays(endDate, i % 4 === 0 ? -180 : -365);
      status = "dang_hieu_luc";
    } else {
      // Terminated historical contracts (end_date in the past, always > start_date)
      endDate = addDays(anchorDate, -rng.int(10, 90));
      startDate = addDays(endDate, -180);
      status = "da_thanh_ly";
    }

    if (isActiveLease && !isTrashed) {
      apt.status = "dang_thue";
      tenant.zone = String(apt.zone);
    }

    const leaseCode = demoCode("HDT", 2001 + i, 4);
    leases.push({
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: leaseCode,
      display_title: `${leaseCode} · ${String(apt.name)}`,
      building_id: String(apt.building_id),
      apartment_id: apt._key,
      tenant_id: tenant._key,
      zone: String(apt.zone),
      start_date: startDate,
      end_date: endDate,
      deposit_months: depositMonths,
      monthly_rent: monthlyRent,
      deposit_amount: depositAmount,
      payment_day: (i % 5) + 1,
      status,
      renewal_note:
        status === "sap_het_han"
          ? "Cần liên hệ khách thuê xác nhận nhu cầu gia hạn trước ngày hết hạn 15 ngày."
          : status === "da_gia_han"
            ? "Đã ký phụ lục gia hạn thêm 12 tháng giữ nguyên tiền cọc."
            : "",
    });
  }

  // Mark 4 vacant apartments as under maintenance so all 3 apartment statuses are represented.
  for (let idx = 76; idx < 80; idx++) {
    apartments[idx]!.status = "bao_tri";
    apartments[idx]!.notes = "Đang bảo dưỡng hệ thống điều hoà và sơn dặm lại tường trước khi bàn giao.";
  }

  // Synchronize building unit counts & occupancy rates.
  for (const bld of buildings) {
    const bUnits = apartments.filter((a) => a.building_id === bld._key);
    const occupied = bUnits.filter((a) => a.status === "dang_thue").length;
    bld.total_units = bUnits.length;
    bld.occupied_units = occupied;
    bld.occupancy_rate = bUnits.length > 0 ? Math.round((occupied / bUnits.length) * 100) : 0;
  }

  // 5. Monthly invoices (`hoa-don-thang`, 144 records across 3 billing cycles of 48 active leases covering 95+ days)
  const cycleAnchors = [anchorDate, addDays(anchorDate, -30), addDays(anchorDate, -60)] as const;
  const invoices: DemoStoredRecord[] = [];

  for (let cycle = 0; cycle < 3; cycle++) {
    const baseAnchor = cycleAnchors[cycle]!;
    const billingMonth = baseAnchor.slice(0, 7);
    for (let j = 0; j < 48; j++) {
      const serial = cycle * 48 + j + 1;
      const lease = leases[j]!;
      const apt = apartments.find((a) => a._key === lease.apartment_id) ?? apartments[0]!;
      const bld = buildings.find((b) => b._key === lease.building_id) ?? buildings[0]!;
      const rentAmount = Number(lease.monthly_rent ?? vnd(8_000));
      const electricityKwh = rng.int(85, 290);
      const waterM3 = rng.int(6, 18);
      const electricityFee = electricityKwh * ELECTRICITY_UNIT_PRICE;
      const waterFee = waterM3 * WATER_UNIT_PRICE;
      const serviceFee = Number(bld.service_fee ?? vnd(300));
      const totalAmount = rentAmount + electricityFee + waterFee + serviceFee;

      // Spread payment dates across all 30 offsets (0..29) so no leading days drop to zero.
      const dayInCycle = Math.floor((j / 48) * 30);
      let issueDate = addDays(baseAnchor, -(dayInCycle + 2));
      let dueDate = addDays(issueDate, 5);

      let status: string;
      let paidDate: string | null;
      if (cycle === 2) {
        status = "da_thanh_toan";
        paidDate = addDays(baseAnchor, -dayInCycle);
      } else if (cycle === 1) {
        status = j % 8 === 0 ? "chua_thanh_toan" : "da_thanh_toan";
        paidDate = status === "da_thanh_toan" ? addDays(baseAnchor, -dayInCycle) : null;
      } else if (j % 12 === 3) {
        // Overdue: due_date MUST be strictly before anchorDate (Rule 12).
        status = "qua_han";
        paidDate = null;
        const overdueDays = 3 + (j % 10);
        dueDate = addDays(anchorDate, -overdueDays);
        issueDate = addDays(dueDate, -5);
      } else if (j % 12 === 9) {
        // Unpaid, not yet past due: due_date >= anchorDate.
        status = "chua_thanh_toan";
        paidDate = null;
        dueDate = addDays(anchorDate, 2 + (j % 5));
        issueDate = addDays(dueDate, -5);
      } else {
        status = "da_thanh_toan";
        paidDate = addDays(baseAnchor, -dayInCycle);
      }

      const invCode = demoCode("HD", 3000 + serial, 4);
      invoices.push({
        _key: String(serial),
        code: invCode,
        display_title: `${invCode} · ${String(apt.name)}`,
        billing_month: billingMonth,
        lease_id: lease._key,
        building_id: String(lease.building_id),
        apartment_id: String(lease.apartment_id),
        tenant_id: String(lease.tenant_id),
        zone: String(lease.zone),
        issue_date: issueDate,
        due_date: dueDate,
        paid_date: paidDate,
        rent_amount: rentAmount,
        electricity_kwh: electricityKwh,
        electricity_fee: electricityFee,
        water_m3: waterM3,
        water_fee: waterFee,
        service_fee: serviceFee,
        total_amount: totalAmount,
        status,
        note:
          status === "qua_han"
            ? "Đã gửi tin nhắc thanh toán lần hai tới khách thuê."
            : status === "da_thanh_toan"
              ? "Đã đối soát đủ tiền phòng, điện nước và phí quản lý."
              : "Chờ khách chuyển khoản trước hạn thanh toán.",
      });
    }
  }

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-ctn-1",
      status: "warning",
      title: "14 hợp đồng thuê sắp hết hạn trong 30 ngày tới",
      body: "Kiểm tra danh sách hợp đồng sắp hết hạn để chủ động trao đổi gia hạn với khách thuê.",
      href: "/demo/cho-thue-nha/hop-dong-sap-het-han",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 20),
    },
    {
      id: "notif-ctn-2",
      status: "danger",
      title: "6 hoá đơn hằng tháng đã quá hạn thanh toán",
      body: "Ban quản lý cần liên hệ xác nhận lịch thanh toán tiền phòng và điện nước kỳ hiện tại.",
      href: "/demo/cho-thue-nha/hoa-don-thang?tab=qua-han",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 30),
    },
    {
      id: "notif-ctn-3",
      status: "success",
      title: "Tỉ lệ lấp đầy toàn hệ thống đạt 80%",
      body: "Hiện còn 12 căn hộ trống sẵn sàng đón khách xem phòng và ký mới hợp đồng.",
      href: "/demo/cho-thue-nha/can-ho?tab=con-trong",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 16, 40),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "hop-dong-thue": [
      {
        id: "sv-ctn-1",
        name: "Hợp đồng sắp hết hạn cần ưu tiên gọi",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "sap-het-han",
        },
      },
    ],
  };

  return {
    records: {
      "hop-dong-thue": leases,
      "toa-nha": buildings,
      "can-ho": apartments,
      "khach-thue": tenants,
      "hoa-don-thang": invoices,
    },
    notifications,
    savedViews,
    customForms: {
      "hop-dong-sap-het-han/chinh-sach-gia-han": {
        coordinator_name: "Nguyễn Bảo Châu",
        remind_days_before: 30,
        default_extend_months: "12",
        auto_notify_enabled: true,
        renewal_message:
          "Kính gửi Quý khách thuê, hợp đồng căn hộ sắp đến hạn. Vui lòng phản hồi nhu cầu gia hạn để ban quản lý giữ nguyên chính sách hiện hành.",
      },
    },
  };
}
