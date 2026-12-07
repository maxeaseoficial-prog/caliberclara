import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  server: { host: "0.0.0.0", port: 8080 },
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  plugins: [tailwindcss(), tanstackStart(), nitro(), viteReact()],
});
