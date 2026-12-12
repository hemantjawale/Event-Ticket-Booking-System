import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { objectId } from "./events.js";
import { confirm, Reservation } from "./reservations.js";
import { ApiError } from "./errors.js";
import { gateway, queueRefund, sendRefunds, verifySignature } from "./gateway.js";

const paymentId = z.string().regex(/^pay_[a-zA-Z0-9]+$/);

async function settle(hold: InstanceType<typeof Reservation>, payment: string) {
    if (hold.payment === payment && hold.booking) return { id: hold.booking };
    const result = await gateway("payments/" + payment);
    if (result.id !== payment || result.order_id !== hold.orderId || result.status !== "captured" ||
        result.amount !== Math.round(hold.unitPrice * 100) * hold.tickets || result.currency !== "INR") {
        throw new ApiError(409, "Payment capture not verified");
    }
    try {
        return await confirm(hold.id, hold.user.toString(), payment);
    } catch (err) {
        if (!(err instanceof ApiError && err.status === 409)) throw err;
        const previous = await Reservation.findById(hold.id);
        if (previous?.payment === payment && previous.booking) return { id: previous.booking };
        await queueRefund(payment);
        await sendRefunds();
        return null;
    }
}

export const payments = Router();
payments.post("/reservations/:id/verify", async (req, res) => {
    const { payment, signature } = z.strictObject({ payment: paymentId, signature: z.string() }).parse(req.body);
    const hold = await Reservation.findOne({ _id: objectId.parse(req.params.id), user: res.locals.user.id });
    if (!hold?.orderId) throw new ApiError(404, "Order not found");
    verifySignature(hold.orderId + "|" + payment, signature, process.env.RAZORPAY_KEY_SECRET);
    const booking = await settle(hold, payment);
    if (!booking) throw new ApiError(409, "Reservation expired. Refund requested.");
    res.json(booking);
});

export const webhook: RequestHandler = async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw new ApiError(400, "JSON body required");
    verifySignature(req.body, req.get("x-razorpay-signature") ?? "", process.env.RAZORPAY_WEBHOOK_SECRET);
    const message = JSON.parse(req.body.toString("utf8"));
    if (message.event === "payment.captured") {
        const entity = message.payload.payment.entity;
        const hold = await Reservation.findOne({ orderId: z.string().min(1).parse(entity.order_id) });
        if (hold) await settle(hold, paymentId.parse(entity.id));
    }
    res.sendStatus(200);
};
