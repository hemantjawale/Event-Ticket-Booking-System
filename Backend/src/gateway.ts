import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { Schema, model, type ClientSession } from "mongoose";
import { ApiError } from "./errors.js";

export const paymentsEnabled = () => {
    const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: key } = process.env;
    if (!id && !key) return false;
    if (!id?.startsWith("rzp_test_") || !key) throw new ApiError(503, "Configure Razorpay test keys");
    return true;
};

export function verifySignature(data: string | Buffer, signature: string, key?: string) {
    if (!key) throw new ApiError(503, "Payment verification unavailable");
    const expected = createHmac("sha256", key).update(data).digest();
    if (!/^[a-f0-9]{64}$/.test(signature) || !timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
        throw new ApiError(400, "Invalid signature");
    }
}

export async function gateway(path: string, body?: unknown, refundKey?: string) {
    if (!paymentsEnabled()) throw new ApiError(503, "Test checkout unavailable");
    const auth = Buffer.from(process.env.RAZORPAY_KEY_ID + ":" + process.env.RAZORPAY_KEY_SECRET).toString("base64");
    const result = await fetch("https://api.razorpay.com/v1/" + path, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Basic " + auth, "Content-Type": "application/json",
            ...(refundKey && { "X-Refund-Idempotency": refundKey }) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) throw new ApiError(502, "Test payment provider unavailable");
    return result.json();
}

// Persist refund intent with the inventory transaction. Retry outside it with the same key.
const Refund = model("Refund", new Schema({
    payment: { type: String, unique: true, required: true },
    sent: { type: Boolean, default: false },
}));

export const queueRefund = async (payment: string, session?: ClientSession) => {
    await Refund.updateOne({ payment }, { $setOnInsert: { payment } }, { upsert: true, session });
};

export async function sendRefunds() {
    if (!paymentsEnabled()) return;
    const pending = await Refund.find({ sent: false }).limit(20);
    for (const job of pending) {
        const key = createHash("sha256").update(job.payment).digest("hex").slice(0, 32);
        const result = await gateway("payments/" + job.payment + "/refund", {}, key);
        if (result.id && result.status !== "failed") await job.updateOne({ sent: true });
    }
}
