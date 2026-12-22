// Deterministic seed generator for `van-chuyen` (Vận chuyển).
// Spreads 108 active shipments evenly over 95 days for realistic deltas (~+10%..+20%), chronological
// same-day statuses, promised_at > pickup_at, exact COD reconciliation arithmetic (net_payable = total_cod - total_fee),
// next_maintenance_date > last_maintenance_date, and zero real-looking Vietnamese license plates or personal IDs.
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

export const LOGISTICS_HUBS = [
  { value: "tram-hcm", label: "Trung tâm trung chuyển Thành phố Hồ Chí Minh", note: "Khu vực phía Nam" },
  { value: "tram-hn", label: "Trung tâm trung chuyển Hà Nội", note: "Khu vực phía Bắc" },
  { value: "tram-dn", label: "Trung tâm trung chuyển Đà Nẵng", note: "Khu vực miền Trung" },
] as const;

const ROUTE_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly origin: string;
  readonly destination: string;
  readonly distanceKm: number;
  readonly hours: number;
  readonly baseFeeK: number;
  readonly hub: string;
}> = [
  { name: "Nội thành Quận 1 — Quận 3 — Quận 10", origin: "Kho phân loại Thủ Đức", destination: "Khu trung tâm Thành phố Hồ Chí Minh", distanceKm: 18, hours: 3, baseFeeK: 420, hub: "tram-hcm" },
  { name: "Nội thành Quận 7 — Nhà Bè", origin: "Kho phân loại Thủ Đức", destination: "Khu Nam Thành phố Hồ Chí Minh", distanceKm: 24, hours: 4, baseFeeK: 480, hub: "tram-hcm" },
  { name: "Liên tỉnh Thành phố Hồ Chí Minh — Bình Dương", origin: "Thành phố Hồ Chí Minh", destination: "Thành phố Thủ Dầu Một", distanceKm: 42, hours: 6, baseFeeK: 760, hub: "tram-hcm" },
  { name: "Liên tỉnh Thành phố Hồ Chí Minh — Đồng Nai", origin: "Thành phố Hồ Chí Minh", destination: "Thành phố Biên Hoà", distanceKm: 38, hours: 6, baseFeeK: 720, hub: "tram-hcm" },
  { name: "Nội thành Cầu Giấy — Đống Đa — Ba Đình", origin: "Kho phân loại Long Biên", destination: "Khu trung tâm Hà Nội", distanceKm: 16, hours: 3, baseFeeK: 400, hub: "tram-hn" },
  { name: "Nội thành Hoàng Mai — Thanh Xuân", origin: "Kho phân loại Long Biên", destination: "Khu Nam Hà Nội", distanceKm: 22, hours: 4, baseFeeK: 460, hub: "tram-hn" },
  { name: "Liên tỉnh Hà Nội — Bắc Ninh", origin: "Thành phố Hà Nội", destination: "Thành phố Bắc Ninh", distanceKm: 45, hours: 6, baseFeeK: 820, hub: "tram-hn" },
  { name: "Liên tỉnh Hà Nội — Hải Phòng", origin: "Thành phố Hà Nội", destination: "Thành phố Hải Phòng", distanceKm: 112, hours: 10, baseFeeK: 1350, hub: "tram-hn" },
  { name: "Nội thành Hải Châu — Sơn Trà", origin: "Kho phân loại Liên Chiểu", destination: "Trung tâm Đà Nẵng", distanceKm: 19, hours: 3, baseFeeK: 390, hub: "tram-dn" },
  { name: "Liên tỉnh Đà Nẵng — Quảng Nam", origin: "Thành phố Đà Nẵng", destination: "Thành phố Hội An", distanceKm: 34, hours: 5, baseFeeK: 680, hub: "tram-dn" },
];

const VEHICLE_SPECS: ReadonlyArray<{
  readonly type: string;
  readonly payloadKg: number;
}> = [
  { type: "xe_van_noi_thanh", payloadKg: 750 },
  { type: "xe_tai_nhe", payloadKg: 1500 },
  { type: "xe_tai_trung", payloadKg: 3500 },
  { type: "xe_tai_thung", payloadKg: 8000 },
];

const LICENSE_CLASSES = ["hang_b2", "hang_c", "hang_fc"] as const;
const FAILURE_REASONS = [
  "Người nhận không nghe máy sau ba lần liên hệ, hẹn giao lại ca sau.",
  "Địa chỉ giao hàng ngoài giờ hành chính, văn phòng đã đóng cửa.",
  "Người nhận đề nghị dời lịch giao sang ngày làm việc kế tiếp.",
] as const;

