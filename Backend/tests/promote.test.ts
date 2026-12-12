import { expect, it } from "vitest";
import { api, credentials } from "./api.js";

it("promotes only an existing account for administrative access", async () => {
    const user = credentials("organiser");
    await api.post("/api/auth/register").send(user).expect(201);
    const { promote } = await import("../src/promote.js");
    await expect(promote("missing@example.org")).rejects.toThrow(/not found/i);
    await promote(user.email);
    const login = await api.post("/api/auth/login").send(user).expect(200);
    expect(login.body.user.role).toBe("admin");
});
