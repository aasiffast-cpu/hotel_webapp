const fs = require("fs");
const path = require("path");
const { getPool } = require("../config/db");

const legacyStorePath = path.join(__dirname, "..", "data", "demo-store.json");
const migrationName = "import-legacy-demo-store-v1";

const collections = [
  {
    key: "users",
    table: "users",
    columns: ["email", "role", "account_status"],
    values: record => [record.email, record.role, record.accountStatus]
  },
  {
    key: "hotels",
    table: "hotels",
    columns: ["owner_id", "approval_status", "is_active"],
    values: record => [record.ownerId || null, record.approvalStatus || null, record.isActive ?? null]
  },
  {
    key: "menuItems",
    table: "menu_items",
    columns: ["hotel_id", "category", "is_available"],
    values: record => [record.hotelId || null, record.category || null, record.isAvailable ?? null]
  },
  {
    key: "tables",
    table: "restaurant_tables",
    columns: ["hotel_id", "table_number", "status"],
    values: record => [record.hotelId || null, record.tableNumber || null, record.status || null]
  },
  {
    key: "orders",
    table: "orders",
    columns: ["hotel_id", "consumer_id", "status", "created_at"],
    values: record => [record.hotelId || null, record.consumerId || null, record.status || null, toTimestamp(record.createdAt)]
  },
  {
    key: "reservations",
    table: "reservations",
    columns: ["hotel_id", "consumer_id", "table_id", "status", "reservation_at"],
    values: record => [record.hotelId || null, record.consumerId || null, record.tableId || null, record.status || null, toTimestamp(record.reservationAt)]
  },
  {
    key: "payments",
    table: "payments",
    columns: ["order_id", "consumer_id", "hotel_id", "status", "amount"],
    values: record => [record.orderId || null, record.consumerId || null, record.hotelId || null, record.status || null, record.amount != null && Number.isFinite(Number(record.amount)) ? Number(record.amount) : null]
  },
  {
    key: "supportTickets",
    table: "support_tickets",
    columns: ["hotel_id", "consumer_id", "status"],
    values: record => [record.hotelId || null, record.consumerId || null, record.status || null]
  }
];

let saveQueue = Promise.resolve();
let latestSave = 0;
let committedSnapshot;

function toTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getId(record, collection) {
  const id = record?._id ?? record?.id;
  if (typeof id !== "string" || !id.trim()) {
    throw new Error(`Cannot persist ${collection.key} record without an id.`);
  }
  return id;
}

function getInsertStatement(collection, ignoreConflicts) {
  const fields = ["id", ...collection.columns, "data"];
  const placeholders = fields.map((_, index) => `$${index + 1}`);
  const conflict = ignoreConflicts ? "DO NOTHING" : `DO UPDATE SET ${[
    ...collection.columns.map(column => `${column} = EXCLUDED.${column}`),
    "data = EXCLUDED.data"
  ].join(", ")}`;
  return `INSERT INTO ${collection.table} (${fields.join(", ")}) VALUES (${placeholders.join(", ")}) ON CONFLICT (id) ${conflict}`;
}

async function writeCollection(client, collection, records, ignoreConflicts, previousRecords = []) {
  const statement = getInsertStatement(collection, ignoreConflicts);
  const previousById = new Map(previousRecords.map(record => [getId(record, collection), record]));
  const activeIds = new Set();
  for (const record of records) {
    const id = getId(record, collection);
    if (activeIds.has(id)) throw new Error(`Duplicate id "${id}" in ${collection.key}.`);
    activeIds.add(id);
    if (!ignoreConflicts && JSON.stringify(previousById.get(id)) === JSON.stringify(record)) continue;
    await client.query(statement, [id, ...collection.values(record), JSON.stringify(record)]);
  }
  if (!ignoreConflicts) {
    const removedIds = [...previousById.keys()].filter(id => !activeIds.has(id));
    if (removedIds.length) {
      await client.query(`DELETE FROM ${collection.table} WHERE id = ANY($1::text[])`, [removedIds]);
    }
  }
}

async function importLegacyStore(store) {
  if (!fs.existsSync(legacyStorePath)) return false;
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('dinein-royal-legacy-import'))");
    const existing = await client.query("SELECT 1 FROM app_migrations WHERE name = $1", [migrationName]);
    if (existing.rows.length) {
      await client.query("COMMIT");
      return false;
    }
    for (const collection of collections) {
      await writeCollection(client, collection, store[collection.key] || [], true);
    }
    await client.query("INSERT INTO app_migrations (name) VALUES ($1)", [migrationName]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw new Error(`Legacy JSON import failed; the backup was left untouched: ${error.message}`, { cause: error });
  } finally {
    client.release();
  }
}

async function loadStore(store) {
  const client = await getPool().connect();
  try {
    for (const collection of collections) {
      const result = await client.query(`SELECT data FROM ${collection.table} ORDER BY id`);
      store[collection.key] = result.rows.map(row => row.data);
    }
    committedSnapshot = cloneStore(store);
  } finally {
    client.release();
  }
}

function cloneStore(store) {
  return Object.fromEntries(collections.map(collection => [
    collection.key,
    JSON.parse(JSON.stringify(store[collection.key] || []))
  ]));
}

async function persistStore(store) {
  const snapshot = cloneStore(store);
  const saveId = ++latestSave;
  const save = saveQueue.then(() => writeSnapshot(snapshot)).then(() => {
    committedSnapshot = snapshot;
  }).catch(error => {
    if (saveId === latestSave && committedSnapshot) {
      for (const collection of collections) {
        store[collection.key] = JSON.parse(JSON.stringify(committedSnapshot[collection.key]));
      }
    }
    throw error;
  });
  saveQueue = save.catch(() => {});
  return save;
}

async function writeSnapshot(snapshot) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('dinein-royal-store-write'))");
    for (const collection of collections) {
      await writeCollection(client, collection, snapshot[collection.key], false, committedSnapshot?.[collection.key] || []);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw new Error(`Could not persist application data to PostgreSQL: ${error.message}`, { cause: error });
  } finally {
    client.release();
  }
}

module.exports = { importLegacyStore, loadStore, persistStore };
