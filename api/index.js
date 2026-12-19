const app = require("../backend/app");
const demoStore = require("../backend/services/demoStore");
const connectDatabase = require("../backend/config/db");

let databaseStartup;

function initializeDatabase() {
  if (!databaseStartup) {
    databaseStartup = connectDatabase(demoStore).catch(error => {
      databaseStartup = undefined;
      throw error;
    });
  }
  return databaseStartup;
}

function restoreApiPath(req) {
  const url = new URL(req.url, "http://localhost");
  const routedPath = url.searchParams.get("path");
  if (routedPath === null) return;
  url.searchParams.delete("path");
  const pathname = routedPath ? `/api/${routedPath}` : "/api";
  const query = url.searchParams.toString();
  req.url = query ? `${pathname}?${query}` : pathname;
}

module.exports = async function handler(req, res) {
  restoreApiPath(req);
  try {
    await initializeDatabase();
  } catch (error) {
    console.error(`Vercel API database startup failed: ${error.message}`);
    return res.status(503).json({
      success: false,
      message: "The service is temporarily unavailable because the database could not be reached."
    });
  }

  return app(req, res);
};
