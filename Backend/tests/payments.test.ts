import { randomBytes, createHmac } from "node:crypto";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { api } from "./api.js";
import { session, fixture } from "./fixtures.js";

const secret = randomBytes(32).toString("hex");
const sign = (input: string) => createHmac("sha256", secret).update(input).digest("hex");
let buyer: { Authorization: string }, admin: typeof buyer;
beforeAll(async () => {
    [buyer, admin] = await Promise.all([session("paid"), session("host", true)]);
}, 15000);
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const checkout = async (code: string) => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_" + randomBytes(6).toString("hex"));
    vi.stubEnv("RAZORPAY_KEY_SECRET", secret);
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", secret);
    const order = "order_" + code;
    const payment = "pay_" + code;
    const entity = { id: payment, order_id: order, status: "captured", currency: "INR", amount: 79900 };
    const provider = vi.fn(async (url: string, _options: RequestInit) => Response.json(
        url.endsWith("/orders") ? { id: order, amount: 79900, currency: "INR" } :
        url.endsWith("/refund") ? { id: "rfnd_" + code, status: "processed" } : entity));
    vi.stubGlobal("fetch", provider);
    const event = await api.post("/api/events").set(admin).send(fixture(code)).expect(201);
    const path = "/api/events/" + event.body.id;
    const { body } = await api.post(path + "/reservations").set(buyer).send({ tickets: 2 }).expect(201);
    const url = "/api/reservations/" + body.id;
    const signature = sign(order + "|" + payment);
    const verify = (value = signature) => api.post(url + "/verify").set(buyer).send({ payment, signature: value });
    return { path, url, verify, provider, body, entity };
};

it("charges server totals and blocks bypass, forged signatures and wrong amounts", async () => {
    const { path, url, body, verify, provider, entity } = await checkout("GUARD");
    expect(body.orderId).toBe(entity.order_id);
    expect(JSON.parse(String(provider.mock.calls[0][1].body))).toMatchObject({ amount: 79900, currency: "INR" });
    await api.post(path + "/book").set(buyer).send({ tickets: 1 }).expect(402);
    await api.post(url + "/confirm").set(buyer).expect(402);
    await verify("0".repeat(64)).expect(400);
    entity.amount = 1;
    await verify().expect(409);
    entity.amount = 79900;
    entity.status = "authorized";
    await verify().expect(409);
});

it("confirms one captured payment once and refunds on cancellation", async () => {
    const { verify, provider } = await checkout("PAID");
    const first = await verify().expect(200);
    const second = await verify().expect(200);
    expect(first.body.id).toBeTruthy();
    expect(second.body.id).toBe(first.body.id);
    await api.post("/api/bookings/" + first.body.id + "/cancel").set(buyer).expect(200);
    expect(provider.mock.calls.filter(([url]) => url.endsWith("pay_PAID/refund"))).toHaveLength(1);
});

it("authenticates webhook bytes and refunds a late capture without issuing tickets", async () => {
    const { entity, url, provider } = await checkout("LATE");
    await api.delete(url).set(buyer).expect(204);
    const data = JSON.stringify({ event: "payment.captured", payload: { payment: { entity } } });
    const hook = (sig: string) => api.post("/api/payments/webhook").type("json").set("x-razorpay-signature", sig).send(data);
    await hook("bad").expect(400);
    await hook(sign(data)).expect(200);
    await hook(sign(data)).expect(200);
    expect(provider.mock.calls.filter(([p]) => p.endsWith("pay_LATE/refund"))).toHaveLength(1);
    const records = await api.get("/api/bookings/me").set(buyer).expect(200);
    expect(records.body.some((item: {event:{code:string}}) => item.event.code === "LATE")).toBe(false);
});

it("identifies inventory requiring checkout in event listings", async () => {
    await checkout("LIST");
    const result = await api.get("/api/events").set(buyer).expect(200);
    expect(result.body).toContainEqual(expect.objectContaining({code: "LIST", requiresPayment: true}));
});