// Chronological same-day shipment slots: early delivered -> midday in-transit -> afternoon waiting pickup.
// Matches normal daily cadence (~2-3 consolidated freight trips/day) so the last chart bar never spikes.
const TODAY_SHIPMENT_SLOTS: ReadonlyArray<{ readonly hour: number; readonly minute: number; readonly status: string }> = [
  { hour: 8, minute: 15, status: "da_giao" },
  { hour: 10, minute: 30, status: "dang_giao" },
  { hour: 14, minute: 45, status: "cho_lay_hang" },
];

export function seedVanChuyen({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-van-chuyen-v2");

  // 1. Routes (`tuyen`, 10 records, reorderable)
  const routes: DemoStoredRecord[] = ROUTE_TEMPLATES.map((tpl, idx) => {
    const code = demoCode("TUY", idx + 1, 2);
    return {
      _key: String(idx + 1),
      _order: idx + 1,
      code,
      name: tpl.name,
      display_title: `${code} · ${tpl.name}`,
      origin_area: tpl.origin,
      destination_area: tpl.destination,
      distance_km: tpl.distanceKm,
      estimated_hours: tpl.hours,
      base_fee: vnd(tpl.baseFeeK),
      hub: tpl.hub,
      active: idx !== 9,
      notes: `Khung giờ xuất bến cố định 08:00 và 13:30 hằng ngày từ ${tpl.origin}.`,
    };
  });

  // 2. Vehicles (`xe`, 8 active commercial trucks/vans — strictly synthetic fleet codes, NO Vietnamese plates)
  const vehicles: DemoStoredRecord[] = Array.from({ length: 8 }, (_, idx) => {
    const spec = VEHICLE_SPECS[idx % VEHICLE_SPECS.length]!;
    const hub = LOGISTICS_HUBS[idx % LOGISTICS_HUBS.length]!.value;
    const lastMaint = addDays(anchorDate, -rng.int(15, 75));
    const nextMaint = addDays(lastMaint, 90);
    const status = idx === 6 ? "bao_tri" : idx === 7 ? "du_phong" : "hoat_dong";
    const code = demoCode("XE", idx + 1, 3);
    const fleetTag = demoCode("DOI-XE", 101 + idx, 3);
    return {
      _key: String(idx + 1),
      code,
      fleet_tag: fleetTag,
      display_title: `${code} · ${fleetTag}`,
      vehicle_type: spec.type,
      payload_kg: spec.payloadKg,
      hub,
      odometer_km: 18_500 + idx * 4_200,
      last_maintenance_date: lastMaint,
      next_maintenance_date: nextMaint,
      status,
      notes:
        status === "bao_tri"
          ? "Đang kiểm tra hệ thống phanh và thay dầu định kỳ tại xưởng."
          : "Kiểm tra an toàn lốp và thùng hàng trước mỗi ca chạy tuyến.",
    };
  });

  // 3. Drivers (`tai-xe`, 10 records, avatar image)
  const drivers: DemoStoredRecord[] = Array.from({ length: 10 }, (_, idx) => {
    const person = demoPerson(rng, 800 + idx);
    const route = routes[idx % routes.length]!;
    const hub = String(route.hub);
    const hubVehicles = vehicles.filter((v) => v.hub === hub && v.status === "hoat_dong");
    const vehicle = hubVehicles[idx % hubVehicles.length] ?? vehicles[idx % vehicles.length]!;
    const status = idx === 9 ? "tam_nghi" : idx % 3 === 0 ? "dang_chay_tuyen" : "san_sang";
    const code = demoCode("TX", idx + 1, 3);
    return {
      _key: String(idx + 1),
      code,
      full_name: person.fullName,
      display_title: `${code} · ${person.fullName}`,
      phone: demoPhone(800 + idx),
      email: demoEmail(`tai.xe.${person.fullName}`, idx + 1),
      license_class: LICENSE_CLASSES[idx % LICENSE_CLASSES.length]!,
      route_id: route._key,
      vehicle_id: vehicle._key,
      hub,
      status,
      completed_deliveries: 0,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      notes: `Phụ trách tuyến ${String(route.name)}, thông thạo khung giờ giao nhận hành chính.`,
    };
  });

  // 4. Shipments (`van-don`, 115 active + 3 soft-deleted = 118 consolidated freight shipments over 95 days)
  // Current 30d (0..-29): 3 today + 40 prior = 43; Previous 30d (-30..-59): 38 (~+13% growth); Earlier 35d: 34.
  const dayOffsets: number[] = [];
  for (let k = 0; k < TODAY_SHIPMENT_SLOTS.length; k++) dayOffsets.push(0);
  for (let k = 0; k < 40; k++) {
    dayOffsets.push(-Math.min(29, Math.max(1, Math.round(((k + 0.5) * 29) / 40))));
  }
  for (let k = 0; k < 38; k++) {
    dayOffsets.push(-(30 + Math.min(29, Math.floor((k * 30) / 38))));
  }
  for (let k = 0; k < 34; k++) {
    dayOffsets.push(-(60 + Math.min(34, Math.floor((k * 35) / 34))));
  }
  dayOffsets.push(-16, -41, -63); // 3 trashed

  const shipments: DemoStoredRecord[] = [];
  for (let i = 0; i < dayOffsets.length; i++) {
    const isTrashed = i >= 115;
    const dayOffset = dayOffsets[i]!;
    const todaySlot = i < TODAY_SHIPMENT_SLOTS.length ? TODAY_SHIPMENT_SLOTS[i] : undefined;
    const route = routes[i % routes.length]!;
    const routeDrivers = drivers.filter((d) => d.route_id === route._key);
    const driver = routeDrivers[i % routeDrivers.length] ?? drivers[i % drivers.length]!;
    const recipient = demoPerson(rng, 900 + i);
    const senderOrg = demoOrganization(i);

    const pickupHour = todaySlot ? todaySlot.hour : 8 + (i % 5);
    const pickupAt = todaySlot
      ? workHoursIso(anchorDate, 0, todaySlot.hour, todaySlot.minute)
      : randomWorkHoursIso(rng, anchorDate, dayOffset);
    const promisedAt = workHoursIso(anchorDate, dayOffset + (Number(route.distance_km) > 40 ? 2 : 1), 17, 0);

    let status: string;
    if (todaySlot) {
      status = todaySlot.status;
    } else if (i % 16 === 0) {
      status = "giao_that_bai";
    } else if (i % 29 === 0) {
      status = "hoan_hang";
    } else if (dayOffset >= -2 && i % 4 === 0) {
      status = "dang_giao";
    } else {
      status = "da_giao";
    }

    const deliveredAt =
      status === "da_giao"
        ? workHoursIso(anchorDate, dayOffset, Math.min(17, pickupHour + 2), 45)
        : null;

    const weightKg = Number((35 + (i % 16) * 18.5).toFixed(1));
    const shippingFee = Number(route.base_fee) + Math.round(weightKg * 4.5) * 1_000;
    const hasCod = i === 0 || i % 5 !== 0; // Ensure #1 always has COD so it links to a reconciliation batch
    const codAmount = hasCod ? vnd(2_800 + (i % 12) * 850) : 0;
    const codSettled = status === "da_giao" && codAmount > 0 && dayOffset < -3;
    const code = demoCode("VD", 5001 + i, 4);

    shipments.push({
      _key: String(i + 1),
      ...(isTrashed ? { _trashed: true } : {}),
      code,
      display_title: `${code} · ${recipient.fullName}`,
      sender_name: senderOrg,
      recipient_name: recipient.fullName,
      recipient_phone: demoPhone(900 + i),
      recipient_address: recipient.address,
      route_id: route._key,
      driver_id: driver._key,
      vehicle_id: String(driver.vehicle_id),
      hub: String(route.hub),
      weight_kg: weightKg,
      shipping_fee: shippingFee,
      cod_amount: codAmount,
      cod_settled: codSettled,
      reconciliation_ids: [],
      pickup_at: pickupAt,
      promised_at: promisedAt,
      delivered_at: deliveredAt,
      status,
      failure_reason:
        status === "giao_that_bai" || status === "hoan_hang"
          ? FAILURE_REASONS[i % FAILURE_REASONS.length]!
          : "",
      notes: hasCod ? "Kiểm đếm đúng số tiền thu hộ trước khi ký nhận bàn giao." : "Đơn đã thanh toán trước cước phí.",
    });
  }

  // Reconcile driver completed_deliveries from actual delivered shipments
  const deliveredByDriver = new Map<string, number>();
  for (const sh of shipments) {
    if (!sh._trashed && sh.status === "da_giao") {
      const did = String(sh.driver_id);
      deliveredByDriver.set(did, (deliveredByDriver.get(did) ?? 0) + 1);
    }
  }
  for (const drv of drivers) {
    drv.completed_deliveries = deliveredByDriver.get(drv._key) ?? 0;
  }

  // 5. COD reconciliation batches (`doi-soat-thu-ho`, 24 records; net_payable = total_cod - total_fee)
  const codShipments = shipments.filter((s) => !s._trashed && s.status === "da_giao" && Number(s.cod_amount) > 0);
  const reconIdsByShipment = new Map<string, Set<string>>();
  const reconciliations: DemoStoredRecord[] = Array.from({ length: 24 }, (_, idx) => {
    const dayOffset = idx < 2 ? 0 : -Math.round(((idx - 1) * 75) / 23);
    const driver = drivers[idx % drivers.length]!;
    const batchLines: RepeaterItem[] = [];
    const lineCount = 3 + (idx % 3);
    for (let lIdx = 0; lIdx < lineCount; lIdx++) {
      const src = idx === 0 && lIdx === 0 ? codShipments[0]! : codShipments[(idx * 3 + lIdx) % codShipments.length]!;
      batchLines.push({
        item_id: `ds-${idx + 1}-${lIdx + 1}`,
        shipment_code: String(src.code),
        cod_amount: Number(src.cod_amount),
        shipping_fee: Number(src.shipping_fee),
      });
      const set = reconIdsByShipment.get(src._key) ?? new Set<string>();
      set.add(String(idx + 1));
      reconIdsByShipment.set(src._key, set);
    }
    const totalCod = batchLines.reduce((s, l) => s + Number(l.cod_amount), 0);
    const totalFee = batchLines.reduce((s, l) => s + Number(l.shipping_fee), 0);
    const netPayable = totalCod - totalFee;
    const status =
      idx < 4 ? "cho_doi_soat" : idx < 7 ? "da_xac_nhan" : idx === 8 ? "lech_so_lieu" : "da_chuyen_khoan";
    const code = demoCode("DS", 7001 + idx, 4);

    return {
      _key: String(idx + 1),
      code,
      display_title: `${code} · ${String(driver.full_name)}`,
      driver_id: driver._key,
      hub: String(driver.hub),
      settlement_date: addDays(anchorDate, dayOffset),
      items: batchLines,
      shipment_count: batchLines.length,
      total_cod: totalCod,
      total_fee: totalFee,
      net_payable: netPayable,
      status,
      notes:
        status === "lech_so_lieu"
          ? "Chênh lệch 35.000 đồng phí giao lại, đang kiểm tra biên nhận với tài xế."
          : "Đối chiếu đủ chứng từ thu hộ và khấu trừ cước vận chuyển theo bảng giá.",
    };
  });

  for (const sh of shipments) {
    sh.reconciliation_ids = Array.from(reconIdsByShipment.get(sh._key) ?? []);
  }

  const failedCount = shipments.filter((s) => !s._trashed && s.status === "giao_that_bai").length;
  const pendingCodBatches = reconciliations.filter((r) => r.status === "cho_doi_soat").length;

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-vc-1",
      status: "warning",
      title: `${failedCount} vận đơn giao thất bại cần hẹn phát lại`,
      body: "Bộ phận điều phối liên hệ người nhận để xác nhận khung giờ giao mới trong ngày.",
      href: "/demo/van-chuyen/van-don",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 40),
    },
    {
      id: "notif-vc-2",
      status: "info",
      title: `${pendingCodBatches} bảng đối soát tiền thu hộ đang chờ xác nhận`,
      body: "Kiểm tra số tiền thu hộ trừ cước phí vận chuyển trước khi lập lệnh chuyển trả.",
      href: "/demo/van-chuyen/doi-soat-thu-ho",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 10, 15),
    },
    {
      id: "notif-vc-3",
      status: "success",
      title: "Đã hoàn tất xuất bến ca sáng toàn tuyến nội thành",
      body: "Tất cả tài xế ca sáng đã nhận vận đơn và rời bưu cục đúng giờ.",
      href: "/demo/van-chuyen/dieu-phoi-hom-nay",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 17, 45),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "van-don": [
      {
        id: "sv-vc-1",
        name: "Thu hộ chờ đối soát",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "da-giao",
          filters: { cod_settled: "false" },
        },
      },
    ],
  };

  return {
    records: {
      "van-don": shipments,
      "tai-xe": drivers,
      xe: vehicles,
      tuyen: routes,
      "doi-soat-thu-ho": reconciliations,
    },
    notifications,
    savedViews,
    customForms: {
      "dieu-phoi-hom-nay/lenh-dieu-phoi-ca": {
        dispatcher_name: "Trần Quốc Vinh",
        priority_route: "Nội thành Quận 1 — Quận 3 — Quận 10",
        peak_alert: true,
        dispatch_note: "Ưu tiên ghép đơn thu hộ giá trị cao cho xe tải nhẹ xuất bến trước 14 giờ.",
      },
    },
  };
}
