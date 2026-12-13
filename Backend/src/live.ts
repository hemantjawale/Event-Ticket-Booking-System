import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { signingKey } from "./auth.js";
import app from "./app.js";
import { allowsOrigin } from "./origin.js";

export const attachLive = (server: HttpServer) => {
    const io = new Server(server, {
        transports: ["websocket"],
        allowRequest: (req, callback) => callback(null, allowsOrigin(req.headers.origin)),
    });
    io.use((socket, next) => {
        try {
            const payload = jwt.verify(socket.handshake.auth.token, signingKey(), { algorithms: ["HS256"] });
            if (typeof payload === "string" || !payload.exp) throw new Error();
            const timeout = setTimeout(() => socket.disconnect(true), payload.exp * 1000 - Date.now());
            socket.once("disconnect", () => clearTimeout(timeout));
            next();
        } catch {
            next(new Error("Sign in required"));
        }
    });
    const refresh = () => io.emit("availability", { refresh: true });
    app.addListener("inventory", refresh);
    server.once("close", () => app.off("inventory", refresh));
    return io;
};
