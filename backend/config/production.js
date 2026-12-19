function validateProductionConfig(env = process.env) {
  if (env.NODE_ENV !== "production") return;

  if (env.DEMO_MODE === "true") {
    throw new Error("DEMO_MODE must be disabled in production.");
  }
  if (env.SEED_DEMO_DATA === "true") {
    throw new Error("SEED_DEMO_DATA must be disabled in production.");
  }

  const jwtSecret = env.JWT_SECRET || "";
  if (Buffer.byteLength(jwtSecret, "utf8") < 32 || /change-this|replace-with|placeholder|your-secret/i.test(jwtSecret)) {
    throw new Error("Production requires a unique JWT_SECRET of at least 32 bytes.");
  }

  let clientUrl;
  try {
    clientUrl = new URL(env.CLIENT_URL || "");
  } catch {
    throw new Error("Production requires CLIENT_URL to be a valid HTTPS origin.");
  }
  if (clientUrl.protocol !== "https:" || clientUrl.origin !== env.CLIENT_URL.replace(/\/$/, "")) {
    throw new Error("Production requires CLIENT_URL to be a valid HTTPS origin.");
  }

  const provider = (env.DB_PROVIDER || "postgres").trim().toLowerCase();
  if (provider === "postgres") {
    if (env.EMBEDDED_POSTGRES === "true") {
      throw new Error("Embedded PostgreSQL is not supported in production; configure DATABASE_URL.");
    }
    if (!env.DATABASE_URL) throw new Error("Production requires DATABASE_URL.");
  } else if (provider === "mongodb") {
    if (!env.MONGODB_URI) throw new Error("Production requires MONGODB_URI.");
  } else {
    throw new Error(`Unsupported DB_PROVIDER "${provider}". Use "postgres" or "mongodb".`);
  }
}

function validateAdminPassword(password) {
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") < 16 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("ADMIN_PASSWORD must be between 16 and 72 bytes.");
  }
  if (/replace-with|change-this|password|admin123/i.test(password)) {
    throw new Error("ADMIN_PASSWORD must not use a placeholder or common password.");
  }

  const characterClasses = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z0-9]/.test(password)
  ].filter(Boolean).length;
  if (characterClasses < 3) {
    throw new Error("ADMIN_PASSWORD must use at least three character types: lowercase, uppercase, number, or symbol.");
  }
}

module.exports = { validateProductionConfig, validateAdminPassword };
