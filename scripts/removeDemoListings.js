require("dotenv").config();

const connectDatabase = require("../backend/config/db");
const { closeDatabase } = require("../backend/config/db");
const demoStore = require("../backend/services/demoStore");
const { isDemoMode } = require("../backend/config/runtime");
const { deleteHotel } = require("../backend/services/hotelService");

const sampleHotels = new Map([
  ["hotel-1", "The Royal Courtyard"],
  ["hotel-2", "Spice Garden"]
]);

async function removeDemoListings() {
  if (isDemoMode()) throw new Error("Disable DEMO_MODE before cleaning a persistent database.");
  await connectDatabase(demoStore);

  const fixtures = demoStore.hotels.filter(hotel => sampleHotels.get(hotel._id) === hotel.hotelName);
  const summary = fixtures.map(hotel => ({
    id: hotel._id,
    menuItems: demoStore.menuItems.filter(item => item.hotelId === hotel._id).length,
    tables: demoStore.tables.filter(table => table.hotelId === hotel._id).length
  }));
  console.log(JSON.stringify({ matchingFixtures: summary }, null, 2));

  if (!process.argv.includes("--apply")) {
    console.log("Dry run only. No data changed. Re-run with --apply to delete these exact seeded listings.");
    return;
  }

  for (const fixture of fixtures) {
    await deleteHotel(fixture._id);
  }
  console.log(`Deleted ${fixtures.length} seeded hotel listing(s). Historical orders, reservations, payments, and support tickets were retained.`);
}

removeDemoListings()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
