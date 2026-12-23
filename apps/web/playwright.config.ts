import { defineConfig } from "@playwright/test";

const apiPort = process.env.E2E_API_PORT ?? "4000";
const webPort = process.env.E2E_WEB_PORT ?? "5173";
const apiUrl = `http://localhost:${apiPort}`;
const webUrl = `http://localhost:${webPort}`;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: webUrl,
    trace: "off",
  },
  webServer: [
    {
      command: "npm run dev --workspace=api",
      url: `${apiUrl}/api/health/ready`,
      env: { PORT: apiPort, API_ORIGIN: apiUrl, WEB_ORIGIN: webUrl },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npm run dev --workspace=web -- --port ${webPort} --strictPort`,
      url: webUrl,
      env: { API_PROXY_TARGET: apiUrl },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
