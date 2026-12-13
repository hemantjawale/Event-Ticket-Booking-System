// Browser clients use the configured static site. Server-to-server calls have no Origin.
export const allowsOrigin = (origin?: string): boolean => {
    if (!origin) return true;
    const site = process.env.FRONTEND_URL?.trim().replace(/\/+$/, "");
    if (site) return origin === site;
    return process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
};
