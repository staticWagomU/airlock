import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "web-app",
    environment: "jsdom",
    passWithNoTests: true,
  },
});
