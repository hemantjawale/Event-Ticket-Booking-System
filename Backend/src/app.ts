import express, { type ErrorRequestHandler } from "express";
import { auth } from "./auth.js";
import { handleError } from "./errors.js";
import { authenticate } from "./access.js";
import { events } from "./events.js";
import { bookings } from "./bookings.js";
import { expireHolds, reservations } from "./reservations.js";
import { webhook, payments } from "./payments.js";
import cors from "cors";

const app = express();

app.use(cors());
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
app.use("/api", authenticate);
app.use("/api/events", async (_req, _res, next) => {
    if (await expireHolds()) app.emit("inventory");
    next();
}, events);
app.use("/api", reservations, payments);
app.use("/api", bookings);
app.use(handleError);

export default app;
