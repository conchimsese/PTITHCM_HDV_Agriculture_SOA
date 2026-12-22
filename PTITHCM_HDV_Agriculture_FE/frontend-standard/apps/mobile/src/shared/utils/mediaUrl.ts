import { env } from '../config/env';

const LOCAL_OR_EMULATOR_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '10.0.2.2']);
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function stripTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function tryParseHttpUrl(value: string): URL | null {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function resolveGatewayMediaUri(url: string, gatewayUrl = env.gatewayUrl): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  const base = stripTrailingSlash(gatewayUrl);
  const parsed = tryParseHttpUrl(trimmed);
  if (!parsed) {
    return `${base}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
  }
  const host = parsed.hostname.toLowerCase();
  if (LOCAL_OR_EMULATOR_HOSTS.has(host) && parsed.pathname.startsWith('/api/v1/')) {
    return `${base}${parsed.pathname}${parsed.search}`;
  }
  return trimmed;
}

export function extractGatewayApiPath(url: string, gatewayUrl = env.gatewayUrl): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/v1/')) {
    return trimmed;
  }
  const parsed = tryParseHttpUrl(trimmed);
  if (!parsed || !parsed.pathname.startsWith('/api/v1/')) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const gatewayParsed = tryParseHttpUrl(stripTrailingSlash(gatewayUrl));
  const matchesGatewayHost =
    gatewayParsed !== null && parsed.host.toLowerCase() === gatewayParsed.host.toLowerCase();
  if (LOCAL_OR_EMULATOR_HOSTS.has(host) || matchesGatewayHost) {
    return `${parsed.pathname}${parsed.search}`;
  }
  return null;
}

export function normalizeImageMime(
  mimeType?: string | null,
  fileName?: string | null,
  uri?: string | null,
): string {
  const cleaned = mimeType?.trim().toLowerCase();
  if (cleaned) {
    if (cleaned === 'image/jpg') return 'image/jpeg';
    return cleaned;
  }
  const candidate = (fileName ?? uri ?? '').toLowerCase().split('?')[0];
  if (candidate.endsWith('.png')) return 'image/png';
  if (candidate.endsWith('.webp')) return 'image/webp';
  if (candidate.endsWith('.jpg') || candidate.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/jpeg';
}

export function normalizeImageFileName(
  fileName: string | null | undefined,
  mime: string,
  fallbackBase: string,
): string {
  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  const raw = fileName?.trim();
  if (!raw) return `${fallbackBase}${ext}`;
  const safe = raw.replace(/[\\/]/g, '_');
  if (/\.(jpe?g|png|webp)$/i.test(safe)) return safe;
  return `${safe}${ext}`;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/i, '').replace(/[\r\n\s]+/g, '');
  if (!clean) return new Uint8Array(0);
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outputLength = Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  const out = new Uint8Array(outputLength);

  let outIndex = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_ALPHABET.indexOf(clean[i]);
    const c1 = BASE64_ALPHABET.indexOf(clean[i + 1]);
    const ch2 = clean[i + 2];
    const ch3 = clean[i + 3];
    const c2 = ch2 === '=' || ch2 === undefined ? 0 : BASE64_ALPHABET.indexOf(ch2);
    const c3 = ch3 === '=' || ch3 === undefined ? 0 : BASE64_ALPHABET.indexOf(ch3);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error('Dữ liệu ảnh base64 không hợp lệ.');
    }
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIndex < outputLength) out[outIndex++] = (triplet >> 16) & 0xff;
    if (outIndex < outputLength) out[outIndex++] = (triplet >> 8) & 0xff;
    if (outIndex < outputLength) out[outIndex++] = triplet & 0xff;
  }
  return out;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    result += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    result += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    result += hasB1 ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : '=';
    result += hasB2 ? BASE64_ALPHABET[triplet & 0x3f] : '=';
  }
  return result;
}

export function detectImageMimeFromBytes(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

export function createNativeMultipartImagePart(asset: {
  uri: string;
  type: string;
  name: string;
  base64?: string | null;
}): {
  uri: string;
  type: string;
  name: string;
  bytes: () => Promise<Uint8Array>;
} {
  return {
    uri: asset.uri,
    type: asset.type,
    name: asset.name,
    bytes: async () => {
      if (asset.base64) {
        return base64ToUint8Array(asset.base64);
      }
      const response = await fetch(asset.uri);
      const buffer = await response.arrayBuffer();
      return new Uint8Array(buffer);
    },
  };
}
