import { Router } from "express";
import mongoose, { model, Schema } from "mongoose";
import { z } from "zod";
import { objectId, quantity, Event } from "./events.js";
import { recordBooking } from "./bookings.js";
import { ApiError } from "./errors.js";

const reservationSchema = new Schema({
    event: { type: Schema.Types.ObjectId, required: true },
    user: { type: Schema.Types.ObjectId, required: true },
    tickets: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
    status: { type: String, default: "active" },
});
reservationSchema.index({ status: 1, expiresAt: 1 });

export const Reservation = model("Reservation", reservationSchema);

const active = async (id: string, user: string, session: mongoose.ClientSession) => {
    const hold = await Reservation.findById(id).session(session);
    if (!hold) throw new ApiError(404, "Reservation not found");
    if (hold.user.toString() !== user) throw new ApiError(403, "Only the buyer can manage a hold");
    if (hold.status !== "active" || hold.expiresAt.getTime() <= Date.now()) {
        throw new ApiError(409, "Reservation expired or closed");
    }
    return hold;
};

const release = (id: string, user?: string) => mongoose.connection.transaction(async session => {
    const hold = user ? await active(id, user, session) :
        await Reservation.findOne({ _id: id, status: "active", expiresAt: { $lte: new Date() } }).session(session);
    if (!hold) return;
    hold.status = user ? "released" : "expired";
    await hold.save({ session });
    await Event.updateOne({ _id: hold.event }, { $inc: { seats: hold.tickets, held: -hold.tickets } }, { session });
});

// A timer may run late. Also reclaim expired seats before inventory requests.
export const expireHolds = async () => {
    const expired = await Reservation.find({ status: "active", expiresAt: { $lte: new Date() } }).select("_id");
    for (const hold of expired) await release(hold.id);
    return expired.length;
};

const reserve = (id: string, user: string, tickets: number) => mongoose.connection.transaction(async session => {
    const event = await Event.findOneAndUpdate(
        { _id: id, seats: { $gte: tickets }, date: { $gt: new Date() } },
        { $inc: { seats: -tickets, held: tickets } }, { session });
    if (!event) throw new ApiError(409, "Not enough seats available");
    const expiresAt = new Date(Math.min(event.date.getTime(), Date.now() + 120000));
    const hold = await new Reservation({ event: id, user, tickets, unitPrice: event.price, expiresAt }).save({ session });
    return { id: hold.id, tickets, unitPrice: event.price, expiresAt, serverTime: new Date() };
});

export const confirm = (id: string, user: string) => mongoose.connection.transaction(async session => {
    const hold = await active(id, user, session);
    const event = await Event.findOneAndUpdate(
        { _id: hold.event, date: { $gt: new Date() } },
        { $inc: { held: -hold.tickets, sold: hold.tickets } }, { session });
    if (!event) throw new ApiError(409, "Event has started");
    hold.status = "confirmed";
    await hold.save({ session });
    return recordBooking(user, event, hold.tickets, session, hold.unitPrice);
});

export const reservations = Router();
reservations.post("/events/:id/reservations", async (req, res) => {
    const { tickets } = z.strictObject({ tickets: quantity }).parse(req.body);
    res.status(201).json(await reserve(objectId.parse(req.params.id), res.locals.user.id, tickets));
});
reservations.delete("/reservations/:id", async (req, res) => {
    await release(objectId.parse(req.params.id), res.locals.user.id);
    res.sendStatus(204);
});
reservations.post("/reservations/:id/confirm", async (req, res) => {
    res.status(201).json(await confirm(objectId.parse(req.params.id), res.locals.user.id));
});
