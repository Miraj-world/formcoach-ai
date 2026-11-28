import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTPS is required for the phone camera (getUserMedia) on anything but localhost.
// basicSsl makes a self-signed cert; the phone shows a warning you accept once.
// `npm run dev:http` (mode "http") skips HTTPS: fine on the laptop, since localhost counts as secure.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'http' ? [] : [basicSsl()],
  server: { port: 5173 },
  preview: { port: 4173 },
}));
