import "dotenv/config";
import { expireHolds } from "./reservations.js";
import { sendRefunds } from "./gateway.js";
import app from "./app.js";
import { connectDatabase } from "./config/database.js";

const PORT = Number(process.env.PORT ?? 5000);

const startServer = (): void => {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
};

await connectDatabase(process.env);
startServer();
setInterval(() => { void sendRefunds().catch(() => console.error("Refund retry pending")); }, 30000).unref();
setInterval(() => { void expireHolds().catch(() => console.error("Reservation cleanup failed")); }, 5000).unref();
