const express = require("express");
const crypto = require("crypto");
const demoStore = require("../services/demoStore");
const estimateWaitMinutes = require("../services/waitEstimate");
const { getHotelLocations, saveOrderLocation, clearOrderLocation } = require("../services/locationStore");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();
const EXPERIENCE_PACKAGES = {
  birthday: { name: "Royal Birthday", price: 2500 },
  anniversary: { name: "Anniversary Royale", price: 3500 },
  proposal: { name: "Royal Proposal", price: 5000 }
};

function ownerHotel(req) {
  return demoStore.hotels.find(hotel => hotel.ownerId === String(req.user._id));
}

function menuItemAvailable(item) {
  return item.isAvailable && (item.stockQuantity == null || Number(item.stockQuantity) > 0);
}

function releaseOrderStock(order) {
  if (!order.stockDeducted) return;
  for (const orderedItem of order.items || []) {
    const item = demoStore.menuItems.find(menuItem => menuItem._id === orderedItem.menuItemId);
    if (item && item.stockQuantity != null) {
      item.stockQuantity = Number(item.stockQuantity) + Number(orderedItem.quantity);
      if (item.stockDisabledByInventory) {
        item.isAvailable = true;
        delete item.stockDisabledByInventory;
      }
    }
  }
  order.stockDeducted = false;
}

async function expireUnpaidOrders() {
  const cutoff = Date.now() - 15 * 60 * 1000;
  let changed = false;
  for (const order of demoStore.orders) {
    if (order.status !== "PAYMENT_PENDING" || new Date(order.createdAt).getTime() > cutoff) continue;
    order.status = "CANCELLED";
    releaseOrderStock(order);
    const table = demoStore.tables.find(item => item._id === order.tableId && item.currentOrderId === order._id);
    if (table) {
      table.status = "AVAILABLE";
      table.currentOrderId = null;
    }
    changed = true;
  }
  if (changed) await demoStore.saveDemoStore();
}

function promoteWaitlistedReservations(hotelId) {
  const now = Date.now();
  const waitlisted = demoStore.reservations
    .filter(item => item.hotelId === hotelId && item.status === "WAITLISTED")
    .sort((left, right) => new Date(left.reservationAt) - new Date(right.reservationAt));

  for (const reservation of waitlisted) {
    const start = new Date(reservation.reservationAt);
    const end = new Date(reservation.expectedReleaseAt);
    if (Number.isNaN(start.getTime()) || start.getTime() <= now) {
      reservation.status = "EXPIRED";
      continue;
    }
    const table = demoStore.tables.find(item =>
      item.hotelId === hotelId &&
      item.status === "AVAILABLE" &&
      item.capacity >= reservation.partySize &&
      !demoStore.reservations.some(other =>
        other._id !== reservation._id &&
        other.tableId === item._id &&
        other.status === "CONFIRMED" &&
        new Date(other.reservationAt) < end &&
        new Date(other.expectedReleaseAt) > start
      )
    );
    if (!table) continue;
    reservation.tableId = table._id;
    reservation.status = "CONFIRMED";
    reservation.promotedAt = new Date().toISOString();
  }
}

function publicOrder(order, viewerId = null) {
  const { consumerId, groupOrder: privateGroupOrder, deliveryRider, ...safeOrder } = order;
  const table = demoStore.tables.find(item => item._id === order.tableId);
  const participant = privateGroupOrder?.participants.find(item => item.consumerId === viewerId);
  const locationIsCurrent = deliveryRider?.location &&
    Date.now() - new Date(deliveryRider.location.updatedAt).getTime() <= 30_000;
  return {
    ...safeOrder,
    tableNumber: table?.tableNumber || null,
    consumer: demoStore.users.find(user => user._id === consumerId)?.name || "Customer",
    deliveryRider: deliveryRider ? {
      name: deliveryRider.name,
      phone: deliveryRider.phone,
      assignedAt: deliveryRider.assignedAt,
      location: locationIsCurrent ? deliveryRider.location : null
    } : null,
    groupOrder: privateGroupOrder ? {
      requiredMembers: privateGroupOrder.requiredMembers,
      membersJoined: privateGroupOrder.participants.length,
      membersPaid: privateGroupOrder.participants.filter(item => item.paid).length,
      shareAmount: participant?.shareAmount,
      mySharePaid: participant?.paid,
      inviteCode: participant ? privateGroupOrder.inviteCode : undefined
    } : null
  };
}

async function stopOrderLocation(order) {
  await clearOrderLocation(order._id);
}

router.get("/hotels/:hotelId", (req, res) => {
  const hotel = demoStore.hotels.find(item => item._id === req.params.hotelId && item.approvalStatus === "APPROVED" && item.isActive);
  if (!hotel) return res.status(404).json({ success: false, message: "Restaurant not found." });
  res.json({ success: true, data: { ...hotel, estimatedWait: estimateWaitMinutes(hotel._id), menu: demoStore.menuItems.filter(item => item.hotelId === hotel._id && menuItemAvailable(item)) } });
});

