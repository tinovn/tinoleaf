// Deterministic seed generator for `kinh-doanh` (Kinh doanh, hợp đồng).
// Guarantees internal arithmetic consistency: quote totals match discounted line items, contract end_date > signed_date,
// and every receivable's `balance_due === amount_due - amount_paid`.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoAddress,
  demoCode,
  demoEmail,
  demoOrganization,
  demoPerson,
  demoPhone,
  randomWorkHoursIso,
  roundVnd,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";

export const LEAD_STAGES = [
  { value: "moi_tiep_nhan", label: "Mới tiếp nhận" },
  { value: "dang_tu_van", label: "Đang tư vấn" },
  { value: "da_gui_bao_gia", label: "Đã gửi báo giá" },
  { value: "chot_thanh_cong", label: "Chốt thành công" },
  { value: "tam_dung", label: "Tạm dừng" },
] as const;

export const LEAD_SOURCES = [
  { value: "hoi_thao", label: "Hội thảo chuyên ngành" },
  { value: "doi_tac", label: "Đối tác giới thiệu" },
  { value: "truc_tuyen", label: "Đăng ký trực tuyến" },
  { value: "tu_van_truc_tiep", label: "Tư vấn trực tiếp" },
] as const;

export const PACKAGE_TIERS = [
  { value: "co_ban", label: "Gói Khởi đầu" },
  { value: "tieu_chuan", label: "Gói Vận hành chuẩn" },
  { value: "doanh_nghiep", label: "Gói Toàn doanh nghiệp" },
] as const;

const SALES_OWNERS = [
  "Lê Hoàng Nam",
  "Phạm Phương Thảo",
  "Nguyễn Quốc Bảo",
  "Trần Khánh Linh",
] as const;

const SOLUTION_ITEMS: ReadonlyArray<{
  readonly title: string;
  readonly tier: string;
  readonly unitPriceK: number;
}> = [
  { title: "Triển khai phân hệ quản lý danh mục và quy trình chuẩn", tier: "co_ban", unitPriceK: 12_000 },
  { title: "Đào tạo hướng dẫn vận hành cho đội ngũ nhân sự", tier: "co_ban", unitPriceK: 4_500 },
  { title: "Thiết lập báo cáo quản trị tự động theo phòng ban", tier: "tieu_chuan", unitPriceK: 18_000 },
  { title: "Chuẩn hoá dữ liệu lịch sử và chuyển đổi ban đầu", tier: "tieu_chuan", unitPriceK: 9_500 },
  { title: "Tích hợp đồng bộ quy trình phê duyệt đa cấp", tier: "doanh_nghiep", unitPriceK: 28_000 },
  { title: "Gói bảo trì và hỗ trợ kỹ thuật ưu tiên 12 tháng", tier: "doanh_nghiep", unitPriceK: 15_000 },
];

