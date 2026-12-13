import type { ClientSession } from "mongoose";
import { z } from "zod";
import { Event, quantity } from "./events.js";
import { ApiError } from "./errors.js";

export const selection = z.strictObject({
    tickets: quantity,
    seatIds: z.array(z.string().regex(/^[A-Z][1-9][0-9]?$/)).min(1).max(780).optional(),
});

// The count and the actual seats are claimed in one write. Invalid layouts abort the caller's transaction.
export async function claim(id: string, { tickets, seatIds = [] }: z.infer<typeof selection>,
    kind: "held" | "sold", user: string, session: ClientSession) {
    if (seatIds.length && (seatIds.length !== tickets || new Set(seatIds).size !== tickets)) {
        throw new ApiError(400, "Select one distinct seat per ticket");
    }
    const event = await Event.findOneAndUpdate(
        { _id: id, date: { $gt: new Date() }, seats: { $gte: tickets },
            ...(seatIds.length && { occupied: { $nin: seatIds } }) },
        { $inc: { seats: -tickets, [kind]: tickets },
            ...(seatIds.length && { $push: { occupied: { $each: seatIds } } }),
            ...(kind === "sold" && { $pull: { waiters: user } }) },
        { session, returnDocument: "after" });
    if (!event) throw new ApiError(409, "Seats no longer available. Please choose again.");
    const { layout } = event;
    if (layout ? !seatIds.length || seatIds.some(s => s.charCodeAt(0) - 65 >= layout.rows || Number(s.slice(1)) > layout.columns)
        : seatIds.length > 0) throw new ApiError(400, "Invalid seats for this event");
    return event;
}
