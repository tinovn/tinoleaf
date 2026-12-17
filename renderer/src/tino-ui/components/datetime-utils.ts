// tino-ui 2.19.0 (f729de5). Không sửa tay: chạy sync
// Hàm thuần định dạng, phân tích chuỗi gõ tay và kiểm tra biên min/max cho DateTimeInput và DateRangeInput.
// Giá trị ISO vào/ra giữ đúng chuẩn HTML gốc: YYYY-MM-DD, YYYY-MM-DDTHH:mm, HH:mm hoặc chuỗi rỗng.

export type DateTimeMode = "date" | "datetime-local" | "time";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

export function isValidYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(2000, month - 1, day);
  d.setFullYear(year);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

export function isValidHm(hour: number, minute: number): boolean {
  return Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export function makeLocalDate(year: number, month: number, day: number): Date {
  const d = new Date(2000, month - 1, day);
  d.setFullYear(year);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function formatDateToIso(date: Date): string {
  return `${pad4(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatTimeToIso(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function formatDateTimeToIso(date: Date, hour: number, minute: number): string {
  return `${formatDateToIso(date)}T${formatTimeToIso(hour, minute)}`;
}

export function parseIsoDate(iso: string | undefined): Date | undefined {
  if (!iso) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return isValidYmd(y, mo, d) ? makeLocalDate(y, mo, d) : undefined;
}

export function parseIsoDatePart(iso: string | undefined): Date | undefined {
  if (!iso) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return isValidYmd(y, mo, d) ? makeLocalDate(y, mo, d) : undefined;
}

export function parseIsoTime(iso: string | undefined): { hour: number; minute: number } | undefined {
  if (!iso) return undefined;
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(iso);
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const sec = m[3] === undefined ? 0 : Number(m[3]);
  if (!isValidHm(hour, minute) || sec < 0 || sec > 59) return undefined;
  return { hour, minute };
}

export function parseIsoDateTime(iso: string | undefined): { date: Date; hour: number; minute: number } | undefined {
  if (!iso) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(iso);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const sec = m[6] === undefined ? 0 : Number(m[6]);
  if (!isValidYmd(y, mo, d) || !isValidHm(hour, minute) || sec < 0 || sec > 59) return undefined;
  return { date: makeLocalDate(y, mo, d), hour, minute };
}

/** Chuyển giá trị ISO thành chuỗi hiển thị dd/mm/yyyy, dd/mm/yyyy HH:mm hoặc HH:mm (24 giờ). */
export function formatIsoForDisplay(type: DateTimeMode, iso: string | undefined): string {
  if (!iso) return "";
  if (type === "date") {
    const d = parseIsoDate(iso);
    return d ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${pad4(d.getFullYear())}` : "";
  }
  if (type === "time") {
    const t = parseIsoTime(iso);
    return t ? `${pad2(t.hour)}:${pad2(t.minute)}` : "";
  }
  const dt = parseIsoDateTime(iso);
  if (!dt) return "";
  return `${pad2(dt.date.getDate())}/${pad2(dt.date.getMonth() + 1)}/${pad4(dt.date.getFullYear())} ${pad2(dt.hour)}:${pad2(dt.minute)}`;
}

function parseDateTokens(raw: string): { year: number; month: number; day: number } | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    return isValidYmd(year, month, day) ? { year, month, day } : null;
  }
  const sep = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
  if (sep) {
    const day = Number(sep[1]);
    const month = Number(sep[2]);
    const year = Number(sep[3]);
    return isValidYmd(year, month, day) ? { year, month, day } : null;
  }
  const compact = /^(\d{2})(\d{2})(\d{4})$/.exec(raw);
  if (compact) {
    const day = Number(compact[1]);
    const month = Number(compact[2]);
    const year = Number(compact[3]);
    return isValidYmd(year, month, day) ? { year, month, day } : null;
  }
  return null;
}

