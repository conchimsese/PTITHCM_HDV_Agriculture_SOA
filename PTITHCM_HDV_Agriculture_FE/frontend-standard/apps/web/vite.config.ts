import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveDevProxyTarget } from './src/shared/config/gatewayProxy';

export default defineConfig(async ({ command, mode }) => {
  const loadedEnv = loadEnv(mode, '.', '');
  const gatewayTarget =
    command === 'serve'
      ? await resolveDevProxyTarget({
          configuredUrl: loadedEnv.VITE_GATEWAY_URL || 'http://localhost:8080',
          overrideTarget: loadedEnv.VITE_DEV_PROXY_TARGET,
        })
      : (loadedEnv.VITE_GATEWAY_URL || 'http://localhost:8080').replace(/\/$/, '');

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: gatewayTarget,
          changeOrigin: true,
        },
        '/ws': {
          target: gatewayTarget,
          ws: true,
          changeOrigin: true,
        },
      },
    },
    preview: { port: 4173 },
  };
});
