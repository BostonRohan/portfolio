import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import vercel from "@astrojs/vercel";

import tailwindcss from "@tailwindcss/vite";

import icon from "astro-icon";

import react from "@astrojs/react";

import sentry from "@sentry/astro";

// https://astro.build/config
export default defineConfig({
  site: "https://bostonrohan.com",
  output: "server",
  adapter: vercel({
    imageService: true,
  }),
  integrations: [
    sentry({
      dsn: import.meta.env.SENTRY_DSN,
      sourceMapsUploadOptions: {
        project: "portfolio",
        authToken: import.meta.env.SENTRY_AUTH_TOKEN,
      },
    }),
    sitemap({
      filter: (page) =>
        !/^\/wrapped\/(designs|moderate|preview)(\/|$)/.test(
          new URL(page).pathname,
        ),
    }),
    icon(),
    react(),
  ],
  vite: {
    ssr: {
      // Keep Sentry's CommonJS require hook out of the ESM server bundle.
      // Inlining it breaks Vercel's final dependency tracing when Sentry is active.
      noExternal: ["drizzle-orm"],
    },
    plugins: [tailwindcss()],
  },
});
