import { expect, it } from "vitest";
import { accounts, api, credentials } from "./api.js";

const user = credentials("attendee");
const register = "/api/auth/register";
const login = "/api/auth/login";

it("stores a bcrypt hash, normalizes email and never returns credentials", async () => {
    const { body } = await api.post(register).send({ ...user, email: user.email.toUpperCase() }).expect(201);
    expect(body).toEqual({ id: expect.any(String), email: user.email, role: "user" });
    const record = await accounts.findOne({ email: user.email });
    expect(record?.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(record).not.toHaveProperty("password");
    await api.post(register).send(user).expect(409);
});

it("rejects invalid registration data and role escalation", async () => {
    for (const data of [{ email: "invalid" }, { password: "short" }, { role: "admin" }]) {
        await api.post(register).send({ ...credentials("invalid"), ...data }).expect(400);
    }
    expect(await accounts.countDocuments({ email: "invalid@example.org" })).toBe(0);
});

it("issues an expiring signed token for valid credentials only", async () => {
    const valid = credentials("login");
    await api.post(register).send(valid).expect(201);
    const { body } = await api.post(login).send(valid).expect(200);
    expect(body.user).toEqual({ id: expect.any(String), email: valid.email, role: "user" });
    const payload = JSON.parse(Buffer.from(body.token.split(".")[1], "base64url").toString());
    expect(payload.sub).toBe(body.user.id);
    expect(payload.exp).toBeGreaterThan(Date.now() / 1000);
    const wrong = await api.post(login).send({ ...valid, password: user.password }).expect(401);
    const unknown = await api.post(login).send(credentials("unknown")).expect(401);
    expect(wrong.body.error).toBeTruthy();
    expect(wrong.body).toEqual(unknown.body);
});
