const LOCAL_GATEWAY_PORT_8080_REGEX = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):8080\/?$/i;
const LOCAL_LOOPBACK_URL_REGEX = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):(\d+)\/?$/i;

export function resolveWebGatewayUrl(raw: string, isDev: boolean): string {
  const trimmed = raw.trim();
  if (isDev && LOCAL_GATEWAY_PORT_8080_REGEX.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export interface ResolveDevProxyTargetOptions {
  configuredUrl?: string;
  overrideTarget?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function resolveDevProxyTarget(
  options: ResolveDevProxyTargetOptions = {},
): Promise<string> {
  const configuredUrl = (options.configuredUrl ?? 'http://localhost:8080')
    .trim()
    .replace(/\/$/, '');
  const overrideTarget = options.overrideTarget?.trim();
  if (overrideTarget) {
    return overrideTarget.replace(/\/$/, '');
  }

  const match = LOCAL_LOOPBACK_URL_REGEX.exec(configuredUrl);
  if (!match) {
    return configuredUrl;
  }

  const port = match[2];
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 800;

  const candidates = Array.from(
    new Set([`http://[::1]:${port}`, `http://127.0.0.1:${port}`, `http://localhost:${port}`]),
  );

  for (const candidate of candidates) {
    try {
      const response = await fetchImpl(`${candidate}/health`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) continue;
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) continue;
      const data: unknown = await response.json();
      if (data && typeof data === 'object' && 'service' in data && data.service === 'api-gateway') {
        return candidate;
      }
    } catch {
      // Try next loopback candidate.
    }
  }

  return configuredUrl;
}
