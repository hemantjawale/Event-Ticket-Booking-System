import { Router } from "express";
import mongoose, { Schema, model, type ClientSession } from "mongoose";
import { z } from "zod";
import { Event, eventView, objectId, quantity, type EventRecord } from "./events.js";
import { ApiError } from "./errors.js";

import { paymentsEnabled, queueRefund, sendRefunds } from "./gateway.js";

const Booking = model("Booking", new Schema({
    payment: String,
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    event: { type: Schema.Types.ObjectId, required: true },
    tickets: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    totalPrice: { type: Number, required: true },
    bookedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ["confirmed", "cancelled"], default: "confirmed" },
}));

const view = (booking: Pick<InstanceType<typeof Booking>, "id" | "tickets" | "unitPrice" | "totalPrice" | "bookedAt" | "status">, event: EventRecord) => ({
    id: booking.id, event: eventView(event), tickets: booking.tickets, unitPrice: booking.unitPrice,
    totalPrice: booking.totalPrice, bookedAt: booking.bookedAt, status: booking.status,
});

export const recordBooking = async (user: string, event: EventRecord, tickets: number, session: ClientSession, unitPrice = event.price, payment?: string) => {
    const totalPrice = Math.round(unitPrice * 100) * tickets / 100;
    const booking = await new Booking({ payment, user, event: event.id, tickets, unitPrice, totalPrice }).save({ session });
    return view(booking, event);
};

const purchase = (user: string, id: string, tickets: number) =>
    mongoose.connection.transaction(async session => {
        const event = await Event.findOneAndUpdate(
            { _id: id, date: { $gt: new Date() }, seats: { $gte: tickets } },
            { $inc: { seats: -tickets, sold: tickets } },
            { session, returnDocument: "after" },
        );
        if (!event) throw new ApiError(409, "Event unavailable or too few seats remaining");
        if (event.price && paymentsEnabled()) throw new ApiError(402, "Use the reservation checkout");
        return recordBooking(user, event, tickets, session);
    });

const cancel = (user: string, id: string) =>
    mongoose.connection.transaction(async session => {
        const booking = await Booking.findById(id).session(session);
        if (!booking) throw new ApiError(404, "Booking not found");
        if (booking.user.toString() !== user) throw new ApiError(403, "Only the buyer can cancel");
        if (booking.status !== "confirmed") throw new ApiError(409, "Already cancelled");
        const event = await Event.findOneAndUpdate(
            { _id: booking.event, date: { $gt: new Date() } },
            { $inc: { seats: booking.tickets, sold: -booking.tickets } },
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
    const { tickets } = z.strictObject({ tickets: quantity }).parse(req.body);
    res.status(201).json(await purchase(res.locals.user.id, objectId.parse(req.params.id), tickets));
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
