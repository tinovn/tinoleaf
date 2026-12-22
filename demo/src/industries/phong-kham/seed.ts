// Deterministic seed generator for `phong-kham` (Phòng khám đa khoa).
// - Spans >= 95 days (-95..+5) so 30-day vs previous-30-day deltas stay in a realistic ~10%..20% band.
// - Today's appointments follow chronological status progression (early done, mid in-room, afternoon waiting) without
//   spiking final-day revenue.
// - Specialty distribution has distinct major and minor shares for the donut chart.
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

export const CLINIC_SPECIALTIES = [
  { value: "noi_tong_quat", label: "Nội tổng quát" },
  { value: "nhi_khoa", label: "Nhi khoa" },
  { value: "tai_mui_hong", label: "Tai mũi họng" },
  { value: "tim_mach", label: "Tim mạch" },
  { value: "da_lieu", label: "Da liễu" },
] as const;

// Weighted specialty pool so the donut chart shows clear major/minor slices (~36% / ~27% / ~18% / ~11% / ~8%).
const WEIGHTED_SPECIALTIES = [
  "noi_tong_quat",
  "noi_tong_quat",
  "noi_tong_quat",
  "noi_tong_quat",
  "nhi_khoa",
  "nhi_khoa",
  "nhi_khoa",
  "tai_mui_hong",
  "tai_mui_hong",
  "tim_mach",
  "da_lieu",
] as const;

export const CLINIC_BRANCHES = [
  { value: "co-so-1", label: "Cơ sở Quận 1", note: "Thành phố Hồ Chí Minh" },
  { value: "co-so-2", label: "Cơ sở Cầu Giấy", note: "Thành phố Hà Nội" },
] as const;

const SERVICE_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly specialty: string;
  readonly duration: number;
  readonly priceK: number;
}> = [
  { name: "Khám nội tổng quát tiêu chuẩn", specialty: "noi_tong_quat", duration: 30, priceK: 250 },
  { name: "Tầm soát sức khoẻ định kỳ toàn diện", specialty: "noi_tong_quat", duration: 60, priceK: 680 },
  { name: "Siêu âm ổ bụng tổng quát", specialty: "noi_tong_quat", duration: 25, priceK: 320 },
  { name: "Xét nghiệm sinh hoá máu cơ bản", specialty: "noi_tong_quat", duration: 20, priceK: 420 },
  { name: "Khám nhi tổng quát và dinh dưỡng", specialty: "nhi_khoa", duration: 30, priceK: 280 },
  { name: "Khám hô hấp trẻ em chuyên sâu", specialty: "nhi_khoa", duration: 30, priceK: 310 },
  { name: "Theo dõi tăng trưởng trẻ nhỏ", specialty: "nhi_khoa", duration: 25, priceK: 240 },
  { name: "Nội soi tai mũi họng ống mềm", specialty: "tai_mui_hong", duration: 25, priceK: 380 },
  { name: "Khám và rửa xoang chuyên khoa", specialty: "tai_mui_hong", duration: 30, priceK: 290 },
  { name: "Đo thính lực đơn âm", specialty: "tai_mui_hong", duration: 35, priceK: 350 },
  { name: "Khám và soi da chuyên sâu", specialty: "da_lieu", duration: 30, priceK: 300 },
  { name: "Phục hồi hàng rào bảo vệ da", specialty: "da_lieu", duration: 45, priceK: 520 },
  { name: "Tư vấn điều trị viêm da cơ địa", specialty: "da_lieu", duration: 30, priceK: 290 },
  { name: "Tầm soát tổn thương sắc tố da", specialty: "da_lieu", duration: 35, priceK: 410 },
  { name: "Khám chuyên khoa tim mạch", specialty: "tim_mach", duration: 35, priceK: 360 },
  { name: "Đo điện tâm đồ 12 chuyển đạo", specialty: "tim_mach", duration: 20, priceK: 220 },
  { name: "Siêu âm tim màu qua thành ngực", specialty: "tim_mach", duration: 40, priceK: 580 },
  { name: "Theo dõi huyết áp lưu động 24 giờ", specialty: "tim_mach", duration: 30, priceK: 550 },
];

