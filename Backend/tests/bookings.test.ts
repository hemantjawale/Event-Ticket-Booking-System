import mongoose from "mongoose";
import { beforeAll, expect, it } from "vitest";
import { api } from "./api.js";
import { fixture, session } from "./fixtures.js";

type Headers = { Authorization: string };
let owner: Headers, other: Headers, admin: Headers;
beforeAll(async () => {
    [owner, other, admin] = await Promise.all([session("owner"), session("second"), session("manager", true)]);
}, 15000);

const create = async (code: string, seats = 5, days = 5) => {
    const event = await api.post("/api/events").set(admin).send({ ...fixture(code, days), seats }).expect(201);
    return "/api/events/" + event.body.id;
};
const book = (url: string, tickets: unknown, by = owner) => api.post(url + "/book").set(by).send({ tickets });
const cancel = (id: string, by = owner) => api.post("/api/bookings/" + id + "/cancel").set(by);
const history = async (by: Headers) => (await api.get("/api/bookings/me").set(by).expect(200)).body;
const stock = async (code: string) => (await api.get("/api/events").set(owner).expect(200)).body
    .find((e: {code: string}) => e.code === code).seats;

it("records quantity, time and purchase price for only the buyer", async () => {
    const url = await create("HISTORY");
    const { body } = await book(url, 2).expect(201);
    expect(body).toMatchObject({ tickets: 2, totalPrice: 799, status: "confirmed",
        event: {code: "HISTORY"}, id: expect.any(String), bookedAt: expect.any(String) });
    expect(await stock("HISTORY")).toBe(3);
    await api.put(url).set(admin).send({ price: 500 }).expect(200);
    expect(await history(owner)).toContainEqual(expect.objectContaining({ id: body.id, totalPrice: 799 }));
    expect(await history(other)).not.toContainEqual(expect.objectContaining({ id: body.id }));
    await api.delete(url).set(admin).expect(409);
});

it("rejects invalid quantities, insufficient inventory and started events", async () => {
    const url = await create("INVALID");
    for (const tickets of [0, -1, 1.5, "2", null]) await book(url, tickets).expect(400);
    await book(url, 6).expect(409);
    expect(await stock("INVALID")).toBe(5);
    await book(await create("OLD", 4, -1), 1).expect(409);
});

it("sells the last ticket exactly once under contention", async () => {
    const url = await create("LAST", 1);
    const results = await Promise.all([book(url, 1), book(url, 1, other)]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await stock("LAST")).toBe(0);
    const all = [...await history(owner), ...await history(other)];
    expect(all.filter(b => b.event.code === "LAST")).toHaveLength(1);
});

it("allows only the owner to cancel and restores seats once under contention", async () => {
    const url = await create("RESTORE");
    const { body } = await book(url, 3).expect(201);
    await cancel(body.id, other).expect(403);
    expect(await stock("RESTORE")).toBe(2);
    const results = await Promise.all([cancel(body.id), cancel(body.id)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await stock("RESTORE")).toBe(5);
    expect(await history(owner)).toContainEqual(expect.objectContaining({id: body.id, status: "cancelled"}));
});

it("prevents cancellation after the event starts", async () => {
    const url = await create("STARTED");
    const { body } = await book(url, 1).expect(201);
    await api.put(url).set(admin).send({ date: fixture("STARTED", -1).date }).expect(200);
    await cancel(body.id).expect(409);
});

it("rolls back inventory if MongoDB refuses the booking record", async () => {
    const url = await create("ROLLBACK");
    const db = mongoose.connection.db!;
    if (!(await db.listCollections({ name: "bookings" }).hasNext())) await db.createCollection("bookings");
    await db.command({ collMod: "bookings", validator: { tickets: { $lt: 0 } } });
    try {
        await book(url, 2).expect(500);
        expect(await stock("ROLLBACK")).toBe(5);
    } finally {
        await db.command({ collMod: "bookings", validator: {} });
    }
});
