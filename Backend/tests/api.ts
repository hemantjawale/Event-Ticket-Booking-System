import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll } from "vitest";
import app from "../src/app.js";

export const api = request(app);
export const accounts = mongoose.connection.collection("users");
export const credentials = (name: string) => ({
    email: name + "@example.org",
    password: randomBytes(16).toString("hex"),
});

const database = "event_booking_test_" + randomUUID().replaceAll("-", "");
beforeAll(async () => {
    process.env.JWT_SECRET = randomBytes(32).toString("hex");
    const uri = process.env.MONGODB_TEST_URI;
    if (!uri || !uri.includes("/event_booking_test")) throw new Error("Test URI required");
    await mongoose.connect(uri, { dbName: database });
}, 40000);

afterAll(async () => {
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});