router.get("/owner/status", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "No hotel application is linked to this account." });
  res.json({
    success: true,
    data: {
      hotel: {
        id: hotel._id,
        hotelName: hotel.hotelName,
        address: hotel.address,
        city: hotel.city,
        contactNumber: hotel.contactNumber,
        description: hotel.description,
        approvalStatus: hotel.approvalStatus,
        rejectionReason: hotel.rejectionReason || null
      }
    }
  });
});

router.get("/owner/menu", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  res.json({ success: true, data: demoStore.menuItems.filter(item => item.hotelId === hotel._id) });
});

router.post("/owner/menu", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  if (hotel.approvalStatus !== "APPROVED") return res.status(403).json({ success: false, message: "Menu management is available after hotel approval." });
  const { foodName, description = "", category, price, discountPrice, preparationTime, image = "" } = req.body;
  const amount = Number(price);
  const minutes = Number(preparationTime);
  const stockQuantity = req.body.stockQuantity === "" || req.body.stockQuantity == null ? null : Number(req.body.stockQuantity);
  if (!foodName?.trim() || !category?.trim() || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(minutes) || minutes < 1) {
    return res.status(400).json({ success: false, message: "Food name, category, valid price, and preparation time are required." });
  }
  if (stockQuantity !== null && (!Number.isInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 100000)) {
    return res.status(400).json({ success: false, message: "Stock must be a whole number between 0 and 100000, or left blank for unlimited." });
  }
  const item = {
    _id: `menu-${crypto.randomUUID()}`,
    hotelId: hotel._id,
    foodName: foodName.trim(),
    description: String(description).trim(),
    category: category.trim(),
    price: amount,
    discountPrice: discountPrice === "" || discountPrice == null ? null : Number(discountPrice),
    preparationTime: minutes,
    image: String(image).trim(),
    isAvailable: req.body.isAvailable !== false && (stockQuantity === null || stockQuantity > 0),
    stockQuantity
  };
  if (item.discountPrice != null && (!Number.isFinite(item.discountPrice) || item.discountPrice < 0 || item.discountPrice >= amount)) {
    return res.status(400).json({ success: false, message: "Discount price must be less than the regular price." });
  }
  demoStore.menuItems.push(item);
  await demoStore.saveDemoStore();
  res.status(201).json({ success: true, message: "Menu item added.", data: item });
});

router.put("/owner/menu/:itemId", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const item = demoStore.menuItems.find(menuItem => menuItem._id === req.params.itemId && menuItem.hotelId === hotel?._id);
  if (!hotel || !item) return res.status(404).json({ success: false, message: "Menu item not found for your hotel." });
  const { foodName, description, category, price, discountPrice, preparationTime, image, isAvailable } = req.body;
  if (foodName !== undefined && !String(foodName).trim()) return res.status(400).json({ success: false, message: "Food name cannot be empty." });
  if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) <= 0)) return res.status(400).json({ success: false, message: "Enter a valid price." });
  if (preparationTime !== undefined && (!Number.isInteger(Number(preparationTime)) || Number(preparationTime) < 1)) return res.status(400).json({ success: false, message: "Preparation time must be at least one minute." });
  const stockQuantity = req.body.stockQuantity === undefined
    ? undefined
    : req.body.stockQuantity === "" || req.body.stockQuantity == null
      ? null
      : Number(req.body.stockQuantity);
  if (stockQuantity !== undefined && stockQuantity !== null && (!Number.isInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 100000)) {
    return res.status(400).json({ success: false, message: "Stock must be a whole number between 0 and 100000, or left blank for unlimited." });
  }
  const effectiveStock = stockQuantity === undefined ? item.stockQuantity : stockQuantity;
  if (isAvailable === true && effectiveStock === 0) {
    return res.status(409).json({ success: false, message: "Restock this item before making it available." });
  }
  Object.assign(item, {
    ...(foodName !== undefined && { foodName: String(foodName).trim() }),
    ...(description !== undefined && { description: String(description).trim() }),
    ...(category !== undefined && { category: String(category).trim() }),
    ...(price !== undefined && { price: Number(price) }),
    ...(discountPrice !== undefined && { discountPrice: discountPrice === "" ? null : Number(discountPrice) }),
    ...(preparationTime !== undefined && { preparationTime: Number(preparationTime) }),
    ...(image !== undefined && { image: String(image).trim() }),
    ...(isAvailable !== undefined && {
      isAvailable: Boolean(isAvailable),
      ...(isAvailable === false && { stockDisabledByInventory: false })
    }),
    ...(stockQuantity !== undefined && { stockQuantity }),
    ...(stockQuantity === 0 && { isAvailable: false })
  });
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Menu item updated.", data: item });
});

router.delete("/owner/menu/:itemId", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const index = demoStore.menuItems.findIndex(item => item._id === req.params.itemId && item.hotelId === hotel?._id);
  if (!hotel || index < 0) return res.status(404).json({ success: false, message: "Menu item not found for your hotel." });
  demoStore.menuItems.splice(index, 1);
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Menu item deleted." });
});

router.get("/owner/tables", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  res.json({ success: true, data: demoStore.tables.filter(table => table.hotelId === hotel._id) });
});

