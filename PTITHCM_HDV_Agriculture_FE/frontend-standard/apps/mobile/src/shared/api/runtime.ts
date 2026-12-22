import { QueryClient } from '@tanstack/react-query';
import {
  createApiClient,
  createAuthApi,
  createChatApi,
  createPaymentsApi,
  createSingleFlightRefresh,
  createTradingApi,
  getSession,
  setSession,
  setTokenPair,
} from '@agri/api-client';
import { env } from '../config/env';
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});
export const refreshAccessToken = createSingleFlightRefresh({
  getSession,
  setTokenPair,
  refresh: (refreshToken) => authApi.refresh(refreshToken),
});
export const http = createApiClient({
  baseUrl: env.gatewayUrl,
  getAccessToken: () => getSession()?.tokens?.accessToken,
  refreshAccessToken,
  onUnauthorized: (sentToken) => {
    if (getSession()?.tokens?.accessToken !== sentToken) return;
    queryClient.clear();
    setSession(null);
  },
});
export const authApi = createAuthApi(http);
export const chatApi = createChatApi(http);
export const paymentsApi = createPaymentsApi(http);
export const tradingApi = createTradingApi(http);
