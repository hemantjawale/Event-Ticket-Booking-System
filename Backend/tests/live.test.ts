import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import app from "../src/app.js";
import { api } from "./api.js";
import { fixture, session } from "./fixtures.js";

it("notifies another client of committed inventory changes without sending personal data", async () => {
    const { attachLive } = await import("../src/live.js");
    const { io } = await import("socket.io-client");
    const admin = await session("live", true);
    const server = createServer(app);
    const live = attachLive(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test port");
    const client = io("http://127.0.0.1:" + address.port, { transports: ["websocket"], auth: { token: admin.Authorization.slice(7) } });
    try {
        await new Promise<void>((resolve, reject) => {
            client.once("connect", () => resolve());
            client.once("connect_error", reject);
        });
        const update = new Promise<unknown>(resolve => client.once("availability", resolve));
        await api.post("/api/events").set(admin).send(fixture("LIVE")).expect(201);
        expect(await update).toEqual({ refresh: true });
    } finally {
        client.disconnect();
        await live.close();
    }
}, 15000);
