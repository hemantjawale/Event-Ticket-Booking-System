import { expect, it, vi } from "vitest";
import { connectDatabase } from "../src/config/database.js";

const connect = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("mongoose", () => ({ default: { connect } }));

it("connects Mongoose only to the test database in test mode", async () => {
    const env = {
        NODE_ENV: "test",
        MONGODB_URI: "mongodb://127.0.0.1:27017/event_booking",
        MONGODB_TEST_URI: "mongodb://127.0.0.1:27017/event_booking_test",
    };

    await connectDatabase(env);

    expect(connect).toHaveBeenCalledExactlyOnceWith(env.MONGODB_TEST_URI);
});
