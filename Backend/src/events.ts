import { Router } from "express";
import { model, Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { z } from "zod";
import { eventManager } from "./access.js";
import { paymentsEnabled } from "./gateway.js";
import { ApiError } from "./errors.js";

const eventSchema = new Schema({
    owner: { type: Schema.Types.ObjectId, ref: "User", immutable: true },
    held: { type: Number, default: 0 },
    sold: { type: Number, default: 0 },
    archived: { type: Boolean, default: false },
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    venue: { type: String, required: true },
    category: { type: String, required: true },
    date: { type: Date, required: true },
    price: { type: Number, required: true },
    seats: { type: Number, required: true },
});
eventSchema.pre(/^find/, function (this: import("mongoose").Query<unknown, unknown>) {
    if (!this.getOptions().includeArchived) this.where({ archived: false });
});
export const Event = model("Event", eventSchema);
export type EventRecord = HydratedDocument<InferSchemaType<typeof eventSchema>>;
export const eventView = ({ id, code, name, category, venue, date, price, seats }: EventRecord) =>
    ({ id, code, name, category, venue, date, price, seats, requiresPayment: price > 0 && paymentsEnabled() });

const text = z.string().trim().min(1).max(150);
export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid ID");
const date = z.iso.datetime({ offset: true }).transform(value => new Date(value));
const details = z.strictObject({
    code: text.max(32).toUpperCase(), name: text, venue: text, category: text,
    date, price: z.number().min(0).max(1000000).multipleOf(0.01),
});
export const quantity = z.int().positive().max(1000000);
const price = z.coerce.number().nonnegative().optional();
const filters = z.strictObject({
    name: text.optional(), venue: text.optional(), category: text.optional(),
    minPrice: price, maxPrice: price, from: date.optional(), to: date.optional(),
});
const literal = (value: string) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

const findUpcoming = async (query: unknown, scope: { owner?: string } = {}) => {
    const { name, venue, category, from, to, minPrice, maxPrice } = filters.parse(query);
    if ((from && to && from > to) || (minPrice ?? 0) > (maxPrice ?? Infinity)) {
        throw new ApiError(400, "Invalid search range");
    }
    const results = Event.find(scope).where("date").gt(Date.now());
    if (from) results.where("date").gte(from.getTime());
    if (to) results.where("date").lte(to.getTime());
    if (name) results.where("name").regex(literal(name));
    if (venue) results.where("venue").regex(literal(venue));
    if (category) results.where("category").regex(new RegExp("^" + literal(category).source + "$", "i"));
    if (minPrice !== undefined) results.where("price").gte(minPrice);
    if (maxPrice !== undefined) results.where("price").lte(maxPrice);
    return (await results.sort({ date: 1, _id: 1 })).map(eventView);
};

const required = (event: EventRecord | null) => {
    if (!event) throw new ApiError(404, "Event not found");
    return eventView(event);
};

export const events = Router();
events.get(["/", "/search"], async (req, res) => {
    res.json(await findUpcoming(req.query));
});

events.get("/managed", eventManager, async (req, res) => {
    res.json(await findUpcoming(req.query, res.locals.eventScope));
});

events.post("/", eventManager, async (req, res) => {
    const data = details.extend({ seats: z.int().min(0).max(1000000) }).parse(req.body);
    await Event.init();
    res.status(201).json(eventView(await Event.create({ ...data, owner: res.locals.user.id })));
});

const managedEvent = (id: unknown, scope: { owner?: string }) => ({ _id: objectId.parse(id), ...scope });

events.put("/:id", eventManager, async (req, res) => {
    const data = details.partial().refine(value => Object.keys(value).length > 0).parse(req.body);
    const filter = managedEvent(req.params.id, res.locals.eventScope);
    res.json(required(await Event.findOneAndUpdate(filter, data, { returnDocument: "after" })));
});

events.post("/:id/add-seats", eventManager, async (req, res) => {
    const { seats } = z.strictObject({ seats: quantity }).parse(req.body);
    const filter = managedEvent(req.params.id, res.locals.eventScope);
    res.json(required(await Event.findOneAndUpdate(filter, { $inc: { seats } }, { returnDocument: "after" })));
});

events.delete("/:id", eventManager, async (req, res) => {
    const filter = managedEvent(req.params.id, res.locals.eventScope);
    const removed = await Event.findOneAndUpdate({ ...filter, sold: 0, held: 0 }, { archived: true });
    if (!removed && await Event.exists(filter)) throw new ApiError(409, "Event has active bookings");
    required(removed);
    res.sendStatus(204);
});
