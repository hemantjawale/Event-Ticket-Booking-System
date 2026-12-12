import { expect, it } from "vitest";

it("refuses to use the application database when the test URI is missing", async () => {
    const { getMongoUri } = await import("../src/config/database.js");
    const env = {
        NODE_ENV: "test",
        MONGODB_URI: "mongodb://127.0.0.1:27017/event_booking",
    };

    expect(() => getMongoUri(env)).toThrow(/MONGODB_TEST_URI/);
});