router.post("/owner/tables", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  const { tableNumber, capacity, tableType } = req.body;
  const seats = Number(capacity);
  if (!tableNumber?.trim() || !Number.isInteger(seats) || seats < 1 || seats > 30 || !tableType?.trim()) {
    return res.status(400).json({ success: false, message: "Table number, capacity (1-30), and table type are required." });
  }
  if (demoStore.tables.some(table => table.hotelId === hotel._id && table.tableNumber.toLowerCase() === tableNumber.trim().toLowerCase())) {
    return res.status(409).json({ success: false, message: "That table number already exists in your hotel." });
  }
  const table = { _id: `table-${crypto.randomUUID()}`, hotelId: hotel._id, tableNumber: tableNumber.trim(), capacity: seats, tableType: tableType.trim(), status: "AVAILABLE", currentOrderId: null, occupiedAt: null, expectedReleaseAt: null };
  demoStore.tables.push(table);
  await demoStore.saveDemoStore();
  res.status(201).json({ success: true, message: "Table added.", data: table });
});

router.patch("/owner/tables/:tableId", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const table = demoStore.tables.find(item => item._id === req.params.tableId && item.hotelId === hotel?._id);
  if (!hotel || !table) return res.status(404).json({ success: false, message: "Table not found for your hotel." });
  if (req.body.status && !["AVAILABLE", "RESERVED", "OCCUPIED", "CLEANING", "MAINTENANCE"].includes(req.body.status)) {
    return res.status(400).json({ success: false, message: "Invalid table status." });
  }
  if (req.body.status && table.currentOrderId && req.body.status === "AVAILABLE") {
    return res.status(409).json({ success: false, message: "A table assigned to an active order cannot be released manually." });
  }
  if (req.body.tableNumber) {
    const tableNumber = String(req.body.tableNumber).trim();
    if (demoStore.tables.some(item => item.hotelId === hotel._id && item._id !== table._id && item.tableNumber.toLowerCase() === tableNumber.toLowerCase())) {
      return res.status(409).json({ success: false, message: "That table number already exists in your hotel." });
    }
    table.tableNumber = tableNumber;
  }
  if (req.body.capacity !== undefined) {
    const capacity = Number(req.body.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 30) return res.status(400).json({ success: false, message: "Capacity must be between 1 and 30." });
    table.capacity = capacity;
  }
  if (req.body.tableType) table.tableType = String(req.body.tableType).trim();
  if (req.body.status) table.status = req.body.status;
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Table updated.", data: table });
});

router.get("/owner/reservations", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  const reservations = demoStore.reservations.filter(item => item.hotelId === hotel._id).map(item => ({
    ...item,
    tableNumber: demoStore.tables.find(table => table._id === item.tableId)?.tableNumber || "—",
    consumer: demoStore.users.find(user => user._id === item.consumerId)?.name || "Customer"
  }));
  res.json({ success: true, data: reservations });
});

router.patch("/owner/reservations/:reservationId", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const reservation = demoStore.reservations.find(item => item._id === req.params.reservationId && item.hotelId === hotel?._id);
  if (!hotel || !reservation) return res.status(404).json({ success: false, message: "Reservation not found for your hotel." });
  if (!["CONFIRMED", "CANCELLED", "COMPLETED"].includes(req.body.status) ||
      reservation.status === "WAITLISTED" && req.body.status === "CONFIRMED") {
    return res.status(400).json({ success: false, message: "Choose a valid reservation status." });
  }
  reservation.status = req.body.status;
  if (req.body.status === "CANCELLED") promoteWaitlistedReservations(hotel._id);
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Reservation updated.", data: reservation });
});

router.patch("/owner/reservations/:reservationId/experience", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const reservation = demoStore.reservations.find(item => item._id === req.params.reservationId && item.hotelId === hotel?._id);
  if (!hotel || !reservation?.experiencePackage) {
    return res.status(404).json({ success: false, message: "Experience request not found for your hotel." });
  }
  if (!["CONFIRMED", "DECLINED"].includes(req.body.status)) {
    return res.status(400).json({ success: false, message: "Choose confirm or decline for this experience request." });
  }
  reservation.experiencePackage.status = req.body.status;
  await demoStore.saveDemoStore();
  res.json({ success: true, message: `Experience request ${req.body.status.toLowerCase()}.`, data: reservation });
});

router.get("/owner/orders", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  const orders = demoStore.orders.filter(order => order.hotelId === hotel._id);
  const activeLocations = new Map((await getHotelLocations(hotel._id)).map(location => [location.orderId, location]));
  res.json({
    success: true,
    data: orders.map(order => ({
      ...publicOrder(order),
      liveLocation: order.locationSharingEnabled && !["COMPLETED", "CANCELLED"].includes(order.status)
        ? activeLocations.get(order._id) || null
        : null
    }))
  });
});

