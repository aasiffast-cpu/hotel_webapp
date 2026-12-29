const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "profile-notif-tests-only-secret-32b";
process.env.DEMO_MODE = "false";

const demoStore = require("../backend/services/demoStore");
demoStore.saveDemoStore = async () => {};
const app = require("../backend/app");

test("profile editing, password change, and role-based notifications work end to end", async t => {
  const initialHash = await bcrypt.hash("OldPass123!", 4);
  const consumer = {
    _id: "pn-consumer",
    name: "Ayesha",
    email: "ayesha@test.example",
    phone: "+92 300 1111111",
    passwordHash: initialHash,
    role: "CONSUMER",
    accountStatus: "ACTIVE",
    deliveryAddress: "Model Town, Lahore",
    deliveryLocation: { latitude: 31.48, longitude: 74.32, city: "Lahore" }
  };
  const owner = {
    _id: "pn-owner",
    name: "Bilal",
    email: "bilal@test.example",
    phone: "+92 300 2222222",
    passwordHash: initialHash,
    role: "HOTEL_OWNER",
    accountStatus: "ACTIVE"
  };
  const admin = {
    _id: "pn-admin",
    name: "Admin",
    email: "admin@test.example",
    phone: "+92 300 3333333",
    passwordHash: initialHash,
    role: "SUPER_ADMIN",
    accountStatus: "ACTIVE"
  };
  const pendingHotel = {
    _id: "pn-hotel-1",
    ownerId: owner._id,
    hotelName: "Royal Test Kitchen",
    city: "Sahiwal",
    approvalStatus: "PENDING",
    isActive: true,
    createdAt: new Date().toISOString()
  };

  demoStore.users = [consumer, owner, admin];
  demoStore.hotels = [pendingHotel];
  demoStore.orders = [{
    _id: "pn-order-1",
    consumerId: consumer._id,
    hotelId: pendingHotel._id,
    status: "PREPARING",
    orderType: "DELIVERY",
    totalAmount: 1850,
    createdAt: new Date().toISOString()
  }];
  demoStore.reservations = [];
  demoStore.supportTickets = [];

  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const consumerToken = jwt.sign({ sub: consumer._id, role: consumer.role }, process.env.JWT_SECRET);
  const ownerToken = jwt.sign({ sub: owner._id, role: owner.role }, process.env.JWT_SECRET);
  const adminToken = jwt.sign({ sub: admin._id, role: admin.role }, process.env.JWT_SECRET);

  // Unauthenticated notifications rejected
  const unauth = await fetch(`${origin}/api/notifications`);
  assert.equal(unauth.status, 401);

  // Role-based notifications
  const cNotif = await fetch(`${origin}/api/notifications`, {
    headers: { Authorization: `Bearer ${consumerToken}` }
  }).then(r => r.json());
  assert.equal(cNotif.success, true);
  assert.ok(cNotif.data.some(n => n.title.includes("PREPARING")));

  const oNotif = await fetch(`${origin}/api/notifications`, {
    headers: { Authorization: `Bearer ${ownerToken}` }
  }).then(r => r.json());
  assert.equal(oNotif.success, true);
  assert.ok(oNotif.data.some(n => n.title.includes("PENDING")));

  const aNotif = await fetch(`${origin}/api/notifications`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  }).then(r => r.json());
  assert.equal(aNotif.success, true);
  assert.ok(aNotif.data.some(n => n.title.includes("Pending hotel application")));

  // Edit consumer profile without delivery fields -> preserves saved address
  const editOk = await fetch(`${origin}/api/auth/profile`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${consumerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Ayesha Khan", phone: "+92 300 9999999" })
  });
  const editBody = await editOk.json();
  assert.equal(editOk.status, 200);
  assert.equal(editBody.data.user.name, "Ayesha Khan");
  assert.equal(editBody.data.user.phone, "+92 300 9999999");
  assert.equal(editBody.data.user.deliveryAddress, "Model Town, Lahore");

  // Wrong current password rejected
  const badPwd = await fetch(`${origin}/api/auth/profile`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${consumerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Ayesha Khan",
      phone: "+92 300 9999999",
      currentPassword: "WrongPassword!",
      newPassword: "NewStrongPassword1!",
      confirmNewPassword: "NewStrongPassword1!"
    })
  });
  assert.equal(badPwd.status, 400);

  // Valid password change updates hash
  const goodPwd = await fetch(`${origin}/api/auth/profile`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${consumerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Ayesha Khan",
      phone: "+92 300 9999999",
      currentPassword: "OldPass123!",
      newPassword: "NewStrongPassword1!",
      confirmNewPassword: "NewStrongPassword1!"
    })
  });
  assert.equal(goodPwd.status, 200);
  assert.equal(await bcrypt.compare("NewStrongPassword1!", consumer.passwordHash), true);
});
