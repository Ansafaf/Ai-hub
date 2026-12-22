import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { defineConfig, loadEnv } from "vite";

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }) => {
  const dev = command === "serve" && !isPreview;
  const port = dev ? loadEnv(mode, "../backend-server", "PORT").PORT : undefined;
  return {
    server: dev ? {
      proxy: { "/api": `http://127.0.0.1:${Number(port || 4000)}` },
    } : undefined,
    plugins: [
      tailwindcss(),
      react(),
      babel({ presets: [reactCompilerPreset()] }),
    ],
  };
});
