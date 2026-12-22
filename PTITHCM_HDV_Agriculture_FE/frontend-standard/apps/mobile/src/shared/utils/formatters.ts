export function formatVND(value: number | string | null | undefined): string {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (numeric === null || numeric === undefined || !Number.isFinite(numeric)) return '0 ₫';
  return `${Math.round(numeric).toLocaleString('vi-VN')} ₫`;
}

export function formatArea(m2: number | string | null | undefined): string {
  const numeric = typeof m2 === 'string' ? Number(m2) : m2;
  if (numeric === null || numeric === undefined || !Number.isFinite(numeric)) return '—';
  return `${numeric.toLocaleString('vi-VN')} m²`;
}

export function formatYield(kg: number | string | null | undefined): string {
  const numeric = typeof kg === 'string' ? Number(kg) : kg;
  if (numeric === null || numeric === undefined || !Number.isFinite(numeric)) return '—';
  if (numeric >= 1000) {
    const tons = numeric / 1000;
    return `${tons.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn`;
  }
  return `${numeric.toLocaleString('vi-VN')} kg`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('vi-VN');
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('vi-VN');
}

export function shortCode(id: string, len = 6): string {
  return id.slice(-len).toUpperCase();
}
