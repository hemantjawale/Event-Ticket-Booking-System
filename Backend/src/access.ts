import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { isObjectIdOrHexString } from "mongoose";
import { User, signingKey } from "./auth.js";
import { ApiError } from "./errors.js";

export const authenticate: RequestHandler = async (req, res, next) => {
    const token = req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    const denied = new ApiError(401, "Please sign in again");
    if (!token) throw denied;
    const key = signingKey();
    let payload;
    try {
        payload = jwt.verify(token, key, { algorithms: ["HS256"] });
    } catch {
        throw denied;
    }
    if (typeof payload === "string" || !isObjectIdOrHexString(payload.sub)) throw denied;
    const user = await User.findById(payload.sub);
    if (!user) throw denied;
    res.locals.user = user;
    next();
};

export const eventManager: RequestHandler = (_req, res, next) => {
    const { role, id } = res.locals.user;
    if (role !== "admin" && role !== "host") throw new ApiError(403, "Host access required");
    res.locals.eventScope = role === "admin" ? {} : { owner: id };
    next();
};
