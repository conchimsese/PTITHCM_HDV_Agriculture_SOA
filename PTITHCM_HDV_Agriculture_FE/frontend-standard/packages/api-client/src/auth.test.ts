import { describe, expect, it, vi } from 'vitest';
import type { Session, TokenPair } from '@agri/contracts';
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
});
