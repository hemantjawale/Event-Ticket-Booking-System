import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        setupFiles: ["./tests/isolate-payments.ts"],
        globalSetup: "./tests/setup-mongodb.ts",
        coverage: {
            provider: "v8",
            include: ["src/**/*.ts"],
            reporter: ["text", "html", "json-summary"],
        },
    },
});