router.post("/owner/orders/:orderId/delivery", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const order = demoStore.orders.find(item =>
    item._id === req.params.orderId &&
    item.hotelId === hotel?._id &&
    item.orderType === "DELIVERY"
  );
  if (!hotel || !order) return res.status(404).json({ success: false, message: "Delivery order not found for your hotel." });
  if (["COMPLETED", "CANCELLED"].includes(order.status)) {
    return res.status(409).json({ success: false, message: "A rider cannot be assigned to a closed order." });
  }
  const name = String(req.body.name || "").trim();
  const phone = String(req.body.phone || "").trim();
  if (!name || name.length > 100 || !phone || phone.length > 30) {
    return res.status(400).json({ success: false, message: "Enter the rider name and a valid phone number." });
  }
  const token = crypto.randomBytes(32).toString("base64url");
  order.deliveryRider = {
    name,
    phone,
    trackingTokenHash: crypto.createHash("sha256").update(token).digest("hex"),
    assignedAt: new Date().toISOString(),
    location: null
  };
  await demoStore.saveDemoStore();
  res.json({
    success: true,
    message: "Delivery rider assigned. Share the private tracking link with the rider.",
    data: {
      rider: { name, phone },
      trackingPath: `/pages/rider-tracking.html?token=${encodeURIComponent(token)}`
    }
  });
});

function findRiderOrder(token) {
  const tokenHash = crypto.createHash("sha256").update(String(token || "")).digest();
  return demoStore.orders.find(order => {
    const storedHash = order.deliveryRider?.trackingTokenHash;
    if (typeof storedHash !== "string" || !/^[a-f0-9]{64}$/.test(storedHash)) return false;
    return crypto.timingSafeEqual(tokenHash, Buffer.from(storedHash, "hex"));
  });
}

router.get("/delivery/:token", (req, res) => {
  const order = findRiderOrder(req.params.token);
  if (!order) return res.status(404).json({ success: false, message: "This private rider link is invalid or has expired." });
  if (["COMPLETED", "CANCELLED"].includes(order.status)) {
    return res.status(410).json({ success: false, message: "This delivery is already closed." });
  }
  res.json({
    success: true,
    data: {
      orderId: order._id,
      orderStatus: order.status,
      riderName: order.deliveryRider.name,
      deliveryAddress: order.deliveryAddress,
      canShareLocation: order.status === "OUT_FOR_DELIVERY"
    }
  });
});

router.post("/delivery/:token/location", async (req, res) => {
  const order = findRiderOrder(req.params.token);
  if (!order) return res.status(404).json({ success: false, message: "This private rider link is invalid or has expired." });
  if (order.status !== "OUT_FOR_DELIVERY") {
    return res.status(409).json({ success: false, message: "Location sharing is available after the order is marked out for delivery." });
  }
  const { latitude, longitude, accuracy } = req.body;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000) {
    return res.status(400).json({ success: false, message: "Enter valid location coordinates and accuracy." });
  }
  const now = Date.now();
  if (order.deliveryRider.location && now - new Date(order.deliveryRider.location.updatedAt).getTime() < 5000) {
    return res.json({ success: true, data: { throttled: true } });
  }
  order.deliveryRider.location = { latitude, longitude, accuracy, updatedAt: new Date(now).toISOString() };
  await demoStore.saveDemoStore();
  res.json({ success: true, data: { updatedAt: order.deliveryRider.location.updatedAt } });
});

router.get("/owner/payments", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  res.json({ success: true, data: demoStore.payments.filter(payment => payment.hotelId === hotel._id) });
});

router.patch("/owner/orders/:orderId/status", requireAuth, requireRole("HOTEL_OWNER"), async (req, res) => {
  const hotel = ownerHotel(req);
  const order = demoStore.orders.find(item => item._id === req.params.orderId && item.hotelId === hotel?._id);
  if (!hotel || !order) return res.status(404).json({ success: false, message: "Order not found for your hotel." });
  const transitions = {
    CONFIRMED: ["ACCEPTED", "CANCELLED"],
    ACCEPTED: ["PREPARING", "CANCELLED"],
    PREPARING: ["READY"],
    READY: order.orderType === "DELIVERY" ? ["OUT_FOR_DELIVERY", "COMPLETED"] : ["SERVED", "COMPLETED"],
    OUT_FOR_DELIVERY: ["DELIVERED", "COMPLETED"],
    DELIVERED: ["COMPLETED"],
    SERVED: ["COMPLETED"]
  };
  const nextStatus = req.body.status;
  if (!transitions[order.status]?.includes(nextStatus)) return res.status(409).json({ success: false, message: `Cannot move order from ${order.status} to ${nextStatus}.` });
  order.status = nextStatus;
  const now = new Date();
  if (nextStatus === "PREPARING") {
    order.preparationStartedAt = now;
    order.estimatedReadyAt = new Date(now.getTime() + Math.max(...order.items.map(item => item.preparationTime)) * 60000);
  }
  if (nextStatus === "SERVED" && order.orderType === "DINE_IN") {
    const table = demoStore.tables.find(item => item._id === order.tableId && item.hotelId === hotel._id);
    if (table) {
      order.seatingStartedAt = now;
      order.expectedReleaseAt = new Date(now.getTime() + (order.totalAmount >= 4500 ? 45 : 30) * 60000);
      table.status = "OCCUPIED";
      table.occupiedAt = now;
      table.expectedReleaseAt = order.expectedReleaseAt;
    }
  }
  if (nextStatus === "COMPLETED" || nextStatus === "CANCELLED") {
    if (nextStatus === "CANCELLED") releaseOrderStock(order);
    if (order.deliveryRider) order.deliveryRider.location = null;
    await stopOrderLocation(order);
    const table = demoStore.tables.find(item => item._id === order.tableId);
    if (table && table.currentOrderId === order._id) {
      table.status = "CLEANING";
      table.currentOrderId = null;
      table.occupiedAt = null;
      table.expectedReleaseAt = null;
    }
  }
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Order status updated.", data: publicOrder(order) });
});

