import express, { type ErrorRequestHandler } from "express";
import { auth, enableHosting } from "./auth.js";
import { handleError } from "./errors.js";
import { authenticate } from "./access.js";
import { events } from "./events.js";
import { bookings, readTicket } from "./bookings.js";
import { expireHolds, reservations } from "./reservations.js";
import { webhook, payments } from "./payments.js";
import cors from "cors";
import mongoose from "mongoose";
import { allowsOrigin } from "./origin.js";

const app = express();

app.use(cors({ origin: (origin, callback) => callback(null, allowsOrigin(origin)) }));
app.get("/health", (_req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "unavailable" });
});
app.use("/api", (req, res, next) => {
    if (req.method !== "GET" && !req.path.startsWith("/auth/")) {
        res.once("finish", () => { if (res.statusCode < 300) app.emit("inventory"); });
    }
    next();
});
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), webhook);
app.use(express.json());

const handleMalformedJson: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (error instanceof SyntaxError && "type" in error && error.type === "entity.parse.failed") {
        res.status(400).json({ error: "Malformed JSON request body" });
        return;
    }

    next(error);
};

app.use(handleMalformedJson);
app.use("/api/auth", auth);
app.get("/api/tickets/:pass", readTicket);
app.use("/api", authenticate);
app.post("/api/auth/host", enableHosting);
app.use("/api/events", async (_req, _res, next) => {
    if (await expireHolds()) app.emit("inventory");
    next();
}, events);
app.use("/api", reservations, payments);
app.use("/api", bookings);
app.use(handleError);

export default app;
