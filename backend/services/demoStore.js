const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const { isDemoMode } = require("../config/runtime");

const storePath = path.join(__dirname, "..", "data", "demo-store.json");

const demoStore = {
  users: [],
  hotels: [],
  menuItems: [],
  tables: [],
  orders: [],
  reservations: [],
  payments: [],
  supportTickets: [],
  initialized: false
};

function loadSavedData() {
  if (!fs.existsSync(storePath)) return false;
  const saved = JSON.parse(fs.readFileSync(storePath, "utf8"));
  for (const key of ["users", "hotels", "menuItems", "tables", "orders", "reservations", "payments", "supportTickets"]) {
    if (Array.isArray(saved[key])) demoStore[key] = saved[key];
  }
  return true;
}

function saveDemoStore() {
  if (!isDemoMode()) {
    return require("./store").persistStore(demoStore);
  }
  try {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const { users, hotels, menuItems, tables, orders, reservations, payments, supportTickets } = demoStore;
    fs.writeFileSync(storePath, JSON.stringify({ users, hotels, menuItems, tables, orders, reservations, payments, supportTickets }, null, 2), "utf8");
  } catch (error) {
    throw new Error(`Could not save local demo data: ${error.message}`, { cause: error });
  }
}

function seedDemoData() {
  if (demoStore.initialized) return;
  if (loadSavedData()) {
    demoStore.initialized = true;
    return;
  }
  if (!isDemoMode()) {
    demoStore.initialized = true;
    return;
  }
  const demoUsers = [
    { _id: "user-owner-1", name: "Hamza Khan", email: "owner@dineinroyal.com", phone: "+92 300 1112233", role: "HOTEL_OWNER", password: process.env.DEMO_OWNER_PASSWORD },
    { _id: "user-consumer-1", name: "Ayesha Malik", email: "consumer@dineinroyal.com", phone: "+92 300 2223344", role: "CONSUMER", password: process.env.DEMO_CONSUMER_PASSWORD },
    { _id: "user-admin-1", name: "Dineora Admin", email: process.env.ADMIN_EMAIL || "admin@dineinroyal.com", phone: "+92 300 0000000", role: "SUPER_ADMIN", password: process.env.ADMIN_PASSWORD }
  ];
  demoStore.users.push(...demoUsers
    .filter(user => user.password)
    .map(({ password, ...user }) => ({
      ...user,
      passwordHash: bcrypt.hashSync(password, 10),
      accountStatus: "ACTIVE"
    })));

  demoStore.hotels.push(
    { _id: "hotel-1", ownerId: "user-owner-1", hotelName: "The Royal Courtyard", address: "Mall Road", city: "Lahore", description: "Premium Pakistani dining in an elegant courtyard setting.", contactNumber: "+92 42 1112233", approvalStatus: "APPROVED", isActive: true, coverImage: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=85" },
    { _id: "hotel-2", ownerId: "user-owner-2", hotelName: "Spice Garden", address: "F-7 Markaz", city: "Islamabad", description: "A modern kitchen for Chinese, pizza and fast-food favorites.", contactNumber: "+92 51 1112233", approvalStatus: "APPROVED", isActive: true, coverImage: "https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=900&q=85" }
  );

  demoStore.menuItems.push(
    { _id: "menu-1", hotelId: "hotel-1", foodName: "Chicken Biryani", description: "Fragrant basmati rice with spiced chicken.", category: "Pakistani", price: 450, discountPrice: null, preparationTime: 20, isAvailable: true, image: "https://images.unsplash.com/photo-1563379926898-05f4575a45d8?auto=format&fit=crop&w=600&q=85" },
    { _id: "menu-2", hotelId: "hotel-1", foodName: "Chicken Burger", description: "Crispy chicken, cheese and signature sauce.", category: "Fast Food", price: 650, discountPrice: null, preparationTime: 15, isAvailable: true, image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=85" },
    { _id: "menu-3", hotelId: "hotel-1", foodName: "Fresh Juice", description: "Freshly squeezed seasonal juice.", category: "Drinks", price: 250, discountPrice: null, preparationTime: 5, isAvailable: true, image: "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=600&q=85" },
    { _id: "menu-4", hotelId: "hotel-2", foodName: "Chicken Pizza", description: "Wood-fired pizza with chicken and herbs.", category: "Pizza", price: 1500, discountPrice: 1350, preparationTime: 25, isAvailable: true, image: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=600&q=85" }
  );

  demoStore.tables.push(
    { _id: "table-1", hotelId: "hotel-1", tableNumber: "T01", capacity: 2, tableType: "Couple", status: "AVAILABLE", currentOrderId: null, occupiedAt: null, expectedReleaseAt: null },
    { _id: "table-2", hotelId: "hotel-1", tableNumber: "T02", capacity: 4, tableType: "Family", status: "AVAILABLE", currentOrderId: null, occupiedAt: null, expectedReleaseAt: null },
    { _id: "table-3", hotelId: "hotel-1", tableNumber: "T03", capacity: 6, tableType: "Group", status: "OCCUPIED", currentOrderId: "order-demo", occupiedAt: new Date(), expectedReleaseAt: new Date(Date.now() + 20 * 60000) }
  );

  demoStore.initialized = true;
  saveDemoStore();
}

if (isDemoMode() && process.env.SEED_DEMO_DATA === "true") {
  seedDemoData();
} else {
  demoStore.initialized = true;
}

module.exports = demoStore;
module.exports.saveDemoStore = saveDemoStore;
