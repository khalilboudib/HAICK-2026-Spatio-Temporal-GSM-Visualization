import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
const config = {
  port: 5173,
  strictPort: true,
  host: "127.0.0.1",
  proxy: { "/api": "http://127.0.0.1:8000" },
}
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: config,
  preview: config,
})
