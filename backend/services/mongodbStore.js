const fs = require("fs");
const path = require("path");
const { getMongoDatabase } = require("../config/db");

const legacyStorePath = path.join(__dirname, "..", "data", "demo-store.json");
const migrationName = "import-legacy-demo-store-v1";
const collections = ["users", "hotels", "menuItems", "tables", "orders", "reservations", "payments", "supportTickets"];

let saveQueue = Promise.resolve();
let latestSave = 0;
let committedSnapshot;

function getId(record, collection) {
  const id = record?._id ?? record?.id;
  if (typeof id !== "string" || !id.trim()) {
    throw new Error(`Cannot persist ${collection} record without an id.`);
  }
  return id;
}

function cloneStore(store) {
  return Object.fromEntries(collections.map(collection => [
    collection,
    JSON.parse(JSON.stringify(store[collection] || []))
  ]));
}

async function writeCollection(collection, records, ignoreConflicts, previousRecords = []) {
  const mongoCollection = getMongoDatabase().collection(collection);
  const previousById = new Map(previousRecords.map(record => [getId(record, collection), record]));
  const activeIds = new Set();
  const operations = [];

  for (const record of records) {
    const id = getId(record, collection);
    if (activeIds.has(id)) throw new Error(`Duplicate id "${id}" in ${collection}.`);
    activeIds.add(id);
    if (!ignoreConflicts && JSON.stringify(previousById.get(id)) === JSON.stringify(record)) continue;
    operations.push({
      updateOne: {
        filter: { _id: id },
        update: ignoreConflicts
          ? { $setOnInsert: { data: record } }
          : { $set: { data: record } },
        upsert: true
      }
    });
  }

  if (operations.length) await mongoCollection.bulkWrite(operations, { ordered: true });
  if (!ignoreConflicts) {
    const removedIds = [...previousById.keys()].filter(id => !activeIds.has(id));
    if (removedIds.length) await mongoCollection.deleteMany({ _id: { $in: removedIds } });
  }
}

async function importLegacyStore(store) {
  if (!fs.existsSync(legacyStorePath)) return false;
  const database = getMongoDatabase();
  const migrations = database.collection("app_migrations");
  if (await migrations.findOne({ _id: migrationName })) return false;

  for (const collection of collections) {
    await writeCollection(collection, store[collection] || [], true);
  }
  try {
    await migrations.insertOne({ _id: migrationName, completedAt: new Date() });
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw new Error(`Legacy JSON import failed; the backup was left untouched: ${error.message}`, { cause: error });
  }
}

async function loadStore(store) {
  const database = getMongoDatabase();
  for (const collection of collections) {
    const records = await database.collection(collection)
      .find({}, { projection: { data: 1 } })
      .sort({ _id: 1 })
      .toArray();
    store[collection] = records.map(record => record.data);
  }
  committedSnapshot = cloneStore(store);
}

async function writeSnapshot(snapshot) {
  for (const collection of collections) {
    await writeCollection(
      collection,
      snapshot[collection],
      false,
      committedSnapshot?.[collection] || []
    );
  }
}

async function persistStore(store) {
  const snapshot = cloneStore(store);
  const saveId = ++latestSave;
  const save = saveQueue.then(() => writeSnapshot(snapshot)).then(() => {
    committedSnapshot = snapshot;
  }).catch(error => {
    if (saveId === latestSave && committedSnapshot) {
      for (const collection of collections) {
        store[collection] = JSON.parse(JSON.stringify(committedSnapshot[collection]));
      }
    }
    throw new Error(`Could not persist application data to MongoDB: ${error.message}`, { cause: error });
  });
  saveQueue = save.catch(() => {});
  return save;
}

module.exports = { importLegacyStore, loadStore, persistStore };