router.post("/orders", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  await expireUnpaidOrders();
  const { hotelId, items, orderType, tableId } = req.body;
  const groupSize = Number(req.body.groupSize || 1);
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 8) {
    return res.status(400).json({ success: false, message: "Group size must be between 1 and 8 people." });
  }
  const hotel = demoStore.hotels.find(item => item._id === hotelId && item.approvalStatus === "APPROVED" && item.isActive);
  if (!hotel) return res.status(400).json({ success: false, message: "This restaurant is not available for orders." });
  const deliveryAddress = String(req.body.deliveryAddress || "").trim();
  if (!Array.isArray(items) || items.length === 0 || !["DINE_IN", "TAKEAWAY", "DELIVERY"].includes(orderType)) {
    return res.status(400).json({ success: false, message: "Choose an order type and add at least one menu item." });
  }
  if (orderType === "DELIVERY" && (!deliveryAddress || deliveryAddress.length > 500)) {
    return res.status(400).json({ success: false, message: "Enter a delivery address of up to 500 characters." });
  }
  const orderItems = [];
  const requestedQuantities = new Map();
  for (const requested of items) {
    const menuItem = demoStore.menuItems.find(item => item._id === requested.menuItemId && item.hotelId === hotel._id && menuItemAvailable(item));
    const quantity = Number(requested.quantity);
    if (!menuItem || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      return res.status(400).json({ success: false, message: "A menu item is unavailable or has an invalid quantity." });
    }
    const requestedTotal = (requestedQuantities.get(menuItem._id) || 0) + quantity;
    if (menuItem.stockQuantity != null && requestedTotal > Number(menuItem.stockQuantity)) {
      return res.status(409).json({ success: false, message: `Only ${menuItem.stockQuantity} ${menuItem.foodName} item(s) are currently in stock.` });
    }
    requestedQuantities.set(menuItem._id, requestedTotal);
    const price = menuItem.discountPrice || menuItem.price;
    orderItems.push({ menuItemId: menuItem._id, name: menuItem.foodName, quantity, unitPrice: price, lineTotal: price * quantity, preparationTime: menuItem.preparationTime });
  }
  let table = null;
  if (orderType === "DINE_IN") {
    if (!tableId) return res.status(400).json({ success: false, message: "Select a table for dine-in." });
    const now = Date.now();
    const currentSeatingWindowEnd = now + 60 * 60000;
    table = demoStore.tables.find(item =>
      item._id === tableId &&
      item.hotelId === hotel._id &&
      item.status === "AVAILABLE" &&
      !demoStore.reservations.some(reservation =>
        reservation.tableId === item._id &&
        reservation.status === "CONFIRMED" &&
        new Date(reservation.reservationAt).getTime() < currentSeatingWindowEnd &&
        new Date(reservation.expectedReleaseAt).getTime() > now
      )
    );
    if (!table) return res.status(409).json({ success: false, message: "That table is no longer available. Please choose another." });
  }
  const totalAmount = Number(orderItems.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2));
  if (groupSize > 1 && Math.round(totalAmount * 100) < groupSize) {
    return res.status(400).json({ success: false, message: "The order total is too small to split equally between this group." });
  }
  const groupOrder = groupSize > 1 ? {
    inviteCode: crypto.randomBytes(6).toString("hex"),
    requiredMembers: groupSize,
    shares: (() => {
      const cents = Math.round(totalAmount * 100);
      const base = Math.floor(cents / groupSize);
      const extraCents = cents % groupSize;
      return Array.from({ length: groupSize }, (_, index) => (base + (index < extraCents ? 1 : 0)) / 100);
    })(),
    participants: [{
      consumerId: String(req.user._id),
      name: req.user.name,
      shareAmount: 0,
      paid: false
    }]
  } : null;
  if (groupOrder) groupOrder.participants[0].shareAmount = groupOrder.shares[0];
  const advanceAmount = groupOrder ? totalAmount : Number((totalAmount * 0.5).toFixed(2));
  const order = {
    _id: `order-${crypto.randomUUID()}`,
    consumerId: String(req.user._id),
    hotelId: hotel._id,
    items: orderItems,
    orderType,
    ...(orderType === "DELIVERY" && { deliveryAddress }),
    tableId: table?._id || null,
    subtotal: totalAmount,
    totalAmount,
    advanceAmount,
    remainingAmount: groupOrder ? 0 : Number((totalAmount - advanceAmount).toFixed(2)),
    groupOrder,
    locationSharingEnabled: req.body.shareLiveLocation === true,
    status: "PAYMENT_PENDING",
    paymentStatus: "PENDING",
    createdAt: new Date().toISOString()
  };
  for (const [menuItemId, quantity] of requestedQuantities) {
    const menuItem = demoStore.menuItems.find(item => item._id === menuItemId);
    if (menuItem.stockQuantity != null) {
      menuItem.stockQuantity = Number(menuItem.stockQuantity) - quantity;
      if (menuItem.stockQuantity === 0) {
        menuItem.isAvailable = false;
        menuItem.stockDisabledByInventory = true;
      }
    }
  }
  order.stockDeducted = [...requestedQuantities.keys()].some(menuItemId =>
    demoStore.menuItems.find(item => item._id === menuItemId)?.stockQuantity != null
  );
  if (table) table.currentOrderId = order._id;
  demoStore.orders.push(order);
  await demoStore.saveDemoStore();
  res.status(201).json({
    success: true,
    message: groupOrder ? "Group order created. Invite your group and each person pays an equal share." : "Order created. Pay the advance to confirm it.",
    data: publicOrder(order, String(req.user._id))
  });
});

