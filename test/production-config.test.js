const test = require("node:test");
const assert = require("node:assert/strict");
const { validateProductionConfig, validateAdminPassword } = require("../backend/config/production");

const validProductionConfig = {
  NODE_ENV: "production",
  DEMO_MODE: "false",
  JWT_SECRET: "a-secure-random-production-signing-secret",
  CLIENT_URL: "https://dinein.example.com",
  DB_PROVIDER: "postgres",
  DATABASE_URL: "postgres://user:password@database.example.com/app",
  EMBEDDED_POSTGRES: "false"
};

test("production refuses embedded storage and placeholder signing secrets", () => {
  assert.doesNotThrow(() => validateProductionConfig(validProductionConfig));
  assert.throws(() => validateProductionConfig({ ...validProductionConfig, EMBEDDED_POSTGRES: "true" }), /Embedded PostgreSQL/);
  assert.throws(() => validateProductionConfig({ ...validProductionConfig, SEED_DEMO_DATA: "true" }), /SEED_DEMO_DATA/);
  assert.throws(() => validateProductionConfig({ ...validProductionConfig, JWT_SECRET: "change-this-to-a-long-random-secret" }), /JWT_SECRET/);
  assert.throws(() => validateProductionConfig({ ...validProductionConfig, CLIENT_URL: "http://dinein.example.com" }), /HTTPS origin/);
});

test("admin bootstrap rejects weak or placeholder passwords", () => {
  assert.doesNotThrow(() => validateAdminPassword("M0re-Than-16-Strong!"));
  assert.throws(() => validateAdminPassword("Short1!"), /16 and 72 bytes/);
  assert.throws(() => validateAdminPassword("replace-with-unique-password"), /placeholder or common/);
});
