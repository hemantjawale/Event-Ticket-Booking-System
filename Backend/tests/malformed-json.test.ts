import request from "supertest";
import { expect, it } from "vitest";
import app from "../src/app.js";

it("returns a JSON error with status 400 for malformed JSON", async () => {
    const response = await request(app)
        .post("/api/auth/register")
        .set("Content-Type", "application/json")
        .send('{"email":');

    expect(response.status).toBe(400);
    expect(response.type).toBe("application/json");
    expect(response.body).toHaveProperty("error", expect.any(String));
});
