export const getMongoUri = (env: NodeJS.ProcessEnv): string => {
    const key = env.NODE_ENV === "test" ? "MONGODB_TEST_URI" : "MONGODB_URI";
    const uri = env[key]?.trim();

    if (!uri) {
        throw new Error(`${key} is required`);
    }

    return uri;
};
