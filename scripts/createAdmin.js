require("dotenv").config();
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const connectDatabase = require("../backend/config/db");
const demoStore = require("../backend/services/demoStore");
const { isDemoMode } = require("../backend/config/runtime");
const { closeDatabase } = require("../backend/config/db");

async function createAdmin() {
  if (!isDemoMode()) await connectDatabase(demoStore);

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD are required.");

  const passwordHash = await bcrypt.hash(password, 12);
  const normalizedEmail = email.toLowerCase();
  let admin = demoStore.users.find(user => user.email === normalizedEmail);
  if (admin) {
    Object.assign(admin, { name: "DineIn Royal Admin", phone: "0000000000", passwordHash, role: "SUPER_ADMIN", accountStatus: "ACTIVE" });
  } else {
    admin = { _id: `user-${crypto.randomUUID()}`, name: "DineIn Royal Admin", email: normalizedEmail, phone: "0000000000", passwordHash, role: "SUPER_ADMIN", accountStatus: "ACTIVE" };
    demoStore.users.push(admin);
  }
  await demoStore.saveDemoStore();

  console.log(`Super admin ready: ${admin.email}`);
}

createAdmin().catch(async error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(closeDatabase);
