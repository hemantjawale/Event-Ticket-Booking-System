import { User } from "./auth.js";
import { z } from "zod";

export async function promote(email: string) {
    const result = await User.updateOne({ email: z.email().parse(email.trim().toLowerCase()) }, { role: "admin" });
    if (!result.matchedCount) throw new Error("Account not found");
}