function parseTimeTokens(raw: string): { hour: number; minute: number } | null {
  const colon = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (colon) {
    const hour = Number(colon[1]);
    const minute = Number(colon[2]);
    const sec = colon[3] === undefined ? 0 : Number(colon[3]);
    return isValidHm(hour, minute) && sec >= 0 && sec <= 59 ? { hour, minute } : null;
  }
  const four = /^(\d{2})(\d{2})$/.exec(raw);
  if (four) {
    const hour = Number(four[1]);
    const minute = Number(four[2]);
    return isValidHm(hour, minute) ? { hour, minute } : null;
  }
  const three = /^(\d)(\d{2})$/.exec(raw);
  if (three) {
    const hour = Number(three[1]);
    const minute = Number(three[2]);
    return isValidHm(hour, minute) ? { hour, minute } : null;
  }
  return null;
}

/** Phân tích chuỗi người dùng gõ tay (hoặc dán ISO) thành chuẩn ISO, "" nếu rỗng, null nếu sai định dạng. */
export function parseUserInput(type: DateTimeMode, raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return "";

  if (type === "date") {
    const parsed = parseDateTokens(trimmed);
    return parsed ? `${pad4(parsed.year)}-${pad2(parsed.month)}-${pad2(parsed.day)}` : null;
  }

  if (type === "time") {
    const parsed = parseTimeTokens(trimmed);
    return parsed ? formatTimeToIso(parsed.hour, parsed.minute) : null;
  }

  // datetime-local: chấp nhận ISO (T hoặc khoảng trắng), dd/mm/yyyy H:mm, ddmmyyyy H:mm và 12 chữ số ddmmyyyyHHmm.
  const compact12 = /^(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (compact12) {
    const day = Number(compact12[1]);
    const month = Number(compact12[2]);
    const year = Number(compact12[3]);
    const hour = Number(compact12[4]);
    const minute = Number(compact12[5]);
    if (!isValidYmd(year, month, day) || !isValidHm(hour, minute)) return null;
    return `${pad4(year)}-${pad2(month)}-${pad2(day)}T${formatTimeToIso(hour, minute)}`;
  }

  const split = /^(\S+?)(?:T|\s+)(\S+)$/.exec(trimmed);
  if (!split) return null;
  const datePart = parseDateTokens(split[1] ?? "");
  const timePart = parseTimeTokens(split[2] ?? "");
  if (!datePart || !timePart) return null;
  return `${pad4(datePart.year)}-${pad2(datePart.month)}-${pad2(datePart.day)}T${formatTimeToIso(timePart.hour, timePart.minute)}`;
}

/** Chuẩn hoá giá trị biên min/max sang cùng độ dài chuỗi ISO để so sánh trực tiếp. */
export function normalizeBound(type: DateTimeMode, bound: string | undefined, edge: "min" | "max"): string | undefined {
  if (!bound) return undefined;
  if (type === "date") {
    const d = parseIsoDatePart(bound);
    return d ? formatDateToIso(d) : undefined;
  }
  if (type === "time") {
    const t = parseIsoTime(bound);
    return t ? formatTimeToIso(t.hour, t.minute) : undefined;
  }
  const dt = parseIsoDateTime(bound);
  if (dt) return formatDateTimeToIso(dt.date, dt.hour, dt.minute);
  const d = parseIsoDate(bound);
  if (d) return `${formatDateToIso(d)}T${edge === "min" ? "00:00" : "23:59"}`;
  return undefined;
}

export function isWithinRange(type: DateTimeMode, iso: string, min?: string, max?: string): boolean {
  const lo = normalizeBound(type, min, "min");
  const hi = normalizeBound(type, max, "max");
  if (lo && iso < lo) return false;
  if (hi && iso > hi) return false;
  return true;
}

/** Bước phút tính từ prop `step` (đơn vị giây như input bản địa; mặc định 60 = 1 phút). */
export function getMinuteStep(step: number | string | undefined): number {
  if (step === undefined || step === "" || step === "any") return 1;
  const sec = Number(step);
  if (!Number.isFinite(sec) || sec <= 0) return 1;
  if (sec < 60) return 1;
  return Math.min(60, Math.max(1, Math.round(sec / 60)));
}

export function getMinuteOptions(step: number | string | undefined): number[] {
  const s = getMinuteStep(step);
  const out: number[] = [];
  for (let m = 0; m < 60; m += s) out.push(m);
  return out;
}

export function isHourDisabled(
  type: "datetime-local" | "time",
  dateIso: string | undefined,
  hour: number,
  min?: string,
  max?: string,
): boolean {
  const lo = normalizeBound(type, min, "min");
  const hi = normalizeBound(type, max, "max");
  if (!lo && !hi) return false;
  if (type === "time") {
    if (lo && formatTimeToIso(hour, 59) < lo) return true;
    if (hi && formatTimeToIso(hour, 0) > hi) return true;
    return false;
  }
  if (!dateIso) return false;
  if (lo && `${dateIso}T${pad2(hour)}:59` < lo) return true;
  if (hi && `${dateIso}T${pad2(hour)}:00` > hi) return true;
  return false;
}

export function isMinuteDisabled(
  type: "datetime-local" | "time",
  dateIso: string | undefined,
  hour: number,
  minute: number,
  min?: string,
  max?: string,
): boolean {
  const lo = normalizeBound(type, min, "min");
  const hi = normalizeBound(type, max, "max");
  if (!lo && !hi) return false;
  const candidate = type === "time" ? formatTimeToIso(hour, minute) : dateIso ? `${dateIso}T${formatTimeToIso(hour, minute)}` : "";
  if (!candidate) return false;
  if (lo && candidate < lo) return true;
  if (hi && candidate > hi) return true;
  return false;
}

/** Kẹp giờ/phút vào trong biên min/max khi đổi ngày hoặc giờ mà tổ hợp mới vượt biên. */
export function clampTimeToBounds(
  type: "datetime-local" | "time",
  dateIso: string | undefined,
  hour: number,
  minute: number,
  min?: string,
  max?: string,
): { hour: number; minute: number } {
  const lo = normalizeBound(type, min, "min");
  const hi = normalizeBound(type, max, "max");
  const candidate = type === "time" ? formatTimeToIso(hour, minute) : dateIso ? `${dateIso}T${formatTimeToIso(hour, minute)}` : "";
  if (!candidate) return { hour, minute };
  if (lo && candidate < lo) {
    const t = parseIsoTime(type === "time" ? lo : lo.slice(11, 16));
    if (t) return t;
  }
  if (hi && candidate > hi) {
    const t = parseIsoTime(type === "time" ? hi : hi.slice(11, 16));
    if (t) return t;
  }
  return { hour, minute };
}

/** Biên tháng bắt đầu/kết thúc cho danh sách thả xuống chọn năm (đủ xa cho ngày sinh lẫn sự kiện tương lai). */
export function getCalendarNavBounds(
  minDate: Date | undefined,
  maxDate: Date | undefined,
  focusDate: Date | undefined,
  today: Date,
): { startMonth: Date; endMonth: Date } {
  const refYear = today.getFullYear();
  const focusYear = focusDate?.getFullYear();
  const startMonth = minDate
    ? makeLocalDate(minDate.getFullYear(), minDate.getMonth() + 1, 1)
    : makeLocalDate(Math.min(refYear - 100, focusYear ?? refYear), 1, 1);
  const endMonth = maxDate
    ? makeLocalDate(maxDate.getFullYear(), maxDate.getMonth() + 1, 1)
    : makeLocalDate(Math.max(refYear + 20, focusYear ?? refYear), 12, 1);
  return { startMonth, endMonth };
}

export function getNowIso(type: DateTimeMode, now = new Date()): string {
  if (type === "date") return formatDateToIso(now);
  if (type === "time") return formatTimeToIso(now.getHours(), now.getMinutes());
  return formatDateTimeToIso(now, now.getHours(), now.getMinutes());
}
