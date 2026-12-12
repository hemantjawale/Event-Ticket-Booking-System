import { expect, it, vi } from "vitest";

const { connectDatabase, listen } = vi.hoisted(() => ({
    connectDatabase: vi.fn(),
    listen: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({ connectDatabase }));
vi.mock("../src/app.js", () => ({ default: { listen } }));

it("aborts startup without listening when the database connection fails", async () => {
    const failure = new Error("Database unavailable");
    connectDatabase.mockRejectedValueOnce(failure);

    await expect.soft(import("../src/server.js")).rejects.toBe(failure);

    expect.soft(connectDatabase).toHaveBeenCalledOnce();
    expect(listen).not.toHaveBeenCalled();
});
