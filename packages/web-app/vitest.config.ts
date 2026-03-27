import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "web-app",
    passWithNoTests: true,
  },
});
