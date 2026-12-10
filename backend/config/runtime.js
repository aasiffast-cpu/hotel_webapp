function isDemoMode() {
  return process.env.DEMO_MODE === "true" && process.env.NODE_ENV !== "production";
}

module.exports = { isDemoMode };
