import { expect, it, vi } from "vitest";

const { server, attachLive, connectDatabase } = vi.hoisted(() => ({
    server: {}, attachLive: vi.fn(), connectDatabase: vi.fn(),
}));
vi.mock("../src/config/database.js", () => ({ connectDatabase }));
vi.mock("../src/app.js", () => ({ default: { listen: () => server } }));
vi.mock("../src/live.js", () => ({ attachLive }));

it("attaches availability updates to the running HTTP server after database startup", async () => {
    const timer = vi.spyOn(global, "setInterval").mockReturnValue({ unref() {} } as NodeJS.Timeout);
    try {
        await import("../src/server.js");
        expect(attachLive).toHaveBeenCalledExactlyOnceWith(server);
        expect(connectDatabase).toHaveBeenCalledBefore(attachLive);
    } finally {
        timer.mockRestore();
    }
});
