import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // Tailwind v4 é plugin do Vite (não há tailwind.config.*); o tema vive em
  // src/assets/styles.css.
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'Kick Chat Bot',
    permissions: ['storage', 'alarms', 'tabs'],
    // Todo HTTP para a Kick sai do content script (o SW leva 403 do Cloudflare).
    host_permissions: ['https://kick.com/*', 'https://*.kick.com/*'],
  },
});
