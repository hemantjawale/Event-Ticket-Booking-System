import { expect, it } from "vitest";
import { api, credentials } from "./api.js";
import { fixture, session } from "./fixtures.js";

it("registers a host who can publish and manage only their own events", async () => {
    const data = credentials("host");
    const created = await api.post("/api/auth/register").send({ ...data, host: true }).expect(201);
    expect(created.body.role).toBe("host");
    const { body } = await api.post("/api/auth/login").send(data).expect(200);
    expect(body.user.role).toBe("host");
    const host = { Authorization: "Bearer " + body.token };
    const admin = await session("owner", true);
    const events = "/api/events";
    const other = await api.post(events).set(admin).send(fixture("OTHER")).expect(201);
    const foreign = events + "/" + other.body.id;
    await api.put(foreign).set(host).send({ name: "Hijack" }).expect(404);
    await api.post(foreign + "/add-seats").set(host).send({ seats: 1 }).expect(404);
    await api.delete(foreign).set(host).expect(404);
    await api.post(events).set(host).send({ ...fixture("FAKE"), owner: body.user.id }).expect(400);
    const own = await api.post(events).set(host).send(fixture("MINE")).expect(201);
    const path = events + "/" + own.body.id;
    expect((await api.get(events).set(host)).body).toHaveLength(2);
    expect((await api.get(events + "/managed").set(host)).body).toEqual([own.body]);
    expect((await api.get(events + "/managed").set(admin)).body).toHaveLength(2);
    await api.put(path).set(host).send({ name: "Encore" }).expect(200);
    await api.post(path + "/add-seats").set(host).send({ seats: 1 }).expect(200);
    await api.put(path).set(admin).send({ name: "Updated" }).expect(200);
    await api.delete(path).set(host).expect(204);
}, 30000);

it("lets an existing attendee enable hosting for their own account only", async () => {
    const user = await session("attendee");
    const enable = "/api/auth/host";
    await api.post(enable).expect(401);
    await api.get("/api/events/managed").set(user).expect(403);
    await api.post(enable).set(user).send({ role: "admin" }).expect(400);
    const result = await api.post(enable).set(user).expect(200);
    expect(result.body).toMatchObject({ role: "host", email: "attendee@example.org" });
    await api.post("/api/events").set(user).send(fixture("NEW")).expect(201);
    const admin = await session("admin", true);
    expect((await api.post(enable).set(admin)).body.role).toBe("admin");
}, 30000);
