export const SHOP_TIMEZONE = 'Asia/Ho_Chi_Minh';

export function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  const formatted = new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0,
  }).format(Math.trunc(amount));
  return `${formatted} đ`;
}

export function formatQty(value: number, unit: string): string {
  const formatted = new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0,
  }).format(value);
  return `${formatted} ${unit}`;
}

export function formatVnDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: SHOP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatVnTimeOnly(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: SHOP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatVnDateOnly(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: SHOP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Trả về YYYY-MM-DD hiện tại theo múi giờ Asia/Ho_Chi_Minh. */
export function getShopTodayIsoDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHOP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/** Tạo chuỗi ISO 8601 có múi giờ +07:00 cho sold_at và actual_time. */
export function toShopIsoWithOffset(date = new Date()): string {
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  const vnDate = new Date(vnMs);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const y = vnDate.getUTCFullYear();
  const m = pad(vnDate.getUTCMonth() + 1);
  const d = pad(vnDate.getUTCDate());
  const hh = pad(vnDate.getUTCHours());
  const mm = pad(vnDate.getUTCMinutes());
  const ss = pad(vnDate.getUTCSeconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
}

/** Chuyển giá trị từ input datetime-local (giả định giờ quán +07:00) sang ISO +07:00. */
export function localInputToShopIso(value: string): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+07:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}+07:00`;
  }
  return trimmed;
}

/** Chuyển timestamp UTC/ISO sang chuỗi cho <input type="datetime-local"> theo giờ +07:00. */
export function isoToShopDatetimeLocalInput(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

/** Sinh UUID v4 chữ thường khớp pattern OpenAPI ^[0-9a-f]{8}-...$. */
export function createLowercaseUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getDrinkImagePath(variantId: string, name: string): string {
  const lower = `${variantId} ${name}`.toLowerCase();
  if (lower.includes('ca-phe-sua') || lower.includes('cà phê sữa')) {
    return '/images/drinks/ca-phe-sua.png';
  }
  if (lower.includes('ca-phe-den') || lower.includes('cà phê đen')) {
    return '/images/drinks/ca-phe-den.png';
  }
  if (lower.includes('espresso')) {
    return '/images/drinks/espresso.png';
  }
  if (lower.includes('cappuccino')) {
    return '/images/drinks/cappuccino.png';
  }
  if (lower.includes('ca-phe-muoi') || lower.includes('cà phê muối')) {
    return '/images/drinks/ca-phe-muoi.png';
  }
  if (lower.includes('tra-sua') || lower.includes('trà sữa')) {
    return '/images/drinks/tra-sua.png';
  }
  if (lower.includes('matcha')) {
    return '/images/drinks/matcha-latte.png';
  }
  return '/images/drinks/default-coffee.svg';
}

export type DrinkCategory = 'Cà phê Việt' | 'Espresso & Ý' | 'Trà & Matcha';

export function getDrinkCategory(variantId: string, name: string): DrinkCategory {
  const lower = `${variantId} ${name}`.toLowerCase();
  if (lower.includes('espresso') || lower.includes('cappuccino')) {
    return 'Espresso & Ý';
  }
  if (lower.includes('tra-sua') || lower.includes('trà') || lower.includes('matcha')) {
    return 'Trà & Matcha';
  }
  return 'Cà phê Việt';
}

export function isSignatureDrink(variantId: string, name: string): boolean {
  const lower = `${variantId} ${name}`.toLowerCase();
  return lower.includes('muoi') || lower.includes('muối') || lower.includes('matcha');
}

export function getIngredientLabel(ingredientId: string): string {
  switch (ingredientId) {
    case 'coffee':
      return 'Cà phê';
    case 'milk':
      return 'Sữa';
    case 'tea':
      return 'Trà đen ủ';
    case 'matcha':
      return 'Bột Matcha';
    case 'cream':
      return 'Kem béo mặn';
    default:
      return ingredientId;
  }
}