router.get("/group-orders/:inviteCode", requireAuth, requireRole("CONSUMER"), (req, res) => {
  const order = demoStore.orders.find(item => item.groupOrder?.inviteCode === req.params.inviteCode);
  if (!order) return res.status(404).json({ success: false, message: "Group invitation not found." });
  const participant = order.groupOrder.participants.find(item => item.consumerId === String(req.user._id));
  const nextShare = order.groupOrder.shares[order.groupOrder.participants.length];
  res.json({
    success: true,
    data: {
      orderId: order._id,
      hotel: demoStore.hotels.find(item => item._id === order.hotelId)?.hotelName || "Restaurant",
      items: order.items.map(item => ({ name: item.name, quantity: item.quantity })),
      totalAmount: order.totalAmount,
      shareAmount: participant?.shareAmount ?? nextShare ?? null,
      requiredMembers: order.groupOrder.requiredMembers,
      membersJoined: order.groupOrder.participants.length,
      membersPaid: order.groupOrder.participants.filter(item => item.paid).length,
      isMember: Boolean(participant),
      mySharePaid: participant?.paid || false,
      canJoin: order.status === "PAYMENT_PENDING" && !participant && order.groupOrder.participants.length < order.groupOrder.requiredMembers,
      status: order.status
    }
  });
});

router.post("/group-orders/:inviteCode/join", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const order = demoStore.orders.find(item => item.groupOrder?.inviteCode === req.params.inviteCode);
  if (!order) return res.status(404).json({ success: false, message: "Group invitation not found." });
  if (order.status !== "PAYMENT_PENDING") return res.status(409).json({ success: false, message: "This group order is no longer accepting members." });
  if (order.groupOrder.participants.some(item => item.consumerId === String(req.user._id))) {
    return res.status(409).json({ success: false, message: "You have already joined this group order." });
  }
  const index = order.groupOrder.participants.length;
  if (index >= order.groupOrder.requiredMembers) return res.status(409).json({ success: false, message: "This group is full." });
  order.groupOrder.participants.push({
    consumerId: String(req.user._id),
    name: req.user.name,
    shareAmount: order.groupOrder.shares[index],
    paid: false
  });
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "You joined the group order.", data: publicOrder(order, String(req.user._id)) });
});

router.get("/orders/mine", requireAuth, requireRole("CONSUMER"), (req, res) => {
  const consumerId = String(req.user._id);
  res.json({
    success: true,
    data: demoStore.orders.filter(order =>
      order.consumerId === consumerId ||
      order.groupOrder?.participants.some(participant => participant.consumerId === consumerId)
    ).map(order => ({
      ...publicOrder(order, consumerId),
      hotel: demoStore.hotels.find(hotel => hotel._id === order.hotelId)?.hotelName
    }))
  });
});

router.post("/orders/:orderId/location", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const order = demoStore.orders.find(item =>
    item._id === req.params.orderId &&
    item.consumerId === String(req.user._id)
  );
  const { latitude, longitude, accuracy } = req.body;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000) {
    return res.status(400).json({ success: false, message: "Enter valid location coordinates and accuracy." });
  }
  if (!order || order.locationSharingEnabled !== true ||
      !["CONFIRMED", "ACCEPTED", "PREPARING", "READY", "SERVED"].includes(order.status)) {
    return res.status(409).json({ success: false, message: "This order is not eligible for location sharing." });
  }

  const result = await saveOrderLocation(order, { latitude, longitude, accuracy });
  res.json({
    success: true,
    data: result.throttled ? { throttled: true } : { updatedAt: result.location.updatedAt }
  });
});

router.delete("/orders/:orderId/location", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const order = demoStore.orders.find(item =>
    item._id === req.params.orderId &&
    item.consumerId === String(req.user._id)
  );
  if (!order) return res.status(404).json({ success: false, message: "Order not found." });
  await clearOrderLocation(order._id);
  res.json({ success: true });
});

