const { getDatabaseProvider } = require("../config/db");

function getStoreAdapter() {
  return require(getDatabaseProvider() === "mongodb" ? "./mongodbStore" : "./postgresStore");
}

module.exports = {
  loadStore: (...args) => getStoreAdapter().loadStore(...args),
  persistStore: (...args) => getStoreAdapter().persistStore(...args)
};
