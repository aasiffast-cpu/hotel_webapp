const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "feature-tests-only-secret";
process.env.DEMO_MODE = "false";

const demoStore = require("../backend/services/demoStore");
demoStore.saveDemoStore = async () => {};
const app = require("../backend/app");

test("delivery, inventory, waitlist, tickets, and localized pages work end to end", async t => {
  const consumer = {
    _id: "test-consumer",
    name: "Test Consumer",
    email: "consumer@test.example",
    role: "CONSUMER",
    accountStatus: "ACTIVE"
  };
  const owner = {
    _id: "test-owner",
    name: "Test Owner",
    email: "owner@test.example",
    role: "HOTEL_OWNER",
    accountStatus: "ACTIVE"
  };
  const admin = {
    _id: "test-admin",
    name: "Test Admin",
    email: "admin@test.example",
    role: "SUPER_ADMIN",
    accountStatus: "ACTIVE"
  };
  const hotel = {
    _id: "test-hotel",
    ownerId: owner._id,
    hotelName: "Test Hotel",
    approvalStatus: "APPROVED",
    isActive: true
  };
  demoStore.users = [consumer, owner, admin];
  demoStore.hotels = [hotel];
  demoStore.menuItems = [{
    _id: "test-menu-item",
    hotelId: hotel._id,
    foodName: "Test dish",
    price: 100,
    preparationTime: 5,
    isAvailable: true,
    stockQuantity: 5
  }];
  demoStore.tables = [{
    _id: "test-table",
    hotelId: hotel._id,
    tableNumber: "T1",
    capacity: 4,
    status: "AVAILABLE"
  }];
  demoStore.orders = [];
  demoStore.reservations = [];
  demoStore.payments = [];
  demoStore.supportTickets = [];

  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const consumerToken = jwt.sign({ sub: consumer._id, role: consumer.role }, process.env.JWT_SECRET);
  const ownerToken = jwt.sign({ sub: owner._id, role: owner.role }, process.env.JWT_SECRET);
  const adminToken = jwt.sign({ sub: admin._id, role: admin.role }, process.env.JWT_SECRET);

  async function request(route, token, body, method = "POST") {
    const response = await fetch(`${origin}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { response, result: await response.json() };
  }

  const created = await request("/api/orders", consumerToken, {
    hotelId: hotel._id,
    items: [{ menuItemId: "test-menu-item", quantity: 2 }],
    orderType: "DELIVERY",
    deliveryAddress: "1 Test Street"
  });
  assert.equal(created.response.status, 201);
  assert.equal(demoStore.menuItems[0].stockQuantity, 3);
  const orderId = created.result.data._id;

  const oversell = await request("/api/orders", consumerToken, {
    hotelId: hotel._id,
    items: [{ menuItemId: "test-menu-item", quantity: 4 }],
    orderType: "TAKEAWAY"
  });
  assert.equal(oversell.response.status, 409);

  const payment = await request("/api/payments/initialize", consumerToken, { orderId });
  assert.equal(payment.response.status, 201);
  const verified = await request("/api/payments/sandbox/verify", consumerToken, {
    transactionReference: payment.result.data.payment.transactionReference
  });
  assert.equal(verified.response.status, 200);

  for (const status of ["ACCEPTED", "PREPARING", "READY"]) {
    const update = await request(`/api/owner/orders/${orderId}/status`, ownerToken, { status }, "PATCH");
    assert.equal(update.response.status, 200);
  }
  const assigned = await request(`/api/owner/orders/${orderId}/delivery`, ownerToken, {
    name: "Test Rider",
    phone: "+92 300 0000000"
  });
  assert.equal(assigned.response.status, 200);
  const riderUrl = new URL(assigned.result.data.trackingPath, origin);
  const riderToken = riderUrl.searchParams.get("token");
  const tokenHash = demoStore.orders[0].deliveryRider.trackingTokenHash;
  assert.ok(tokenHash);
  assert.equal(JSON.stringify(created.result).includes(tokenHash), false);

  const dispatched = await request(`/api/owner/orders/${orderId}/status`, ownerToken, { status: "OUT_FOR_DELIVERY" }, "PATCH");
  assert.equal(dispatched.response.status, 200);
  const riderLocation = await request(`/api/delivery/${encodeURIComponent(riderToken)}/location`, null, {
    latitude: 31.52,
    longitude: 74.35,
    accuracy: 10
  });
  assert.equal(riderLocation.response.status, 200);
  const trackedOrder = await request(`/api/orders/${orderId}`, consumerToken, undefined, "GET");
  assert.equal(trackedOrder.result.data.deliveryRider.location.latitude, 31.52);

  const reservationAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const firstReservation = await request("/api/reservations", consumerToken, {
    hotelId: hotel._id,
    tableId: "test-table",
    reservationAt,
    partySize: 2
  });
  assert.equal(firstReservation.response.status, 201);
  const waitlisted = await request("/api/reservations", consumerToken, {
    hotelId: hotel._id,
    tableId: "test-table",
    reservationAt,
    partySize: 2,
    joinWaitlist: true
  });
  assert.equal(waitlisted.result.data.status, "WAITLISTED");
  const cancelled = await request(`/api/reservations/${firstReservation.result.data._id}/cancel`, consumerToken, {});
  assert.equal(cancelled.response.status, 200);
  const reservations = await request("/api/reservations/mine", consumerToken, undefined, "GET");
  assert.equal(reservations.result.data.find(item => item._id === waitlisted.result.data._id).status, "CONFIRMED");

  const ticket = await request("/api/tickets", consumerToken, {
    category: "ORDER_DISPUTE",
    subject: "Delivery update",
    message: "Please help me understand the delivery status for my order.",
    orderId
  });
  assert.equal(ticket.response.status, 201);
  const ownerTickets = await request("/api/owner/tickets", ownerToken, undefined, "GET");
  assert.equal(ownerTickets.result.data[0]._id, ticket.result.data._id);
  const reply = await request(`/api/tickets/${ticket.result.data._id}/replies`, ownerToken, { message: "We are checking this order." });
  assert.equal(reply.response.status, 200);

  const localizedPage = await fetch(`${origin}/pages/reservations.html`);
  assert.equal(localizedPage.status, 200);
  assert.match(await localizedPage.text(), /id="root"/);

  const profile = await request("/api/auth/profile", consumerToken, undefined, "GET");
  assert.equal(profile.result.data.user.deliveryAddress, "");
  const savedAddress = await request("/api/auth/profile", consumerToken, {
    name: consumer.name,
    phone: "+92 300 0000000",
    deliveryAddress: "F-7 Markaz, Islamabad",
    deliveryLocation: { latitude: 33.7232, longitude: 73.0612, city: "Islamabad" }
  }, "PUT");
  assert.equal(savedAddress.response.status, 200);
  assert.equal(savedAddress.result.data.user.deliveryLocation.city, "Islamabad");
  const invalidAddress = await request("/api/auth/profile", consumerToken, {
    name: consumer.name,
    phone: "+92 300 0000000",
    deliveryAddress: "Invalid coordinates",
    deliveryLocation: { latitude: 100, longitude: 73.0612, city: "Islamabad" }
  }, "PUT");
  assert.equal(invalidAddress.response.status, 400);

  const deniedDelete = await request(`/api/admin/hotels/${hotel._id}`, ownerToken, undefined, "DELETE");
  assert.equal(deniedDelete.response.status, 403);
  const deletedHotel = await request(`/api/admin/hotels/${hotel._id}`, adminToken, undefined, "DELETE");
  assert.equal(deletedHotel.response.status, 200);
  assert.equal(demoStore.hotels.some(item => item._id === hotel._id), false);
  assert.equal(demoStore.menuItems.some(item => item.hotelId === hotel._id), false);
  assert.equal(demoStore.tables.some(item => item.hotelId === hotel._id), false);
  assert.equal(demoStore.orders.some(item => item._id === orderId), true);
  assert.equal(demoStore.payments.length, 1);
  assert.equal(demoStore.reservations.length, 2);
  assert.equal(demoStore.supportTickets.length, 1);
  const missingHotel = await request(`/api/admin/hotels/${hotel._id}`, adminToken, undefined, "DELETE");
  assert.equal(missingHotel.response.status, 404);

  const homePage = await fetch(`${origin}/`);
  assert.equal(homePage.status, 200);
  assert.match(await homePage.text(), /id="root"/);
});
