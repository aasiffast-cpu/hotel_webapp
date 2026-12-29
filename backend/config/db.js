const fs = require("fs/promises");
const path = require("path");
const { Pool } = require("pg");
const { MongoClient } = require("mongodb");
const { validateProductionConfig } = require("./production");

let pool;
let mongoClient;
let mongoDatabase;
let activeProvider;

function getDatabaseProvider() {
  const provider = (activeProvider || process.env.DB_PROVIDER || "postgres").trim().toLowerCase();
  if (!["postgres", "mongodb"].includes(provider)) {
    throw new Error(`Unsupported DB_PROVIDER "${provider}". Use "postgres" or "mongodb".`);
  }
  return provider;
}

function getPool() {
  if (getDatabaseProvider() !== "postgres") {
    throw new Error("PostgreSQL is not the active database provider.");
  }
  if (!pool) throw new Error("PostgreSQL connection has not been initialized.");
  return pool;
}

function getMongoDatabase() {
  if (getDatabaseProvider() !== "mongodb") {
    throw new Error("MongoDB is not the active database provider.");
  }
  if (!mongoDatabase) throw new Error("MongoDB connection has not been initialized.");
  return mongoDatabase;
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
    validateProductionConfig();
    activeProvider = getDatabaseProvider();
    if (activeProvider === "mongodb") {
      if (!process.env.MONGODB_URI) {
        throw new Error("MONGODB_URI is missing. Configure a MongoDB connection string.");
      }
      mongoClient = new MongoClient(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: process.env.VERCEL === "1" ? 5 : 10
      });
      await mongoClient.connect();
      mongoDatabase = mongoClient.db(process.env.MONGODB_DATABASE || undefined);
      await mongoDatabase.command({ ping: 1 });
      await mongoDatabase.collection("users").createIndex({ "data.email": 1 }, { unique: true, sparse: true });

      const { loadStore } = require("../services/mongodbStore");
      await loadStore(demoStore);
      const counts = ["users", "hotels", "menuItems", "tables", "orders", "reservations", "payments"]
        .map(key => `${key}=${demoStore[key].length}`)
        .join(", ");
      console.log(`MongoDB connected; loaded ${counts}.`);
      return;
    }

    if (process.env.EMBEDDED_POSTGRES === "true") {
      const { PGlite } = await import("@electric-sql/pglite");
      const databasePath = process.env.EMBEDDED_POSTGRES_PATH
        ? path.resolve(process.env.EMBEDDED_POSTGRES_PATH)
        : path.join(__dirname, "..", "data", "postgresql");
      await fs.mkdir(path.dirname(databasePath), { recursive: true });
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
        max: process.env.VERCEL === "1" ? 1 : 10
      });
      pool.on("error", error => console.error(`Unexpected PostgreSQL pool error: ${error.message}`));
    }

    await pool.query("SELECT 1");
    const schema = await fs.readFile(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
    if (pool.exec) await pool.exec(schema);
    else await pool.query(schema);
    const { loadStore } = require("../services/postgresStore");
    await loadStore(demoStore);
    const counts = ["users", "hotels", "menuItems", "tables", "orders", "reservations", "payments"]
      .map(key => `${key}=${demoStore[key].length}`)
      .join(", ");
    console.log(`PostgreSQL connected; loaded ${counts}.`);
  } catch (error) {
    const provider = activeProvider || (process.env.DB_PROVIDER || "postgres").trim().toLowerCase();
    if (pool) {
      await pool.end();
      pool = undefined;
    }
    if (mongoClient) {
      await mongoClient.close();
      mongoClient = undefined;
      mongoDatabase = undefined;
    }
    activeProvider = undefined;
    throw new Error(`${provider} startup failed: ${error.message}`, { cause: error });
  }
}

async function closeDatabase() {
  if (pool) {
    const activePool = pool;
    pool = undefined;
    await activePool.end();
  }
  if (mongoClient) {
    const activeClient = mongoClient;
    mongoClient = undefined;
    mongoDatabase = undefined;
    await activeClient.close();
  }
  activeProvider = undefined;
}

module.exports = connectDatabase;
module.exports.getPool = getPool;
module.exports.getMongoDatabase = getMongoDatabase;
module.exports.getDatabaseProvider = getDatabaseProvider;
module.exports.closeDatabase = closeDatabase;
