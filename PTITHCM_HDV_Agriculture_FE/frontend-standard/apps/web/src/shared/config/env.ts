import { resolveWebGatewayUrl } from './gatewayProxy';

export const env = {
  gatewayUrl: resolveWebGatewayUrl(
    import.meta.env.VITE_GATEWAY_URL ?? 'http://localhost:8080',
    import.meta.env.DEV,
  ),
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  googleLoginPath: import.meta.env.VITE_GOOGLE_LOGIN_PATH || '/api/v1/auth/google',
};
