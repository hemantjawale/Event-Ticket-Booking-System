import "dotenv/config";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";

export default async function setupMongoDB() {
    if (process.env.MONGODB_TEST_URI) return;

    const server = await MongoMemoryReplSet.create({
        instanceOpts: [{ launchTimeout: 40000 }],
        binary: { version: "8.2.6" },
        replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    process.env.MONGODB_TEST_URI = server.getUri("event_booking_test");

    return async () => {
        delete process.env.MONGODB_TEST_URI;
        await server.stop();
    };
}