export function seedKinhDoanh({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-kinh-doanh-v1");

  // 1. Leads (`khach-tiem-nang`, 84 active + 2 soft-deleted = 86 rows)
  const leads: DemoStoredRecord[] = [];
  for (let i = 0; i < 86; i++) {
    const key = String(i + 1);
    const isTrashed = i >= 84;
    const contact = demoPerson(rng, 400 + i);
    const orgBase = demoOrganization(i);
    const companyName = i < 18 ? orgBase : `${orgBase} — Chi nhánh ${(i % 6) + 1}`;
    const stage =
      i < 24
        ? "chot_thanh_cong"
        : i < 48
          ? "da_gui_bao_gia"
          : i < 68
            ? "dang_tu_van"
            : i < 78
              ? "moi_tiep_nhan"
              : "tam_dung";

    const winProb =
      stage === "chot_thanh_cong"
        ? 100
        : stage === "da_gui_bao_gia"
          ? 65 + (i % 20)
          : stage === "dang_tu_van"
            ? 35 + (i % 20)
            : stage === "moi_tiep_nhan"
              ? 20
              : 0;

    const dayOffset = i < 10 ? 0 : -rng.int(1, 55);
    leads.push({
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: demoCode("KH", 5001 + i, 4),
      company_name: companyName,
      contact_person: contact.fullName,
      phone: demoPhone(400 + i),
      email: demoEmail(`lien.he.${contact.fullName}`, i + 1),
      address: demoAddress(rng),
      source: LEAD_SOURCES[i % LEAD_SOURCES.length]!.value,
      owner_name: SALES_OWNERS[i % SALES_OWNERS.length]!,
      estimated_value: vnd(25_000 + (i % 12) * 8_500),
      win_probability: winProb,
      is_priority: i % 3 === 0,
      stage,
      created_date: addDays(anchorDate, -rng.int(3, 75)),
      last_contact_at: randomWorkHoursIso(rng, anchorDate, dayOffset),
      tags: rng.pickMany(["Quy mô vừa", "Chuỗi cửa hàng", "Cần triển khai gấp", "Gia hạn năm"], rng.int(1, 2)),
      pause_reason: stage === "tam_dung" ? "Khách hàng dời ngân sách triển khai sang quý tiếp theo." : "",
      notes: "Đã trao đổi phạm vi công việc và lộ trình bàn giao theo từng giai đoạn.",
    });
  }

  // 2. Quotes (`bao-gia`, 56 rows)
  const eligibleLeads = leads.filter((l) => !l._trashed && l.stage !== "moi_tiep_nhan");
  const quotes: DemoStoredRecord[] = Array.from({ length: 56 }, (_, idx) => {
    const key = String(idx + 1);
    const lead = eligibleLeads[idx % eligibleLeads.length] ?? leads[0]!;
    const tier = PACKAGE_TIERS[idx % PACKAGE_TIERS.length]!.value;
    const itemCount = 2 + (idx % 2);
    const pickedItems = rng.pickMany(SOLUTION_ITEMS, itemCount);
    const lineItems: RepeaterItem[] = pickedItems.map((it, itemIdx) => ({
      line_id: `bg-${idx + 1}-${itemIdx + 1}`,
      item_title: it.title,
      quantity: 1 + ((idx + itemIdx) % 2),
      unit_price: vnd(it.unitPriceK),
    }));

    const gross = lineItems.reduce(
      (sum, it) => sum + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0),
      0,
    );
    const discountPct = tier === "doanh_nghiep" ? 10 : tier === "tieu_chuan" ? 5 : 0;
    const discountPolicy =
      discountPct === 10 ? "chiet_khau_10" : discountPct === 5 ? "chiet_khau_5" : "khong_chiet_khau";
    const totalAmount = roundVnd(gross * (1 - discountPct / 100), 1000);

    const issuedOffset = -rng.int(1, 45);
    const validOffset = idx < 8 ? rng.int(1, 6) : issuedOffset + 20;
    const status =
      idx < 30
        ? "da_duyet"
        : validOffset < 0
          ? "het_han"
          : idx % 5 === 0
            ? "ban_nhap"
            : "da_gui";

    return {
      _key: key,
      code: demoCode("BG", 6001 + idx, 4),
      lead_id: lead._key,
      package_tier: tier,
      discount_policy: discountPolicy,
      discount_percent: discountPct,
      issued_date: addDays(anchorDate, issuedOffset),
      valid_until: addDays(anchorDate, validOffset),
      line_items: lineItems,
      total_amount: totalAmount,
      status,
      notes: "Báo giá đã bao gồm chi phí hướng dẫn vận hành ban đầu.",
    };
  });

  // 3. Contracts (`hop-dong`, 42 rows, end_date always > signed_date)
  const approvedQuotes = quotes.filter((q) => q.status === "da_duyet");
  const paymentSchedules = ["mot_dot", "theo_tien_do", "dinh_ky"] as const;
  const contracts: DemoStoredRecord[] = Array.from({ length: 42 }, (_, idx) => {
    const key = String(idx + 1);
    const quote = approvedQuotes[idx % approvedQuotes.length] ?? quotes[idx]!;
    const signedOffset = idx < 5 ? 0 : -rng.int(1, 52);
    const signedDate = addDays(anchorDate, signedOffset);
    const endDate = addDays(signedDate, 180 + (idx % 3) * 90);
    const status =
      idx < 6
        ? "cho_ky"
        : idx % 9 === 0
          ? "hoan_thanh"
          : idx % 17 === 0
            ? "thanh_ly"
            : "hieu_luc";

    const slaJson = JSON.stringify(
      {
        phan_hoi_ho_tro_gio: 2,
        khung_gio_truc: "08:00 - 18:00",
        bao_tri_dinh_ky: "Hằng tháng",
      },
      null,
      2,
    );

    return {
      _key: key,
      code: demoCode("HD", 7001 + idx, 4),
      lead_id: String(quote.lead_id),
      quote_id: quote._key,
      signed_date: signedDate,
      end_date: endDate,
      payment_schedule: paymentSchedules[idx % paymentSchedules.length]!,
      contract_value: Number(quote.total_amount ?? vnd(30_000)),
      auto_renew: idx % 2 === 0,
      status,
      owner_name: SALES_OWNERS[idx % SALES_OWNERS.length]!,
      sla_json: slaJson,
      attachments: [],
      terms_note: "Nghiệm thu theo biên bản bàn giao từng giai đoạn thực tế.",
    };
  });

  // 4. Receivables (`cong-no`, 64 rows, balance_due === amount_due - amount_paid)
  const activeContracts = contracts.filter((c) => c.status !== "cho_ky");
  const receivables: DemoStoredRecord[] = [];
  for (let i = 0; i < 64; i++) {
    const key = String(i + 1);
    const contract = activeContracts[i % activeContracts.length] ?? contracts[0]!;
    const fullVal = Number(contract.contract_value ?? vnd(30_000));
    const isFirstHalf = i < activeContracts.length;
    const amountDue = roundVnd(isFirstHalf ? fullVal * 0.5 : fullVal * 0.5, 1000);

    let dueOffset: number;
    let status: string;
    let amountPaid: number;

    if (i < 10) {
      // Overdue
      dueOffset = -rng.int(2, 18);
      amountPaid = i % 2 === 0 ? 0 : roundVnd(amountDue * 0.3, 1000);
      status = "qua_han";
    } else if (i < 20) {
      // Due within next 7 days
      dueOffset = rng.int(0, 6);
      amountPaid = 0;
      status = "sap_den_han";
    } else if (i < 50) {
      // Fully collected across past 50 days
      dueOffset = -rng.int(1, 50);
      amountPaid = amountDue;
      status = "da_thu_du";
    } else {
      // Future installments not yet due
      dueOffset = rng.int(10, 40);
      amountPaid = 0;
      status = "chua_den_han";
    }

    const dueDate = addDays(anchorDate, dueOffset);
    receivables.push({
      _key: key,
      code: demoCode("CN", 8001 + i, 4),
      contract_id: contract._key,
      lead_id: String(contract.lead_id),
      installment_label: isFirstHalf ? "Đợt 1 — Tạm ứng ký hợp đồng" : "Đợt 2 — Nghiệm thu bàn giao",
      due_date: dueDate,
      collected_date: status === "da_thu_du" ? dueDate : null,
      amount_due: amountDue,
      amount_paid: amountPaid,
      balance_due: amountDue - amountPaid,
      status,
      note: status === "qua_han" ? "Cần bộ phận kinh doanh liên hệ kế toán khách hàng đối chiếu lịch thanh toán." : "",
    });
  }

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-kd-1",
      status: "danger",
      title: "10 khoản công nợ hợp đồng đã quá hạn thanh toán",
      body: "Kiểm tra danh sách công nợ quá hạn để gửi biên bản đối chiếu trong tuần này.",
      href: "/demo/kinh-doanh/cong-no?tab=qua-han",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 30),
    },
    {
      id: "notif-kd-2",
      status: "warning",
      title: "6 hợp đồng mới đang chờ ký duyệt",
      body: "Hoàn tất rà soát điều khoản phụ lục trước khi chuyển khách hàng ký chính thức.",
      href: "/demo/kinh-doanh/hop-dong",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 45),
    },
    {
      id: "notif-kd-3",
      status: "success",
      title: "Đã cập nhật báo cáo theo dõi doanh số tuần",
      body: "Số liệu ký mới và thực thu công nợ đã được tổng hợp tự động.",
      href: "/demo/kinh-doanh/theo-doi-tuan-nay",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 16, 50),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "khach-tiem-nang": [
      {
        id: "sv-kd-1",
        name: "Cơ hội ưu tiên đã gửi báo giá",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "da-gui-bao-gia",
          filters: { is_priority: "true" },
        },
      },
    ],
  };

  return {
    records: {
      "khach-tiem-nang": leads,
      "bao-gia": quotes,
      "hop-dong": contracts,
      "cong-no": receivables,
    },
    notifications,
    savedViews,
    customForms: {
      "theo-doi-tuan-nay/muc-tieu-tuan": {
        team_lead: "Lê Hoàng Nam",
        weekly_target: vnd(450_000),
        prioritize_overdue: true,
        focus_note: "Tập trung hoàn tất ký 6 hợp đồng chờ duyệt và thu hồi dứt điểm nhóm công nợ quá hạn trên 7 ngày.",
      },
    },
  };
}