const GENERIC_MEDICINES: ReadonlyArray<{
  readonly name: string;
  readonly dosage: string;
  readonly unitPriceK: number;
}> = [
  { name: "Viên nén hạ sốt giảm đau 500mg", dosage: "Uống 1 viên sau ăn sáng và tối", unitPriceK: 3 },
  { name: "Viên sủi bổ sung vitamin tổng hợp", dosage: "Hoà tan 1 viên trong 200ml nước sau bữa sáng", unitPriceK: 6 },
  { name: "Dung dịch xịt rửa mũi đẳng trương 70ml", dosage: "Xịt mỗi bên mũi 2 nhát sáng và tối", unitPriceK: 65 },
  { name: "Dung dịch súc họng sinh lý 250ml", dosage: "Súc họng 15ml trong 30 giây ngày 3 lần", unitPriceK: 48 },
  { name: "Men vi sinh hỗ trợ tiêu hoá gói 2g", dosage: "Pha 1 gói với nước ấm trước ăn 30 phút", unitPriceK: 9 },
  { name: "Kem dưỡng ẩm phục hồi da dịu nhẹ 50g", dosage: "Thoa lớp mỏng lên vùng da khô ngày 2 lần", unitPriceK: 145 },
  { name: "Siro thảo dược dịu ho cho trẻ em 100ml", dosage: "Uống 5ml sau ăn ngày 3 lần", unitPriceK: 78 },
  { name: "Viên uống bổ sung kẽm hữu cơ 15mg", dosage: "Uống 1 viên sau bữa trưa", unitPriceK: 5 },
];

const SYMPTOM_SAMPLES = [
  "Đau họng nhẹ kèm ho khan về đêm trong ba ngày gần đây.",
  "Khám sức khoẻ định kỳ và kiểm tra lại chỉ số mỡ máu.",
  "Ngứa và khô đỏ vùng da cổ tay khi thời tiết thay đổi.",
  "Trẻ biếng ăn, ngủ không sâu giấc, cần tư vấn chế độ dinh dưỡng.",
  "Hồi hộp nhẹ khi leo cầu thang, cần kiểm tra điện tâm đồ.",
  "Nghẹt mũi kéo dài buổi sáng kèm hắt hơi khi vào phòng lạnh.",
  "Mệt mỏi nhẹ buổi chiều, kiểm tra huyết áp và công thức máu.",
  "Tái khám theo lịch hẹn để đánh giá đáp ứng sau đợt điều trị trước.",
] as const;

const ROOMS = ["Phòng 101", "Phòng 102", "Phòng 201", "Phòng 202", "Phòng 301", "Phòng 302"] as const;
const BLOOD_GROUPS = ["O", "A", "B", "AB"] as const;
const ALLERGY_OPTIONS = ["khong_di_ung", "phan_hoa", "hai_san", "thoi_tiet_lanh"] as const;
const PATIENT_TAGS = ["Khám định kỳ", "Ưu tiên sáng", "Theo dõi huyết áp", "Bệnh nhi", "Cần nhắc lịch"] as const;
const CHANNELS = ["truc_tiep", "dien_thoai", "truc_tuyen"] as const;

const TODAY_SLOTS: ReadonlyArray<{ readonly hour: number; readonly minute: number; readonly status: string }> = [
  { hour: 8, minute: 0, status: "hoan_tat" },
  { hour: 9, minute: 0, status: "hoan_tat" },
  { hour: 10, minute: 15, status: "dang_kham" },
  { hour: 10, minute: 45, status: "dang_kham" },
  { hour: 14, minute: 0, status: "da_xac_nhan" },
  { hour: 15, minute: 30, status: "cho_xac_nhan" },
];

