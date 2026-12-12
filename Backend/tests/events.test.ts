import { beforeAll, expect, it } from "vitest";
import { api } from "./api.js";
import { fixture, session } from "./fixtures.js";

const events = "/api/events";
let admin: { Authorization: string }, user: typeof admin;
beforeAll(async () => {
    admin = await session("admin", true);
    user = await session("user");
});

it("requires a signed token for listing and searching", async () => {
    await api.get(events).expect(401);
    await api.get(events + "/search").set("Authorization", user.Authorization + "bad").expect(401);
});

it("restricts every inventory mutation to administrators", async () => {
    await api.post(events).set(user).send(fixture("BAD")).expect(403);
    await api.put(events + "/1").set(user).send({ name: "Bad" }).expect(403);
    await api.delete(events + "/1").set(user).expect(403);
    await api.post(events + "/1/add-seats").set(user).send({ seats: 1 }).expect(403);
});

it("rejects invalid data and conflicting codes on both create and update", async () => {
    const data = fixture("CODE1");
    for (const invalid of [{ seats: -1 }, { price: 1.333 }, { date: "yesterday" }, { name: "" }]) {
        await api.post(events).set(admin).send({ ...data, ...invalid }).expect(400);
    }
    const { body } = await api.post(events).set(admin).send(data).expect(201);
    expect(body).toMatchObject({ ...data, id: expect.any(String) });
    const duplicate = await api.post(events).set(admin).send(fixture("code1")).expect(409);
    expect(duplicate.body.error).toMatch(/code/i);
    await api.post(events).set(admin).send(fixture("CODE2")).expect(201);
    await api.put(events + "/" + body.id).set(admin).send({ code: "CODE2" }).expect(409);
});

it("edits details, increments inventory and deletes an event", async () => {
    const { body } = await api.post(events).set(admin).send(fixture("EDIT")).expect(201);
    const path = events + "/" + body.id;
    await api.post(path + "/add-seats").set(admin).send({ seats: 0 }).expect(400);
    await api.post(path + "/add-seats").set(admin).send({ seats: 4 }).expect(200);
    const edited = await api.put(path).set(admin).send({ name: "Encore" }).expect(200);
    expect(edited.body).toMatchObject({ name: "Encore", seats: 9 });
    await api.delete(path).set(admin).expect(204);
    await api.delete(path).set(admin).expect(404);
});

it("combines literal text, category, date and price filters on upcoming events", async () => {
    const upcoming = { ...fixture("RUN", 10), name: "Run [5K]", venue: "Pune", category: "Sports", price: 450 };
    await api.post(events).set(admin).send(upcoming).expect(201);
    await api.post(events).set(admin).send(fixture("PAST", -1)).expect(201);
    const list = await api.get(events).set(user).expect(200);
    expect(list.body.some((item: {code:string}) => item.code === "PAST")).toBe(false);
    const search = events + "/search";
    const filters = { name: "[5k]", venue: "pune", category: "Sports", minPrice: 449, maxPrice: 450,
        from: fixture("A", 9).date, to: fixture("B", 11).date };
    const found = await api.get(search).set(user).query(filters).expect(200);
    expect(found.body.map((item: {code:string}) => item.code)).toEqual(["RUN"]);
    for (const filter of [{ name: "nope" }, { venue: "Delhi" }, { category: "music" },
        { minPrice: 451 }, { maxPrice: 449 }, { from: fixture("A", 11).date }, { to: fixture("A", 9).date }]) {
        const result = await api.get(search).set(user).query(filter).expect(200);
        expect(result.body.some((item: {code:string}) => item.code === "RUN")).toBe(false);
    }
});
