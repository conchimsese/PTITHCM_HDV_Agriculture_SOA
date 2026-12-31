import { describe, expect, it, vi } from 'vitest';
import type { Session, TokenPair } from '@agri/contracts';
import { registrationRequest } from '@agri/contracts';
import { createAuthApi, createSingleFlightRefresh } from './auth';
import { createApiClient } from './http';

const accountA = '11111111-1111-4111-8111-111111111111';
const accountB = '22222222-2222-4222-8222-222222222222';

function makeTokens(overrides: Partial<TokenPair> = {}): TokenPair {
  return {
    accountId: accountA,
    role: 'FARMER',
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    tokenType: 'Bearer',
    expiresIn: 900,
    ...overrides,
  };
}

function makeSession(tokens: TokenPair | null): Session | null {
  if (!tokens) return null;
  return {
    accountId: tokens.accountId,
    role: tokens.role,
    tokens,
    isDemo: false,
  };
}

describe('authApi & single-flight refresh', () => {
  it('calls POST /api/v1/auth/refresh without Authorization header and validates TokenPair', async () => {
    const fresh = makeTokens({ accessToken: 'access-2', refreshToken: 'refresh-2' });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(fresh));
    const http = createApiClient({
      baseUrl: 'https://gateway.example.test',
      getAccessToken: () => 'expired-access',
      fetchImpl,
    });
    const authApi = createAuthApi(http);

    const result = await authApi.refresh('refresh-1');
    expect(result).toEqual(fresh);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://gateway.example.test/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'refresh-1' }),
        credentials: 'omit',
      }),
    );
    expect(fetchImpl.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
  });

  it('deduplicates concurrent 401 calls and reuses rotated token for late 401s', async () => {
    let session = makeSession(makeTokens());
    const fresh = makeTokens({ accessToken: 'access-2', refreshToken: 'refresh-2' });

    let resolveRefresh!: (tokens: TokenPair) => void;
    const refreshMock = vi.fn(
      () =>
        new Promise<TokenPair>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const setTokenPair = vi.fn((tokens: TokenPair) => {
      session = makeSession(tokens);
    });

    const refreshAccessToken = createSingleFlightRefresh({
      getSession: () => session,
      setTokenPair,
      refresh: refreshMock,
    });

    const p1 = refreshAccessToken('access-1');
    const p2 = refreshAccessToken('access-1');
    const p3 = refreshAccessToken('access-1');

    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).toHaveBeenCalledWith('refresh-1');

    resolveRefresh(fresh);
    const results = await Promise.all([p1, p2, p3]);
    expect(results).toEqual(['access-2', 'access-2', 'access-2']);
    expect(setTokenPair).toHaveBeenCalledTimes(1);
    expect(setTokenPair).toHaveBeenCalledWith(fresh);

    const lateResult = await refreshAccessToken('access-1');
    expect(lateResult).toBe('access-2');
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('discards refresh response if user logged out or switched accounts while in flight', async () => {
    let session = makeSession(makeTokens());
    let resolveRefresh!: (tokens: TokenPair) => void;
    const refreshMock = vi.fn(
      () =>
        new Promise<TokenPair>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const setTokenPair = vi.fn((tokens: TokenPair) => {
      session = makeSession(tokens);
    });

    const refreshAccessToken = createSingleFlightRefresh({
      getSession: () => session,
      setTokenPair,
      refresh: refreshMock,
    });

    const inFlightLogout = refreshAccessToken('access-1');
    session = null;
    resolveRefresh(makeTokens({ accessToken: 'access-2', refreshToken: 'refresh-2' }));
    await expect(inFlightLogout).resolves.toBeNull();
    expect(setTokenPair).not.toHaveBeenCalled();

    session = makeSession(makeTokens({ accessToken: 'access-a', refreshToken: 'refresh-a' }));
    let resolveSwitch!: (tokens: TokenPair) => void;
    refreshMock.mockImplementationOnce(
      () =>
        new Promise<TokenPair>((resolve) => {
          resolveSwitch = resolve;
        }),
    );
    const inFlightSwitch = refreshAccessToken('access-a');
    session = makeSession(
      makeTokens({
        accountId: accountB,
        role: 'TRADER',
        accessToken: 'access-b',
        refreshToken: 'refresh-b',
      }),
    );
    resolveSwitch(makeTokens({ accessToken: 'access-a2', refreshToken: 'refresh-a2' }));
    await expect(inFlightSwitch).resolves.toBeNull();
    expect(setTokenPair).not.toHaveBeenCalled();
  });

  it('returns null cleanly when refresh fails', async () => {
    const session = makeSession(makeTokens());
    const setTokenPair = vi.fn();
    const refreshAccessToken = createSingleFlightRefresh({
      getSession: () => session,
      setTokenPair,
      refresh: vi.fn().mockRejectedValue(new Error('INVALID_REFRESH_TOKEN')),
    });

    await expect(refreshAccessToken('access-1')).resolves.toBeNull();
    expect(setTokenPair).not.toHaveBeenCalled();
  });

  it('supports verifyOtp and resendOtp for phone SMS and email verification', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ status: 'ACTIVE' }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    const http = createApiClient({
      baseUrl: 'https://gateway.example.test',
      getAccessToken: () => undefined,
      fetchImpl,
    });
    const authApi = createAuthApi(http);

    await authApi.verifyOtp('0912345678', '123456');
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      'https://gateway.example.test/api/v1/auth/verify-otp',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ destination: '0912345678', otp: '123456' }),
      }),
    );

    await authApi.resendOtp('0912345678', 'SMS');
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      'https://gateway.example.test/api/v1/auth/resend-otp',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ destination: '0912345678', channel: 'SMS' }),
      }),
    );
  });

  it('builds registration payloads for phone-only, email-only, and both contacts', () => {
    const phoneOnly = registrationRequest({
      name: 'Nông dân A',
      phone: '0912 345 678',
      email: '',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      role: 'FARMER',
    });
    expect(phoneOnly.username).toBe('0912345678');
    expect(phoneOnly.email).toBeUndefined();
    expect(phoneOnly.verificationChannel).toBe('SMS');

    const emailOnly = registrationRequest({
      name: 'Thương lái B',
      phone: '',
      email: 'TraderB@Gmail.com',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      role: 'TRADER',
    });
    expect(emailOnly.username).toBe('traderb@gmail.com');
    expect(emailOnly.phone).toBeUndefined();
    expect(emailOnly.verificationChannel).toBe('EMAIL');

    const both = registrationRequest({
      name: 'Nông dân C',
      phone: '+84987654321',
      email: 'farmerC@gmail.com',
      verificationChannel: 'EMAIL',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      role: 'FARMER',
    });
    expect(both.phone).toBe('0987654321');
    expect(both.email).toBe('farmerc@gmail.com');
    expect(both.verificationChannel).toBe('EMAIL');
  });

  it('calls forgotPassword and resetPassword without Authorization header', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ status: 'PASSWORD_RESET' }));
    const http = createApiClient({
      baseUrl: 'https://gateway.example.test',
      getAccessToken: () => 'should-not-send',
      fetchImpl,
    });
    const authApi = createAuthApi(http);

    await authApi.forgotPassword('farmer@example.com');
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      'https://gateway.example.test/api/v1/auth/forgot-password',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ destination: 'farmer@example.com' }),
        credentials: 'omit',
      }),
    );
    expect(fetchImpl.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');

    await authApi.resetPassword('farmer@example.com', '123456', 'NewPass@123');
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      'https://gateway.example.test/api/v1/auth/reset-password',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          destination: 'farmer@example.com',
          otp: '123456',
          newPassword: 'NewPass@123',
        }),
        credentials: 'omit',
      }),
    );
    expect(fetchImpl.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization');
  });
});
