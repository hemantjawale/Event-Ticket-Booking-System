import { beforeAll, expect, it } from "vitest";
import mongoose from "mongoose";
import { api } from "./api.js";
import { fixture, session } from "./fixtures.js";

let host: { Authorization: string }, a: typeof host, b: typeof host;
beforeAll(async () => {
    [host, a, b] = await Promise.all([session("host", true), session("alice"), session("bob")]);
}, 20000);
const events = "/api/events";
const layout = { rows: 2, columns: 3 };
const create = async (code: string, seats = 6) => {
    const result = await api.post(events).set(host).send({ ...fixture(code), seats, ...(seats === 6 && { layout }) }).expect(201);
    return events + "/" + result.body.id;
};
const get = async (url: string, user = a) => (await api.get(events).set(user).expect(200)).body
    .find((event: { id: string }) => url.endsWith(event.id));
const cancel = (id: string) => api.post("/api/bookings/" + id + "/cancel").set(a).expect(200);
const choice = { tickets: 2, seatIds: ["A1", "B2"] };

it("validates fixed capacity and seat IDs and arbitrates simultaneous claims", async () => {
    await api.post(events).set(host).send({ ...fixture("BAD"), layout }).expect(400);
    const url = await create("CINEMA");
    await api.post(url + "/add-seats").set(host).send({ seats: 1 }).expect(409);
    for (const seatIds of [undefined, ["A1"], ["A1", "A1"], ["A4", "B1"], ["C1", "A1"]]) {
        await api.post(url + "/book").set(a).send({ tickets: 2, seatIds }).expect(400);
    }
    const results = await Promise.all([
        api.post(url + "/book").set(a).send(choice),
        api.post(url + "/reservations").set(b).send(choice),
    ]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await get(url)).toMatchObject({ seats: 4, layout, occupied: choice.seatIds });
});

it("preserves seat assignments on confirmation and frees them on expiry, release and cancellation", async () => {
    const url = await create("HELD");
    const hold = async () => "/api/reservations/" + (await api.post(url + "/reservations").set(a).send(choice).expect(201)).body.id;
    await api.delete(await hold()).set(a).expect(204);
    const expired = await hold();
    await mongoose.connection.collection("reservations").updateOne({ _id: new mongoose.Types.ObjectId(expired.split("/").pop()) },
        { $set: { expiresAt: new Date(0) } });
    const result = await api.post(await hold() + "/confirm").set(a).expect(201);
    expect(result.body.seatIds).toEqual(choice.seatIds);
    await api.post(url + "/book").set(b).send(choice).expect(409);
    await cancel(result.body.id);
    expect(await get(url)).toMatchObject({ seats: 6, occupied: [] });
    await api.post(url + "/book").set(b).send(choice).expect(201);
});

it("tracks private sold-out alerts, allows leaving, and clears the alert on booking", async () => {
    const url = await create("FULL", 1);
    const wait = url + "/waitlist";
    await api.post(wait).set(b).expect(409);
    await api.post(url + "/reservations").set(a).send({ tickets: 2 }).expect(409);
    await api.post(url + "/book").set(a).send({ tickets: 1, seatIds: ["A1"] }).expect(400);
    const sold = await api.post(url + "/book").set(a).send({ tickets: 1 }).expect(201);
    await api.post(wait).set(b).expect(204);
    await api.post(wait).set(b).expect(204);
    expect((await get(url, b)).waiting).toBe(true);
    expect((await get(url)).waiting).toBeFalsy();
    expect(await get(url)).not.toHaveProperty("waiters");
    await api.delete(wait).set(b).expect(204);
    expect((await get(url, b)).waiting).toBeFalsy();
    await api.post(wait).set(b).expect(204);
    await cancel(sold.body.id);
    expect(await get(url, b)).toMatchObject({ waiting: true, seats: 1 });
    await api.post(url + "/book").set(b).send({ tickets: 1 }).expect(201);
    expect((await get(url, b)).waiting).toBeFalsy();
});

it("issues a tamper-resistant ticket link with limited public details and live cancellation status", async () => {
    const url = await create("PASS", 4);
    const { body } = await api.post(url + "/book").set(a).send({ tickets: 2 }).expect(201);
    const history = (await api.get("/api/bookings/me").set(a)).body;
    expect(history.find((item: { id: string }) => item.id === body.id).pass).toEqual(expect.any(String));
    const link = "/api/tickets/" + body.pass;
    await api.get(link + "x").expect(404);
    const ticket = (await api.get(link).expect(200)).body;
    expect(ticket).toEqual({ name: "Monsoon Sessions", venue: "Mumbai", date: body.event.date,
        reference: body.id.slice(-8), tickets: 2, seatIds: [], status: "confirmed" });
    await cancel(body.id);
    expect((await api.get(link).expect(200)).body.status).toBe("cancelled");
});