export function seedPhongKham({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-phong-kham-v2");

  // 1. Services (`dich-vu`, 18 records, reorderable)
  const services: DemoStoredRecord[] = SERVICE_TEMPLATES.map((tpl, idx) => {
    const key = String(idx + 1);
    return {
      _key: key,
      _order: idx + 1,
      code: demoCode("DV", idx + 1, 3),
      name: tpl.name,
      specialty: tpl.specialty,
      duration_minutes: tpl.duration,
      price: vnd(tpl.priceK),
      active: idx !== 13,
      thumbnail: `/demo/media/service-${(idx % 2) + 1}.svg`,
      description: `Quy trình chuẩn chuyên khoa, thời lượng dự kiến ${tpl.duration} phút.`,
    };
  });

  // 2. Doctors (`bac-si`, 14 records)
  const titles = ["BS.CKI", "BS.CKII", "ThS.BS", "BS"] as const;
  const doctors: DemoStoredRecord[] = Array.from({ length: 14 }, (_, idx) => {
    const key = String(idx + 1);
    const person = demoPerson(rng, 100 + idx);
    const specialty = CLINIC_SPECIALTIES[idx % CLINIC_SPECIALTIES.length]!.value;
    const degree = titles[idx % titles.length]!;
    const matchingServices = services.filter((s) => s.specialty === specialty).map((s) => s._key);
    const branch = CLINIC_BRANCHES[idx % CLINIC_BRANCHES.length]!.value;
    const scheduleObj = {
      ca_sang: "08:00 - 11:30",
      ca_chieu: "13:30 - 17:00",
      ngay_truc: idx % 2 === 0 ? ["Thứ Hai", "Thứ Tư", "Thứ Sáu"] : ["Thứ Ba", "Thứ Năm", "Thứ Bảy"],
      phong_co_dinh: ROOMS[idx % ROOMS.length],
    };
    return {
      _key: key,
      code: demoCode("BS", idx + 1, 3),
      full_name: `${degree} ${person.fullName}`,
      specialty,
      branch,
      phone: demoPhone(100 + idx),
      email: demoEmail(`bs.${person.fullName}`, idx + 1),
      consultation_fee: vnd(250 + (idx % 5) * 40),
      experience_years: 4 + ((idx * 3) % 18),
      active: idx !== 12,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      service_ids: matchingServices,
      schedule_json: JSON.stringify(scheduleObj, null, 2),
      bio: `Phụ trách khám và theo dõi chuyên khoa với ${4 + ((idx * 3) % 18)} năm kinh nghiệm lâm sàng.`,
    };
  });

  // 3. Patients (`benh-nhan`, 68 records)
  const patients: DemoStoredRecord[] = Array.from({ length: 68 }, (_, idx) => {
    const key = String(idx + 1);
    const person = demoPerson(rng, 200 + idx);
    const birthYear = rng.int(1962, 2019);
    const birthMonth = String(rng.int(1, 12)).padStart(2, "0");
    const birthDay = String(rng.int(1, 28)).padStart(2, "0");
    const branch = CLINIC_BRANCHES[idx % CLINIC_BRANCHES.length]!.value;
    const allergies = idx % 3 === 0 ? ["khong_di_ung"] : rng.pickMany(ALLERGY_OPTIONS.slice(1), rng.int(1, 2));
    return {
      _key: key,
      code: demoCode("BN", 1001 + idx, 4),
      full_name: person.fullName,
      gender: person.gender,
      birth_date: `${birthYear}-${birthMonth}-${birthDay}`,
      phone: demoPhone(200 + idx),
      email: person.email,
      address: person.address,
      blood_group: BLOOD_GROUPS[idx % BLOOD_GROUPS.length]!,
      has_insurance: rng.chance(0.68),
      allergies,
      tags: rng.pickMany(PATIENT_TAGS, rng.int(1, 2)),
      visit_count: 1 + (idx % 7),
      branch,
      medical_notes: idx % 4 === 0 ? "Theo dõi định kỳ mỗi 3 tháng, lưu ý đo huyết áp trước khi khám." : "",
    };
  });

  // 4. Appointments (`lich-hen`, 112 active + 3 soft-deleted = 115 records across -95..+5 days)
  // - Current 30d (-29..0): 6 today + 33 past = 39 appointments (~+14.7% vs previous 30d's 34 appointments)
  // - Previous 30d (-59..-30): 34 appointments
  // - Older -95..-60: 31 appointments
  // - Upcoming +1..+5: 8 appointments
  const appointments: DemoStoredRecord[] = [];
  for (let i = 0; i < 115; i++) {
    const key = String(i + 1);
    const isTrashed = i >= 112;
    let dayOffset: number;
    let status: string;
    let scheduledAt: string;

    if (i < 6) {
      const slot = TODAY_SLOTS[i]!;
      dayOffset = 0;
      status = slot.status;
      scheduledAt = workHoursIso(anchorDate, dayOffset, slot.hour, slot.minute);
    } else if (i < 14) {
      dayOffset = 1 + ((i - 6) % 5);
      status = i % 2 === 0 ? "cho_xac_nhan" : "da_xac_nhan";
      scheduledAt = randomWorkHoursIso(rng, anchorDate, dayOffset);
    } else if (i < 47) {
      const k = i - 14;
      dayOffset = -1 - Math.floor((k * 29) / 33);
      status = k % 11 === 0 ? "da_huy" : "hoan_tat";
      scheduledAt = randomWorkHoursIso(rng, anchorDate, dayOffset);
    } else if (i < 81) {
      const k = i - 47;
      dayOffset = -30 - Math.floor((k * 30) / 34);
      status = k % 10 === 0 ? "da_huy" : "hoan_tat";
      scheduledAt = randomWorkHoursIso(rng, anchorDate, dayOffset);
    } else if (i < 112) {
      const k = i - 81;
      dayOffset = -60 - Math.floor((k * 36) / 31);
      status = k % 10 === 0 ? "da_huy" : "hoan_tat";
      scheduledAt = randomWorkHoursIso(rng, anchorDate, dayOffset);
    } else {
      dayOffset = -12 - (i - 112) * 9;
      status = "da_huy";
      scheduledAt = randomWorkHoursIso(rng, anchorDate, dayOffset);
    }

    const specialty = WEIGHTED_SPECIALTIES[(i * 3 + (i % 4)) % WEIGHTED_SPECIALTIES.length]!;
    const specDoctors = doctors.filter((d) => d.specialty === specialty);
    const doctor = specDoctors[i % specDoctors.length] ?? doctors[0]!;
    const specServices = services.filter((s) => s.specialty === specialty);
    const service = specServices[i % specServices.length] ?? services[0]!;
    const patient = patients[(i * 5) % patients.length]!;
    const isFirstVisit = i % 4 === 0;

    appointments.push({
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: demoCode("LH", 2001 + i, 4),
      patient_id: patient._key,
      specialty,
      doctor_id: doctor._key,
      service_id: service._key,
      branch: String(doctor.branch ?? "co-so-1"),
      scheduled_at: scheduledAt,
      room: ROOMS[i % ROOMS.length]!,
      booking_channel: CHANNELS[i % CHANNELS.length]!,
      is_first_visit: isFirstVisit,
      referral_note: isFirstVisit ? "Khách đặt lịch qua tổng đài tư vấn sức khoẻ." : "",
      fee: Number(service.price ?? vnd(300)),
      status,
      cancel_reason: status === "da_huy" ? "Khách báo bận đột xuất và xin dời sang tuần kế tiếp." : "",
      symptoms: SYMPTOM_SAMPLES[i % SYMPTOM_SAMPLES.length]!,
    });
  }

  // 5. Prescriptions (`don-thuoc`, 68 records, linked via `appointment_id` so Lịch hẹn view shows related prescriptions)
  const completedAppointments = appointments.filter(
    (a) => !a._trashed && (a.status === "hoan_tat" || a.status === "dang_kham"),
  );
  const prescriptions: DemoStoredRecord[] = Array.from({ length: 68 }, (_, idx) => {
    const key = String(idx + 1);
    const sourceAppt = completedAppointments[idx % completedAppointments.length] ?? appointments[0]!;
    const itemCount = 2 + (idx % 3);
    const chosenMeds = rng.pickMany(GENERIC_MEDICINES, itemCount);
    const items: RepeaterItem[] = chosenMeds.map((med, mIdx) => {
      const qty = 1 + ((idx + mIdx) % 3);
      return {
        item_id: `med-${idx + 1}-${mIdx + 1}`,
        medicine_name: med.name,
        dosage: med.dosage,
        quantity: qty,
        unit_price: vnd(med.unitPriceK),
      };
    });
    const totalAmount = items.reduce(
      (sum, it) => sum + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0),
      0,
    );
    // Today's mid-morning exams wait at pharmacy (`cho_cap_phat`), older completed visits are dispensed (`da_cap_phat`)
    const isInRoomToday = sourceAppt.status === "dang_kham";
    const status = isInRoomToday || idx % 13 === 1 ? "cho_cap_phat" : idx % 19 === 4 ? "da_huy" : "da_cap_phat";
    return {
      _key: key,
      code: demoCode("DT", 3001 + idx, 4),
      appointment_id: sourceAppt._key,
      patient_id: String(sourceAppt.patient_id),
      doctor_id: String(sourceAppt.doctor_id),
      branch: String(sourceAppt.branch ?? "co-so-1"),
      prescribed_at: String(sourceAppt.scheduled_at),
      diagnosis: "Theo dõi và điều trị triệu chứng theo phác đồ ngoại trú.",
      status,
      items,
      item_count: items.length,
      total_amount: totalAmount,
      attachment: null,
      notes: idx % 5 === 0 ? "" : "Tái khám sau 7 ngày nếu triệu chứng chưa thuyên giảm.",
    };
  });

  // Update patient visit_count to match actual non-cancelled appointments (>= 1).
  const visitCounts = new Map<string, number>();
  for (const appt of appointments) {
    if (!appt._trashed && appt.status !== "da_huy") {
      const pid = String(appt.patient_id);
      visitCounts.set(pid, (visitCounts.get(pid) ?? 0) + 1);
    }
  }
  for (const pt of patients) {
    pt.visit_count = Math.max(1, visitCounts.get(pt._key) ?? 1);
  }

  const pendingRxCount = prescriptions.filter((p) => p.status === "cho_cap_phat").length;
  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-pk-1",
      status: "info",
      title: "Có lịch hẹn buổi chiều đang chờ xác nhận",
      body: "Bàn lễ tân gọi điện xác nhận khung giờ khám cho bệnh nhân đặt trực tuyến.",
      href: "/demo/phong-kham/lich-hen?tab=cho-xac-nhan",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 15),
    },
    {
      id: "notif-pk-2",
      status: "warning",
      title: `${pendingRxCount} đơn thuốc ngoại trú đang chờ cấp phát`,
      body: "Quầy dược kiểm tra liều dùng và hướng dẫn bệnh nhân trước khi giao thuốc.",
      href: "/demo/phong-kham/don-thuoc",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 10),
    },
    {
      id: "notif-pk-3",
      status: "success",
      title: "Đã hoàn tất đối soát ca khám hôm qua",
      body: "Toàn bộ phiếu thu khám chuyên khoa và đơn thuốc đã khớp sổ.",
      href: "/demo/phong-kham/le-tan-hom-nay",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 17, 20),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "lich-hen": [
      {
        id: "sv-pk-1",
        name: "Khách khám lần đầu hôm nay",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "hom-nay",
          filters: { is_first_visit: "true" },
        },
      },
    ],
  };

  return {
    records: {
      "lich-hen": appointments,
      "benh-nhan": patients,
      "bac-si": doctors,
      "dich-vu": services,
      "don-thuoc": prescriptions,
    },
    notifications,
    savedViews,
    customForms: {
      "le-tan-hom-nay/ban-giao-ca": {
        handover_staff: "Nguyễn Minh Anh",
        desk_open: true,
        priority_level: "binh_thuong",
        shift_note: "Ưu tiên hướng dẫn khách khám lần đầu tại quầy số 1 và nhắc bác sĩ ca chiều đúng giờ.",
      },
    },
  };
}
