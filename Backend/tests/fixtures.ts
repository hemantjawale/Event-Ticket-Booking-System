import { accounts, api, credentials } from "./api.js";

export const session = async (name: string, admin = false) => {
    const data = credentials(name);
    await api.post("/api/auth/register").send(data).expect(201);
    if (admin) await accounts.updateOne({ email: data.email }, { $set: { role: "admin" } });
    const { body } = await api.post("/api/auth/login").send(data).expect(200);
    return { Authorization: "Bearer " + body.token };
};

export const fixture = (code: string, days = 5) => ({
    code, name: "Monsoon Sessions", venue: "Mumbai", category: "Music",
    date: new Date(Date.now() + days * 86400000).toISOString(), price: 399.50, seats: 5,
});
