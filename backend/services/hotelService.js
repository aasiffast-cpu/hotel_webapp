const demoStore = require("./demoStore");

async function deleteHotel(hotelId) {
  const hotel = demoStore.hotels.find(entry => entry._id === hotelId);
  if (!hotel) return null;

  const previous = {
    hotels: demoStore.hotels,
    menuItems: demoStore.menuItems,
    tables: demoStore.tables
  };
  const removedMenuItems = demoStore.menuItems.filter(item => item.hotelId === hotelId).length;
  const removedTables = demoStore.tables.filter(table => table.hotelId === hotelId).length;
  demoStore.hotels = demoStore.hotels.filter(entry => entry._id !== hotelId);
  demoStore.menuItems = demoStore.menuItems.filter(item => item.hotelId !== hotelId);
  demoStore.tables = demoStore.tables.filter(table => table.hotelId !== hotelId);

  try {
    await demoStore.saveDemoStore();
  } catch (error) {
    Object.assign(demoStore, previous);
    throw error;
  }

  return { hotel, removedMenuItems, removedTables };
}

module.exports = { deleteHotel };
