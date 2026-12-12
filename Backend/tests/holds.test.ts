import mongoose from "mongoose";
import { beforeAll, expect, it } from "vitest";
import { api } from "./api.js";
import { fixture, session } from "./fixtures.js";

let buyer: { Authorization: string }, rival: typeof buyer, admin: typeof buyer;
beforeAll(async () => {
    [buyer, rival, admin] = await Promise.all([session("buyer"), session("rival"), session("organizer", true)]);
}, 15000);

const create = async (code: string) => {
    const { body } = await api.post("/api/events").set(admin).send({ ...fixture(code), seats: 2 }).expect(201);
    return "/api/events/" + body.id;
};
const reserve = (path: string, who = buyer) => api.post(path + "/reservations").set(who).send({ tickets: 2 });
const confirm = (id: string, who = buyer) => api.post("/api/reservations/" + id + "/confirm").set(who);

it("holds the last seats for two minutes and confirms only once for the owner", async () => {
    const path = await create("HOLD");
    const start = Date.now();
    const { body } = await reserve(path).expect(201);
    expect(Date.parse(body.expiresAt)).toBeGreaterThanOrEqual(start + 120000);
    expect(Date.parse(body.expiresAt)).toBeLessThanOrEqual(Date.now() + 120000);
    await reserve(path, rival).expect(409);
    await api.post(path + "/book").set(rival).send({ tickets: 1 }).expect(409);
    await api.delete(path).set(admin).expect(409);
    await confirm(body.id, rival).expect(403);
    await api.put(path).set(admin).send({ price: 600 }).expect(200);
    const booking = await confirm(body.id).expect(201);
    expect(booking.body.totalPrice).toBe(799);
    await confirm(body.id).expect(409);
});

it("reclaims expired inventory on demand without letting a late buyer claim it", async () => {
    const path = await create("EXPIRY");
    const { body } = await reserve(path).expect(201);
    const db = mongoose.connection.collection("reservations");
    await db.updateOne({ _id: new mongoose.Types.ObjectId(body.id) }, { $set: { expiresAt: new Date(0) } });
    await reserve(path, rival).expect(201);
    await confirm(body.id).expect(409);
    await reserve(path).expect(409);
});

it("releases abandoned checkout once and only for its owner", async () => {
    const path = await create("EXIT");
    const { body } = await reserve(path).expect(201);
    const release = "/api/reservations/" + body.id;
    await api.delete(release).set(rival).expect(403);
    await api.delete(release).set(buyer).expect(204);
    await api.delete(release).set(buyer).expect(409);
    await reserve(path, rival).expect(201);
    await reserve(path).expect(409);
});
