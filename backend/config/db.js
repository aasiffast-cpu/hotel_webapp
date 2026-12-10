const fs = require("fs/promises");
const path = require("path");
const { Pool } = require("pg");

let pool;

function getPool() {
  if (!pool) throw new Error("PostgreSQL connection has not been initialized.");
  return pool;
}

function createEmbeddedPool(database) {
  return {
    query: (sql, values) => database.query(sql, values),
    exec: sql => database.exec(sql),
    connect: async () => ({
      query: (sql, values) => database.query(sql, values),
      release: () => {}
    }),
    end: () => database.close()
  };
}

async function connectDatabase(demoStore) {
  try {
    if (process.env.EMBEDDED_POSTGRES === "true") {
      const { PGlite } = await import("@electric-sql/pglite");
      const databasePath = path.join(__dirname, "..", "data", "postgresql");
      const database = new PGlite(databasePath);
      await database.waitReady;
      pool = createEmbeddedPool(database);
      console.log("Embedded PostgreSQL initialized with persistent local storage.");
    } else {
      if (!process.env.DATABASE_URL) {
        throw new Error("DATABASE_URL is missing. Configure PostgreSQL or enable EMBEDDED_POSTGRES.");
      }
      pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        connectionTimeoutMillis: 10000,
        max: 10
      });
      pool.on("error", error => console.error(`Unexpected PostgreSQL pool error: ${error.message}`));
    }

    await pool.query("SELECT 1");
    const schema = await fs.readFile(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
    if (pool.exec) await pool.exec(schema);
    else await pool.query(schema);
    const { importLegacyStore, loadStore } = require("../services/postgresStore");
    const imported = await importLegacyStore(demoStore);
    await loadStore(demoStore);
    const counts = ["users", "hotels", "menuItems", "tables", "orders", "reservations", "payments"]
      .map(key => `${key}=${demoStore[key].length}`)
      .join(", ");
    console.log(`PostgreSQL connected; ${imported ? "legacy JSON imported; " : ""}loaded ${counts}.`);
  } catch (error) {
    await pool.end();
    pool = undefined;
    throw new Error(`PostgreSQL startup failed: ${error.message}`, { cause: error });
  }
}

async function closeDatabase() {
  if (!pool) return;
  const activePool = pool;
  pool = undefined;
  await activePool.end();
}

module.exports = connectDatabase;
module.exports.getPool = getPool;
module.exports.closeDatabase = closeDatabase;
