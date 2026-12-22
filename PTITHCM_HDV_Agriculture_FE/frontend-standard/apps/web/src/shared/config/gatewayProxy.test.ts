import { describe, expect, it, vi } from 'vitest';
import { resolveDevProxyTarget, resolveWebGatewayUrl } from './gatewayProxy';

describe('gatewayProxy helpers', () => {
  describe('resolveWebGatewayUrl', () => {
    it('returns empty string for localhost:8080 in dev so Vite proxy is used', () => {
      expect(resolveWebGatewayUrl('http://localhost:8080', true)).toBe('');
      expect(resolveWebGatewayUrl('http://127.0.0.1:8080/', true)).toBe('');
      expect(resolveWebGatewayUrl('http://[::1]:8080', true)).toBe('');
    });

    it('preserves localhost:8080 in production builds', () => {
      expect(resolveWebGatewayUrl('http://localhost:8080', false)).toBe('http://localhost:8080');
    });

    it('preserves custom remote gateway URLs in dev and prod', () => {
      expect(resolveWebGatewayUrl('https://api.example.com', true)).toBe('https://api.example.com');
      expect(resolveWebGatewayUrl('https://api.example.com', false)).toBe(
        'https://api.example.com',
      );
    });
  });

  describe('resolveDevProxyTarget', () => {
    it('skips non-gateway HTML 404 responses and selects api-gateway health endpoint', async () => {
      const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = String(input);
        if (url === 'http://127.0.0.1:8080/health') {
          return new Response('<html>404 Not Found</html>', {
            status: 404,
            headers: { 'content-type': 'text/html' },
          });
        }
        if (url === 'http://[::1]:8080/health') {
          return Response.json({ status: 'UP', service: 'api-gateway' });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const target = await resolveDevProxyTarget({
        configuredUrl: 'http://localhost:8080',
        fetchImpl,
      });

      expect(target).toBe('http://[::1]:8080');
      expect(fetchImpl).toHaveBeenCalledWith(
        'http://[::1]:8080/health',
        expect.objectContaining({ headers: { Accept: 'application/json' } }),
      );
    });

    it('falls back to 127.0.0.1 when IPv6 loopback fails and IPv4 serves api-gateway', async () => {
      const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = String(input);
        if (url === 'http://[::1]:8080/health') {
          throw new TypeError('connect ECONNREFUSED');
        }
        if (url === 'http://127.0.0.1:8080/health') {
          return Response.json({ status: 'UP', service: 'api-gateway' });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const target = await resolveDevProxyTarget({
        configuredUrl: 'http://localhost:8080',
        fetchImpl,
      });

      expect(target).toBe('http://127.0.0.1:8080');
    });

    it('skips non-api-gateway 200 JSON responses on conflicting loopback candidate', async () => {
      const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
        const url = String(input);
        if (url === 'http://[::1]:8080/health') {
          return Response.json({ status: 'UP', service: 'other-service' });
        }
        if (url === 'http://127.0.0.1:8080/health') {
          return Response.json({ status: 'UP', service: 'api-gateway' });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const target = await resolveDevProxyTarget({
        configuredUrl: 'http://localhost:8080',
        fetchImpl,
      });

      expect(target).toBe('http://127.0.0.1:8080');
    });

    it('respects overrideTarget directly without probing', async () => {
      const fetchImpl = vi.fn<typeof fetch>();

      const target = await resolveDevProxyTarget({
        configuredUrl: 'http://localhost:8080',
        overrideTarget: 'http://[::1]:18080/',
        fetchImpl,
      });

      expect(target).toBe('http://[::1]:18080');
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('preserves non-local URLs without probing', async () => {
      const fetchImpl = vi.fn<typeof fetch>();

      const target = await resolveDevProxyTarget({
        configuredUrl: 'https://api.example.com/',
        fetchImpl,
      });

      expect(target).toBe('https://api.example.com');
      expect(fetchImpl).not.toHaveBeenCalled();
    });
  });
});
