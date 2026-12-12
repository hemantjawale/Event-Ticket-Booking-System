import "dotenv/config";
import mongoose from "mongoose";
import { assert, expect, it } from "vitest";
import { connectDatabase } from "../src/config/database.js";

it("connects to event_booking_test and receives a MongoDB ping response", async () => {
    try {
        await connectDatabase({
            NODE_ENV: "test",
            MONGODB_TEST_URI: process.env.MONGODB_TEST_URI,
        });

        const db = mongoose.connection.db;
        assert.isDefined(db);
        expect(db.databaseName).toBe("event_booking_test");
        const response = await db.command({ ping: 1 });
        expect(response.ok).toBe(1);
    } finally {
        await mongoose.disconnect();
    }
}, 40_000);
