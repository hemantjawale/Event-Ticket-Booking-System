import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

export class ApiError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ApiError) {
        res.status(error.status).json({ error: error.message });
    } else if (error instanceof ZodError) {
        const issue = error.issues[0];
        res.status(400).json({ error: [issue.path.join("."), issue.message].filter(Boolean).join(": ") });
    } else if (error instanceof Error && "code" in error && error.code === 11000) {
        const conflict = "keyPattern" in error && Object.hasOwn(error.keyPattern as object, "code");
        res.status(409).json({ error: conflict ? "Event code already exists" : "This email is already registered" });
    } else {
        res.status(500).json({ error: "Unable to complete the request" });
    }
};
