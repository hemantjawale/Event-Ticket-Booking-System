import "dotenv/config";
import { MongoMemoryServer } from "mongodb-memory-server-core";

export default async function setupMongoDB() {
    if (process.env.MONGODB_TEST_URI) return;

    const server = await MongoMemoryServer.create({
        binary: { version: "8.2.6" },
        instance: { storageEngine: "wiredTiger" },
    });
    process.env.MONGODB_TEST_URI = server.getUri("event_booking_test");

    return async () => {
        delete process.env.MONGODB_TEST_URI;
        await server.stop();
    };
}
