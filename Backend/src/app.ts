import express, { type ErrorRequestHandler } from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json());

const handleMalformedJson: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (error instanceof SyntaxError && "type" in error && error.type === "entity.parse.failed") {
        res.status(400).json({ error: "Malformed JSON request body" });
        return;
    }

    next(error);
};

app.use(handleMalformedJson);

export default app;