router.post("/orders/:orderId/location/revoke", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const order = demoStore.orders.find(item =>
    item._id === req.params.orderId &&
    item.consumerId === String(req.user._id)
  );
  if (!order || !order.locationSharingEnabled) {
    return res.status(404).json({ success: false, message: "Location sharing is not active for this order." });
  }
  order.locationSharingEnabled = false;
  try {
    await demoStore.saveDemoStore();
  } catch (error) {
    order.locationSharingEnabled = true;
    throw error;
  }
  await clearOrderLocation(order._id);
  res.json({ success: true, message: "Location sharing has been turned off." });
});

  router.get("/orders/:orderId", requireAuth, (req, res) => {
    const order = demoStore.orders.find(item => item._id === req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: "Order not found." });
    const isConsumer = req.user.role === "CONSUMER" && order.consumerId === String(req.user._id);
    const isGroupParticipant = req.user.role === "CONSUMER" &&
      order.groupOrder?.participants.some(item => item.consumerId === String(req.user._id));
    const hotel = demoStore.hotels.find(item => item._id === order.hotelId);
    const isOwner = req.user.role === "HOTEL_OWNER" && hotel?.ownerId === String(req.user._id);
    if (!isConsumer && !isGroupParticipant && !isOwner && req.user.role !== "SUPER_ADMIN") {
      return res.status(403).json({ success: false, message: "You cannot access this order." });
    }
    res.json({ success: true, data: publicOrder(order, String(req.user._id)) });
  });

  router.post("/reservations", requireAuth, requireRole("CONSUMER"), async (req, res) => {
    const { hotelId, tableId, reservationAt, partySize } = req.body;
    const experienceKey = String(req.body.experiencePackage || "none");
    const experienceNote = String(req.body.experienceNote || "").trim();
    const hotel = demoStore.hotels.find(item => item._id === hotelId && item.approvalStatus === "APPROVED" && item.isActive);
    const start = new Date(reservationAt);
    const seats = Number(partySize);
    const joinWaitlist = req.body.joinWaitlist === true;
    if (!hotel) return res.status(400).json({ success: false, message: "Select an approved restaurant." });
    if (!Number.isInteger(seats) || seats < 1 || seats > 30) return res.status(400).json({ success: false, message: "Party size must be between 1 and 30 guests." });
    const table = tableId
      ? demoStore.tables.find(item => item._id === tableId && item.hotelId === hotelId && item.status === "AVAILABLE")
      : demoStore.tables.find(item => item.hotelId === hotelId && item.status === "AVAILABLE" && item.capacity >= seats);
    if (table && seats > table.capacity) return res.status(400).json({ success: false, message: "Party size must fit the selected table." });
    if (joinWaitlist && !demoStore.tables.some(item => item.hotelId === hotelId && item.capacity >= seats)) {
      return res.status(400).json({ success: false, message: "No table at this restaurant can fit your party size." });
    }
    if (experienceKey !== "none" && !EXPERIENCE_PACKAGES[experienceKey]) {
      return res.status(400).json({ success: false, message: "Choose a valid Royal Moments package." });
    }
    if (experienceNote.length > 240) return res.status(400).json({ success: false, message: "Special note must be 240 characters or fewer." });
    if (Number.isNaN(start.getTime()) || start.getTime() < Date.now() + 15 * 60000 || start.getTime() > Date.now() + 30 * 24 * 60 * 60000) {
      return res.status(400).json({ success: false, message: "Choose a reservation time between 15 minutes and 30 days from now." });
    }
    const end = new Date(start.getTime() + 60 * 60000);
    const conflicts = table && demoStore.reservations.some(reservation =>
      reservation.tableId === table._id &&
      reservation.status === "CONFIRMED" &&
      new Date(reservation.reservationAt) < end &&
      new Date(reservation.expectedReleaseAt) > start
    );
    if ((!table || conflicts) && !joinWaitlist) {
      return res.status(409).json({
        success: false,
        waitlistAvailable: true,
        message: "No suitable table is available for that time. Join the waitlist instead?"
      });
    }
    const isWaitlisted = !table || Boolean(conflicts);
    const reservation = {
      _id: `reservation-${crypto.randomUUID()}`,
      consumerId: String(req.user._id),
      hotelId,
      tableId: isWaitlisted ? null : table._id,
      partySize: seats,
      reservationAt: start.toISOString(),
      expectedReleaseAt: end.toISOString(),
      experiencePackage: EXPERIENCE_PACKAGES[experienceKey] ? {
        id: experienceKey,
        ...EXPERIENCE_PACKAGES[experienceKey],
        status: "REQUESTED"
      } : null,
      experienceNote,
      status: isWaitlisted ? "WAITLISTED" : "CONFIRMED",
      createdAt: new Date().toISOString()
    };
    demoStore.reservations.push(reservation);
    await demoStore.saveDemoStore();
    res.status(201).json({
      success: true,
      message: isWaitlisted ? "You joined the waitlist. We will confirm your table if one becomes available." : "Table reservation confirmed.",
      data: reservation
    });
  });

  router.post("/reservations/:reservationId/cancel", requireAuth, requireRole("CONSUMER"), async (req, res) => {
    const reservation = demoStore.reservations.find(item =>
      item._id === req.params.reservationId &&
      item.consumerId === String(req.user._id)
    );
    if (!reservation) return res.status(404).json({ success: false, message: "Reservation not found." });
    if (!["CONFIRMED", "WAITLISTED"].includes(reservation.status)) {
      return res.status(409).json({ success: false, message: "This reservation can no longer be cancelled." });
    }
    reservation.status = "CANCELLED";
    if (reservation.tableId) promoteWaitlistedReservations(reservation.hotelId);
    await demoStore.saveDemoStore();
    res.json({ success: true, message: "Reservation cancelled.", data: reservation });
  });

  router.get("/reservations/mine", requireAuth, requireRole("CONSUMER"), (req, res) => {
    const now = Date.now();
    const reservations = demoStore.reservations.filter(item => item.consumerId === String(req.user._id)).map(item => ({
      ...item,
      hotel: demoStore.hotels.find(hotel => hotel._id === item.hotelId)?.hotelName || "Restaurant",
      tableNumber: demoStore.tables.find(table => table._id === item.tableId)?.tableNumber || "—",
      reminderDue: item.status === "CONFIRMED" &&
        new Date(item.reservationAt).getTime() > now &&
        new Date(item.reservationAt).getTime() - now <= 24 * 60 * 60 * 1000
    }));
    res.json({ success: true, data: reservations });
  });

