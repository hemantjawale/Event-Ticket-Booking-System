import { afterEach, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { io } from "socket.io-client";
import { api } from "./api.js";
import { session } from "./fixtures.js";
import { attachLive } from "../src/live.js";
import app from "../src/app.js";

const site = "https://gatefold.onrender.com";
afterEach(() => { vi.unstubAllEnvs(); });

it("reports database readiness on a public health endpoint", async () => {
    await api.get("/health").expect(200, { status: "ok" });
});

it("allows authenticated browser preflights only for the configured site", async () => {
    vi.stubEnv("FRONTEND_URL", site + "/");
    const preflight = (origin: string) => api.options("/api/events").set("Origin", origin)
        .set("Access-Control-Request-Method", "GET")
        .set("Access-Control-Request-Headers", "Authorization");
    const allowed = await preflight(site);
    expect.soft(allowed.status).toBe(204);
    expect.soft(allowed.headers["access-control-allow-origin"]).toBe(site);
    const other = await preflight(site + ".example.org");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
});

it("checks WebSocket origins even for valid account tokens", async () => {
    vi.stubEnv("FRONTEND_URL", site);
    const user = await session("origin");
    const server = createServer(app);
    const live = attachLive(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server failed");
    const connects = async (origin: string) => {
        const client = io("http://127.0.0.1:" + address.port, {
            transports: ["websocket"], extraHeaders: { Origin: origin }, reconnection: false,
            auth: { token: user.Authorization.slice(7) },
        });
        try {
            return await new Promise<boolean>(resolve => {
                client.once("connect", () => resolve(true));
                client.once("connect_error", () => resolve(false));
            });
        } finally { client.disconnect(); }
    };
    try {
        expect(await connects(site)).toBe(true);
        expect(await connects("https://other.example.org")).toBe(false);
    } finally { await live.close(); }
});
