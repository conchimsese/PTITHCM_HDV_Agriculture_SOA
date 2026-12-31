import {
  tokenPairSchema,
  type LoginRequest,
  type RegisterRequest,
  type RegisterResponse,
  type Session,
  type TokenPair,
  type VerificationChannel,
} from '@agri/contracts';
import type { ApiClient } from './http';
export const createAuthApi = (http: ApiClient) => ({
  register: (body: RegisterRequest) =>
    http.request<RegisterResponse>('/api/v1/auth/register', { method: 'POST', body, auth: false }),
  verifyEmail: (email: string, otp: string) =>
    http.request('/api/v1/auth/verify-email', {
      method: 'POST',
      body: { email, otp },
      auth: false,
    }),
  verifyOtp: (destination: string, otp: string) =>
    http.request('/api/v1/auth/verify-otp', {
      method: 'POST',
      body: { destination, otp },
      auth: false,
    }),
  resendVerification: (email: string) =>
    http.request('/api/v1/auth/resend-verification', {
      method: 'POST',
      body: { email },
      auth: false,
    }),
  resendOtp: (destination: string, channel?: VerificationChannel) =>
    http.request('/api/v1/auth/resend-otp', {
      method: 'POST',
      body: { destination, ...(channel ? { channel } : {}) },
      auth: false,
    }),
  forgotPassword: (destination: string, channel?: VerificationChannel) =>
    http.request('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { destination, ...(channel ? { channel } : {}) },
      auth: false,
    }),
  resetPassword: (destination: string, otp: string, newPassword: string) =>
    http.request<{ status: string }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: { destination, otp, newPassword },
      auth: false,
    }),
  login: (body: LoginRequest) =>
    http.request('/api/v1/auth/login', {
      method: 'POST',
      body,
      auth: false,
      schema: tokenPairSchema,
    }),
  refresh: (refreshToken: string) =>
    http.request<TokenPair>('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
      auth: false,
      schema: tokenPairSchema,
    }),
  logout: (refreshToken: string) =>
    http.request('/api/v1/auth/logout', {
      method: 'POST',
      body: { refreshToken },
    }),
});

export function createSingleFlightRefresh(deps: {
  getSession: () => Session | null;
  setTokenPair: (tokens: TokenPair) => void;
  refresh: (refreshToken: string) => Promise<TokenPair>;
}) {
  let inFlight: { forToken: string; accountId: string; promise: Promise<string | null> } | null =
    null;
  let recentRefresh: { fromToken: string; toToken: string; accountId: string } | null = null;

  return (sentToken: string | undefined): Promise<string | null> => {
    if (!sentToken) return Promise.resolve(null);
    const current = deps.getSession();
    if (!current?.tokens?.refreshToken) return Promise.resolve(null);

    if (
      recentRefresh &&
      recentRefresh.fromToken === sentToken &&
      recentRefresh.accountId === current.accountId &&
      current.tokens.accessToken === recentRefresh.toToken
    ) {
      return Promise.resolve(current.tokens.accessToken);
    }

    if (inFlight && inFlight.forToken === sentToken && inFlight.accountId === current.accountId) {
      return inFlight.promise;
    }

    if (current.tokens.accessToken !== sentToken) return Promise.resolve(null);

    const expectedAccountId = current.accountId;
    const expectedRefreshToken = current.tokens.refreshToken;

    const currentFlight: {
      forToken: string;
      accountId: string;
      promise: Promise<string | null>;
    } = {
      forToken: sentToken,
      accountId: expectedAccountId,
      promise: Promise.resolve(null),
    };

    const promise = (async (): Promise<string | null> => {
      try {
        const nextTokens = await deps.refresh(expectedRefreshToken);
        const latest = deps.getSession();
        if (
          !latest?.tokens ||
          latest.accountId !== expectedAccountId ||
          latest.tokens.refreshToken !== expectedRefreshToken
        ) {
          return null;
        }
        deps.setTokenPair(nextTokens);
        recentRefresh = {
          fromToken: sentToken,
          toToken: nextTokens.accessToken,
          accountId: nextTokens.accountId,
        };
        return nextTokens.accessToken;
      } catch {
        return null;
      } finally {
        if (inFlight === currentFlight) {
          inFlight = null;
        }
      }
    })();

    currentFlight.promise = promise;
    inFlight = currentFlight;
    return promise;
  };
}