router.post("/payments/initialize", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  await expireUnpaidOrders();
  const consumerId = String(req.user._id);
  const order = demoStore.orders.find(item => item._id === req.body.orderId);
  if (!order) return res.status(404).json({ success: false, message: "Order not found." });
  const participant = order.groupOrder?.participants.find(item => item.consumerId === consumerId);
  if (order.groupOrder ? !participant : order.consumerId !== consumerId) {
    return res.status(403).json({ success: false, message: "You are not allowed to pay for this order." });
  }
  if (order.status !== "PAYMENT_PENDING") return res.status(409).json({ success: false, message: "This order is no longer accepting payment." });
  if (participant?.paid) return res.status(409).json({ success: false, message: "Your group share has already been paid." });
  if (order.paymentStatus === "SUCCESSFUL") return res.status(409).json({ success: false, message: "Advance payment has already been completed." });
  let payment = demoStore.payments.find(item => item.orderId === order._id && item.consumerId === consumerId && item.status === "PENDING");
  if (!payment) {
    payment = {
      _id: `payment-${crypto.randomUUID()}`,
      orderId: order._id,
      consumerId,
      hotelId: order.hotelId,
      provider: "SANDBOX",
      amount: participant ? participant.shareAmount : order.advanceAmount,
      transactionReference: `TEST-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
      status: "PENDING",
      createdAt: new Date().toISOString()
    };
    demoStore.payments.push(payment);
  }
  await demoStore.saveDemoStore();
  res.status(201).json({
    success: true,
    message: "Sandbox payment prepared. This is a test flow and does not charge real money.",
    data: { payment, mode: "SANDBOX", realPayment: false }
  });
});

router.post("/payments/sandbox/verify", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const payment = demoStore.payments.find(item => item.transactionReference === req.body.transactionReference && item.consumerId === String(req.user._id));
  if (!payment) return res.status(404).json({ success: false, message: "Sandbox transaction not found." });
  if (payment.status !== "PENDING") return res.status(409).json({ success: false, message: "Transaction has already been processed." });
  const order = demoStore.orders.find(item => item._id === payment.orderId);
  if (!order || order.paymentStatus !== "PENDING" || order.status !== "PAYMENT_PENDING") return res.status(409).json({ success: false, message: "Order cannot be confirmed." });
  let message = "Sandbox payment verified. No real money was charged.";
  let participant = null;
  if (order.groupOrder) {
    participant = order.groupOrder.participants.find(item => item.consumerId === String(req.user._id));
    if (!participant || participant.paid) return res.status(409).json({ success: false, message: "Your group share cannot be processed." });
  }
  payment.status = "SUCCESSFUL";
  payment.verifiedAt = new Date().toISOString();
  if (order.groupOrder) {
    participant.paid = true;
    const groupPaid = order.groupOrder.participants.length === order.groupOrder.requiredMembers &&
      order.groupOrder.participants.every(item => item.paid);
    if (groupPaid) {
      order.paymentStatus = "SUCCESSFUL";
      order.status = "CONFIRMED";
      message = "Your equal share is paid. Everyone has paid, so the group order is confirmed. No real money was charged.";
    } else {
      const remaining = order.groupOrder.requiredMembers - order.groupOrder.participants.length;
      const unpaid = order.groupOrder.participants.filter(item => !item.paid).length;
      message = `Your equal share is paid. Waiting for ${remaining} more member(s) to join and ${unpaid} share(s) to be paid. No real money was charged.`;
    }
  } else {
    order.paymentStatus = "SUCCESSFUL";
    order.status = "CONFIRMED";
  }
  await demoStore.saveDemoStore();
  res.json({ success: true, message, data: { payment, order: publicOrder(order, String(req.user._id)), realPayment: false } });
});

module.exports = router;
