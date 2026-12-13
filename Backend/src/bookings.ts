import { Router, type RequestHandler } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { signingKey } from "./auth.js";
import { claim, selection } from "./inventory.js";
import mongoose, { Schema, model, type ClientSession } from "mongoose";
import { Event, eventView, objectId, type EventRecord } from "./events.js";
import { ApiError } from "./errors.js";

import { paymentsEnabled, queueRefund, sendRefunds } from "./gateway.js";

const Booking = model("Booking", new Schema({
    seatIds: [String],
    payment: String,
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    event: { type: Schema.Types.ObjectId, required: true },
    tickets: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    totalPrice: { type: Number, required: true },
    bookedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ["confirmed", "cancelled"], default: "confirmed" },
}));

const passFor = (id: string) => id + "." + createHmac("sha256", signingKey()).update("gatefold:ticket:" + id).digest("base64url");

export const readTicket: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const token = String(req.params.pass);
    const id = token.slice(0, 24);
    const invalid = new ApiError(404, "Ticket not found");
    if (!/^[a-f0-9]{24}\.[\w-]{43}$/.test(token) ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(passFor(id)))) throw invalid;
    const booking = await Booking.findById(id);
    if (!booking) throw invalid;
    const event = await Event.findById(booking.event).setOptions({ includeArchived: true });
    if (!event) throw invalid;
    const { name, venue, date } = event;
    const { tickets, seatIds, status } = booking;
    res.json({ name, venue, date, reference: id.slice(-8), tickets, seatIds,
        status: status === "confirmed" && date.getTime() <= Date.now() ? "started" : status });
};

const view = (booking: Pick<InstanceType<typeof Booking>, "id" | "tickets" | "unitPrice" | "totalPrice" | "bookedAt" | "status" | "seatIds">, event: EventRecord) => ({
    pass: passFor(booking.id), seatIds: booking.seatIds,
    id: booking.id, event: eventView(event), tickets: booking.tickets, unitPrice: booking.unitPrice,
    totalPrice: booking.totalPrice, bookedAt: booking.bookedAt, status: booking.status,
});

export const recordBooking = async (user: string, event: EventRecord, { tickets, seatIds }: { tickets: number; seatIds?: string[] }, session: ClientSession, unitPrice = event.price, payment?: string) => {
    const totalPrice = Math.round(unitPrice * 100) * tickets / 100;
    const booking = await new Booking({ payment, user, event: event.id, tickets, seatIds, unitPrice, totalPrice }).save({ session });
    return view(booking, event);
};

const purchase = (user: string, id: string, choice: ReturnType<typeof selection.parse>) =>
    mongoose.connection.transaction(async session => {
        const event = await claim(id, choice, "sold", user, session);
        if (event.price && paymentsEnabled()) throw new ApiError(402, "Use the reservation checkout");
        return recordBooking(user, event, choice, session);
    });

const cancel = (user: string, id: string) =>
    mongoose.connection.transaction(async session => {
        const booking = await Booking.findById(id).session(session);
        if (!booking) throw new ApiError(404, "Booking not found");
        if (booking.user.toString() !== user) throw new ApiError(403, "Only the buyer can cancel");
        if (booking.status !== "confirmed") throw new ApiError(409, "Already cancelled");
        const event = await Event.findOneAndUpdate(
            { _id: booking.event, date: { $gt: new Date() } },
            { $inc: { seats: booking.tickets, sold: -booking.tickets }, $pull: { occupied: { $in: booking.seatIds } } },
            { session, returnDocument: "after" },
        );
        if (!event) throw new ApiError(409, "Cancellation closed");
        if (booking.payment) await queueRefund(booking.payment, session);
        booking.status = "cancelled";
        await booking.save({ session });
        return view(booking, event);
    });

export const bookings = Router();
bookings.post("/events/:id/book", async (req, res) => {
    res.status(201).json(await purchase(res.locals.user.id, objectId.parse(req.params.id), selection.parse(req.body)));
});

bookings.get("/bookings/me", async (_req, res) => {
    const records = await Booking.find({ user: res.locals.user.id }).sort({ bookedAt: -1 })
        .populate<{ event: EventRecord }>({ path: "event", model: Event, options: { includeArchived: true } });
    res.json(records.map(record => view(record, record.event)));
});

bookings.post("/bookings/:id/cancel", async (req, res) => {
    const result = await cancel(res.locals.user.id, objectId.parse(req.params.id));
    await sendRefunds().catch(() => console.error("Refund queued for retry"));
    res.json(result);
});
