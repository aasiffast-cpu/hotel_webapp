require("dotenv").config();
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const connectDatabase = require("../backend/config/db");
const demoStore = require("../backend/services/demoStore");
const { isDemoMode } = require("../backend/config/runtime");
const { closeDatabase } = require("../backend/config/db");
const { validateAdminPassword } = require("../backend/config/production");

async function createAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD are required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("ADMIN_EMAIL must be a valid email address.");
  validateAdminPassword(password);
  if (!isDemoMode()) await connectDatabase(demoStore);

  const passwordHash = await bcrypt.hash(password, 12);
  let admin = demoStore.users.find(user => user.email?.toLowerCase() === email);
  if (admin) {
    Object.assign(admin, { name: "Dineora Admin", phone: "0000000000", passwordHash, role: "SUPER_ADMIN", accountStatus: "ACTIVE" });
  } else {
    admin = { _id: `user-${crypto.randomUUID()}`, name: "Dineora Admin", email, phone: "0000000000", passwordHash, role: "SUPER_ADMIN", accountStatus: "ACTIVE" };
    demoStore.users.push(admin);
  }
  await demoStore.saveDemoStore();

  console.log(`Super admin ready: ${admin.email}`);
}

createAdmin().catch(async error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(closeDatabase);
