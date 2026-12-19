const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DEMO_MODE = "true";
process.env.SEED_DEMO_DATA = "false";

const demoStore = require("../backend/services/demoStore");

test("demo mode starts empty unless fixture seeding is explicitly enabled", () => {
  for (const collection of ["users", "hotels", "menuItems", "tables", "orders", "reservations", "payments", "supportTickets"]) {
    assert.deepEqual(demoStore[collection], []);
  }
});
