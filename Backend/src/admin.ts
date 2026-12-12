import "dotenv/config";
import mongoose from "mongoose";
import { connectDatabase } from "./config/database.js";
import { promote } from "./promote.js";

try {
    await connectDatabase(process.env);
    await promote(process.argv[2] ?? "");
    console.log("Administrator enabled. Sign in again.");
} catch {
    console.error("Check the account email and database connection.");
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
