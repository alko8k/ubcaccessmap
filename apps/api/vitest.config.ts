import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Files that share the test database would delete rows from under each other.
    fileParallelism: !process.env.TEST_DATABASE_URL,
  },
});
