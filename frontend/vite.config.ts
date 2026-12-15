import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Every VITE_* value is copied into the JavaScript that ships to the browser.
// Stop the build if one of them holds a server-only secret.
function secretKind(value: string): string | null {
  const v = value.trim();
  if (v.startsWith('sb_secret_')) return 'a Supabase secret key';
  if (v.startsWith('sk-ant-')) return 'an Anthropic API key';
  const parts = v.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload?.role === 'service_role') return 'a Supabase service_role key';
    } catch {
      // Not a JWT
    }
  }
  return null;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_') || !value) continue;
    const kind = secretKind(value);
    if (kind) {
      throw new Error(
        `${name} holds ${kind}. VITE_ variables are public; keep this key on the server only.`
      );
    }
  }
  return {
    plugins: [react()],
    base: env.VITE_BASE_PATH || '/',
    build: {
      target: 'es2022',
    },
  };
});
