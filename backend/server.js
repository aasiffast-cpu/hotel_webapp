require("dotenv").config();
const http = require("http");
const app = require("./app");
const connectDatabase = require("./config/db");
const { isDemoMode } = require("./config/runtime");
const demoStore = require("./services/demoStore");
const { closeDatabase } = require("./config/db");

const port = process.env.PORT || 5000;
const server = http.createServer(app);

server.on("error", error => {
  if (server.listening) console.error(`HTTP server error: ${error.message}`);
});

async function start() {
  if (isDemoMode()) {
    console.warn("Running local demo mode. Data is saved to backend/data/demo-store.json; no live payment is processed.");
  } else {
    await connectDatabase(demoStore);
  }

  await new Promise((resolve, reject) => {
    const onError = error => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port);
  });
  console.log(`Dineora running at http://localhost:${port}`);
}

start().catch(async error => {
  console.error(`Server startup failed: ${error.message}`);
  await closeDatabase();
  process.exitCode = 1;
});
