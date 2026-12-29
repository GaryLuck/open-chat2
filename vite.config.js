import { defineConfig, loadEnv } from 'vite';

// The API key is read from the OPENROUTER_API_KEY env var (shell or .env) and
// injected by the dev-server proxy, so it never reaches the browser.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const key = env.OPENROUTER_API_KEY;
  if (!key) console.warn('\n[!] OPENROUTER_API_KEY is not set. Requests will fail.\n');

  const proxy = {
    '/api/openrouter': {
      target: 'https://openrouter.ai',
      changeOrigin: true,
      rewrite: (p) => p.replace(/^\/api\/openrouter/, '/api/v1'),
      headers: { Authorization: `Bearer ${key ?? ''}`, 'X-Title': 'Local OpenRouter Chat' },
    },
  };
  return { server: { proxy }, preview: { proxy } };
});
