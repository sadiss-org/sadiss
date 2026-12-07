/// <reference types="vitest" />
import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import vue from "@vitejs/plugin-vue"
import svgLoader from "vite-svg-loader"

// https://vitejs.dev/config/
export default defineConfig({
  base: "/admin",
  // `@server` is the server, for the upload part names both sides use.
  resolve: {
    alias: {
      "@server": fileURLToPath(new URL("../server", import.meta.url)),
    },
  },
  plugins: [
    vue(),
    svgLoader({
      svgo: false,
    }),
  ],
  test: {
    globals: true,
    environment: "jsdom",
  },
})
