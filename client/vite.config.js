import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
  // Carga .env desde la RAÍZ del proyecto (un nivel arriba de /client)
  const envDir = path.resolve(__dirname, "..");
  const env = loadEnv(mode, envDir, "");

  return {
    plugins: [react()],
    envDir,
    server: {
      host: "0.0.0.0", // ✅ permite acceso desde otra PC en la red
      port: Number(env.VITE_DEV_PORT || 5176),
      strictPort: true,
      proxy: {
        "/api": {
          target: env.VITE_API_URL || "http://localhost:4086",
          changeOrigin: true,
        },
      },
    },
  };
});
