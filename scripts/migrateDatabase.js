require("dotenv").config();

const demoStore = require("../backend/services/demoStore");
const connectDatabase = require("../backend/config/db");
const { closeDatabase, getDatabaseProvider } = require("../backend/config/db");

async function migrateDatabase() {
  if (process.env.DEMO_MODE === "true" && process.env.NODE_ENV !== "production") {
    throw new Error(`Set DEMO_MODE=false in .env before migrating data to ${getDatabaseProvider()}.`);
  }
  await connectDatabase(demoStore);
  await closeDatabase();
}

migrateDatabase().catch(async error => {
  console.error(error.message);
  await closeDatabase();
  process.exitCode = 1;
});
