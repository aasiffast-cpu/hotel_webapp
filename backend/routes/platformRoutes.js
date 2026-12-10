const express = require("express");
const crypto = require("crypto");
const demoStore = require("../services/demoStore");
const estimateWaitMinutes = require("../services/waitEstimate");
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

function publicOrder(order, viewerId = null) {
  const { consumerId, groupOrder: privateGroupOrder, ...safeOrder } = order;
  const table = demoStore.tables.find(item => item._id === order.tableId);
  const participant = privateGroupOrder?.participants.find(item => item.consumerId === viewerId);
  return {
    ...safeOrder,
    tableNumber: table?.tableNumber || null,
    consumer: demoStore.users.find(user => user._id === consumerId)?.name || "Customer",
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

function stopOrderLocation(req, order) {
  req.app.get("activeOrderLocations")?.delete(order._id);
  req.app.get("io")?.to(`hotel:${order.hotelId}`).emit("location:ended", { orderId: order._id });
}

router.get("/hotels/:hotelId", (req, res) => {
  const hotel = demoStore.hotels.find(item => item._id === req.params.hotelId && item.approvalStatus === "APPROVED" && item.isActive);
  if (!hotel) return res.status(404).json({ success: false, message: "Restaurant not found." });
  res.json({ success: true, data: { ...hotel, estimatedWait: estimateWaitMinutes(hotel._id), menu: demoStore.menuItems.filter(item => item.hotelId === hotel._id && item.isAvailable) } });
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
  if (!foodName?.trim() || !category?.trim() || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(minutes) || minutes < 1) {
    return res.status(400).json({ success: false, message: "Food name, category, valid price, and preparation time are required." });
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
    isAvailable: req.body.isAvailable !== false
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
  Object.assign(item, {
    ...(foodName !== undefined && { foodName: String(foodName).trim() }),
    ...(description !== undefined && { description: String(description).trim() }),
    ...(category !== undefined && { category: String(category).trim() }),
    ...(price !== undefined && { price: Number(price) }),
    ...(discountPrice !== undefined && { discountPrice: discountPrice === "" ? null : Number(discountPrice) }),
    ...(preparationTime !== undefined && { preparationTime: Number(preparationTime) }),
    ...(image !== undefined && { image: String(image).trim() }),
    ...(isAvailable !== undefined && { isAvailable: Boolean(isAvailable) })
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
  if (!["CONFIRMED", "CANCELLED", "COMPLETED"].includes(req.body.status)) {
    return res.status(400).json({ success: false, message: "Choose a valid reservation status." });
  }
  reservation.status = req.body.status;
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

router.get("/owner/orders", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = ownerHotel(req);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  res.json({ success: true, data: demoStore.orders.filter(order => order.hotelId === hotel._id).map(publicOrder) });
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
    READY: ["SERVED", "COMPLETED"],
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
    stopOrderLocation(req, order);
    const table = demoStore.tables.find(item => item._id === order.tableId);
    if (table && table.currentOrderId === order._id) {
      table.status = "CLEANING";
      table.currentOrderId = null;
      table.occupiedAt = null;
      table.expectedReleaseAt = null;
    }
  }
  await demoStore.saveDemoStore();
  req.app.get("io")?.to(`consumer:${order.consumerId}`).emit("order:update", publicOrder(order));
  res.json({ success: true, message: "Order status updated.", data: publicOrder(order) });
});

router.post("/orders", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const { hotelId, items, orderType, tableId } = req.body;
  const groupSize = Number(req.body.groupSize || 1);
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 8) {
    return res.status(400).json({ success: false, message: "Group size must be between 1 and 8 people." });
  }
  const hotel = demoStore.hotels.find(item => item._id === hotelId && item.approvalStatus === "APPROVED" && item.isActive);
  if (!hotel) return res.status(400).json({ success: false, message: "This restaurant is not available for orders." });
  if (!Array.isArray(items) || items.length === 0 || !["DINE_IN", "TAKEAWAY"].includes(orderType)) {
    return res.status(400).json({ success: false, message: "Choose an order type and add at least one menu item." });
  }
  const orderItems = [];
  for (const requested of items) {
    const menuItem = demoStore.menuItems.find(item => item._id === requested.menuItemId && item.hotelId === hotel._id && item.isAvailable);
    const quantity = Number(requested.quantity);
    if (!menuItem || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      return res.status(400).json({ success: false, message: "A menu item is unavailable or has an invalid quantity." });
    }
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
    table.status = "RESERVED";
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
  if (table) table.currentOrderId = order._id;
  demoStore.orders.push(order);
  await demoStore.saveDemoStore();
  req.app.get("io")?.to(`hotel:${hotel._id}`).emit("order:new", publicOrder(order));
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
    const table = demoStore.tables.find(item => item._id === tableId && item.hotelId === hotelId && item.status === "AVAILABLE");
    const start = new Date(reservationAt);
    const seats = Number(partySize);
    if (!hotel || !table) return res.status(400).json({ success: false, message: "Select an approved restaurant and available table." });
    if (!Number.isInteger(seats) || seats < 1 || seats > table.capacity) return res.status(400).json({ success: false, message: "Party size must fit the selected table." });
    if (experienceKey !== "none" && !EXPERIENCE_PACKAGES[experienceKey]) {
      return res.status(400).json({ success: false, message: "Choose a valid Royal Moments package." });
    }
    if (experienceNote.length > 240) return res.status(400).json({ success: false, message: "Special note must be 240 characters or fewer." });
    if (Number.isNaN(start.getTime()) || start.getTime() < Date.now() + 15 * 60000 || start.getTime() > Date.now() + 30 * 24 * 60 * 60000) {
      return res.status(400).json({ success: false, message: "Choose a reservation time between 15 minutes and 30 days from now." });
    }
    const end = new Date(start.getTime() + 60 * 60000);
    const conflicts = demoStore.reservations.some(reservation =>
      reservation.tableId === table._id &&
      reservation.status === "CONFIRMED" &&
      new Date(reservation.reservationAt) < end &&
      new Date(reservation.expectedReleaseAt) > start
    );
    if (conflicts) return res.status(409).json({ success: false, message: "This table is already reserved for that time." });
    const reservation = {
      _id: `reservation-${crypto.randomUUID()}`,
      consumerId: String(req.user._id),
      hotelId,
      tableId,
      partySize: seats,
      reservationAt: start.toISOString(),
      expectedReleaseAt: end.toISOString(),
      experiencePackage: EXPERIENCE_PACKAGES[experienceKey] ? {
        id: experienceKey,
        ...EXPERIENCE_PACKAGES[experienceKey],
        status: "REQUESTED"
      } : null,
      experienceNote,
      status: "CONFIRMED",
      createdAt: new Date().toISOString()
    };
    demoStore.reservations.push(reservation);
    await demoStore.saveDemoStore();
    res.status(201).json({ success: true, message: "Table reservation confirmed.", data: reservation });
  });

  router.get("/reservations/mine", requireAuth, requireRole("CONSUMER"), (req, res) => {
    const reservations = demoStore.reservations.filter(item => item.consumerId === String(req.user._id)).map(item => ({
      ...item,
      hotel: demoStore.hotels.find(hotel => hotel._id === item.hotelId)?.hotelName || "Restaurant",
      tableNumber: demoStore.tables.find(table => table._id === item.tableId)?.tableNumber || "—"
    }));
    res.json({ success: true, data: reservations });
  });

router.post("/payments/initialize", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const consumerId = String(req.user._id);
  const order = demoStore.orders.find(item => item._id === req.body.orderId);
  if (!order) return res.status(404).json({ success: false, message: "Order not found." });
  const participant = order.groupOrder?.participants.find(item => item.consumerId === consumerId);
  if (order.groupOrder ? !participant : order.consumerId !== consumerId) {
    return res.status(403).json({ success: false, message: "You are not allowed to pay for this order." });
  }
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
  if (!order || order.paymentStatus !== "PENDING") return res.status(409).json({ success: false, message: "Order cannot be confirmed." });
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
  req.app.get("io")?.to(`hotel:${order.hotelId}`).emit("order:new", publicOrder(order));
  req.app.get("io")?.to(`consumer:${order.consumerId}`).emit("order:update", publicOrder(order));
  res.json({ success: true, message, data: { payment, order: publicOrder(order, String(req.user._id)), realPayment: false } });
});

module.exports = router;
