import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Schema, model } from "mongoose";
import { z } from "zod";
import { ApiError } from "./errors.js";

export const User = model("User", new Schema({
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["user", "host", "admin"], default: "user" },
}));

const credentials = z.strictObject({
    email: z.string().trim().toLowerCase().pipe(z.email()),
    password: z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, "Maximum 72 bytes"),
});
const publicUser = ({ id, email, role }: { id: string; email: string; role: string }) => ({ id, email, role });

export const signingKey = () => {
    const key = process.env.JWT_SECRET;
    if (!key || key.length < 32) throw new Error("Configure JWT_SECRET");
    return key;
};

export const auth = Router();
auth.post("/register", async (req, res) => {
    const { email, password, host } = credentials.extend({ host: z.boolean().optional() }).parse(req.body);
    await User.init();
    const user = await User.create({ email, passwordHash: await bcrypt.hash(password, 10), role: host ? "host" : "user" });
    res.status(201).json(publicUser(user));
});

export const enableHosting: import("express").RequestHandler = async (req, res) => {
    z.strictObject({}).optional().parse(req.body);
    const { id } = res.locals.user;
    await User.updateOne({ _id: id, role: "user" }, { role: "host" });
    const user = await User.findById(id);
    if (!user) throw new ApiError(401, "Please sign in again");
    res.json(publicUser(user));
};

auth.post("/login", async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user || !await bcrypt.compare(password, user.passwordHash)) {
        throw new ApiError(401, "Invalid email or password");
    }
    const token = jwt.sign({}, signingKey(), { subject: user.id, expiresIn: "2h" });
    res.json({ token, user: publicUser(user) });
});
