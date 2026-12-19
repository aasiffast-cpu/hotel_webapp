const express = require("express");
const crypto = require("crypto");
const demoStore = require("../services/demoStore");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();
const ticketStatuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

function hotelForOwner(user) {
  return demoStore.hotels.find(hotel => hotel.ownerId === String(user._id));
}

function canAccessTicket(ticket, user) {
  if (user.role === "SUPER_ADMIN") return true;
  if (user.role === "CONSUMER") return ticket.consumerId === String(user._id);
  if (user.role === "HOTEL_OWNER") return hotelForOwner(user)?._id === ticket.hotelId;
  return false;
}

function presentTicket(ticket) {
  return {
    _id: ticket._id,
    category: ticket.category,
    subject: ticket.subject,
    orderId: ticket.orderId || null,
    hotelId: ticket.hotelId || null,
    consumerName: demoStore.users.find(user => user._id === ticket.consumerId)?.name || "Customer",
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    messages: ticket.messages.map(message => ({
      author: demoStore.users.find(user => user._id === message.authorId)?.name || message.authorRole,
      authorRole: message.authorRole,
      text: message.text,
      createdAt: message.createdAt
    }))
  };
}

router.post("/tickets", requireAuth, requireRole("CONSUMER"), async (req, res) => {
  const category = String(req.body.category || "GENERAL").toUpperCase();
  const subject = String(req.body.subject || "").trim();
  const message = String(req.body.message || "").trim();
  const orderId = String(req.body.orderId || "").trim();
  if (!["GENERAL", "ORDER_DISPUTE"].includes(category)) {
    return res.status(400).json({ success: false, message: "Choose a valid support category." });
  }
  if (subject.length < 4 || subject.length > 120 || message.length < 10 || message.length > 3000) {
    return res.status(400).json({ success: false, message: "Enter a subject (4–120 characters) and message (10–3000 characters)." });
  }
  let order = null;
  if (category === "ORDER_DISPUTE" || orderId) {
    order = demoStore.orders.find(item =>
      item._id === orderId &&
      (item.consumerId === String(req.user._id) ||
        item.groupOrder?.participants.some(participant => participant.consumerId === String(req.user._id)))
    );
    if (!order) return res.status(400).json({ success: false, message: "Choose one of your orders for this dispute." });
  }
  const now = new Date().toISOString();
  const ticket = {
    _id: `ticket-${crypto.randomUUID()}`,
    consumerId: String(req.user._id),
    hotelId: order?.hotelId || null,
    orderId: order?._id || null,
    category,
    subject,
    status: "OPEN",
    messages: [{ authorId: String(req.user._id), authorRole: "CONSUMER", text: message, createdAt: now }],
    createdAt: now,
    updatedAt: now
  };
  demoStore.supportTickets.push(ticket);
  await demoStore.saveDemoStore();
  res.status(201).json({ success: true, message: "Support ticket submitted.", data: presentTicket(ticket) });
});

router.get("/tickets/mine", requireAuth, requireRole("CONSUMER"), (req, res) => {
  const tickets = demoStore.supportTickets
    .filter(ticket => ticket.consumerId === String(req.user._id))
    .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))
    .map(presentTicket);
  res.json({ success: true, data: tickets });
});

router.get("/owner/tickets", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
  const hotel = hotelForOwner(req.user);
  if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
  const tickets = demoStore.supportTickets
    .filter(ticket => ticket.hotelId === hotel._id)
    .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))
    .map(presentTicket);
  res.json({ success: true, data: tickets });
});

router.get("/admin/tickets", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
  const tickets = demoStore.supportTickets
    .slice()
    .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))
    .map(presentTicket);
  res.json({ success: true, data: tickets });
});

router.post("/tickets/:ticketId/replies", requireAuth, async (req, res) => {
  const ticket = demoStore.supportTickets.find(item => item._id === req.params.ticketId);
  if (!ticket) return res.status(404).json({ success: false, message: "Support ticket not found." });
  if (!canAccessTicket(ticket, req.user)) return res.status(403).json({ success: false, message: "You cannot access this support ticket." });
  if (ticket.status === "CLOSED") return res.status(409).json({ success: false, message: "This ticket is closed." });
  const text = String(req.body.message || "").trim();
  if (text.length < 2 || text.length > 3000) {
    return res.status(400).json({ success: false, message: "Reply must be between 2 and 3000 characters." });
  }
  const now = new Date().toISOString();
  ticket.messages.push({
    authorId: String(req.user._id),
    authorRole: req.user.role,
    text,
    createdAt: now
  });
  if (req.user.role === "CONSUMER" && ticket.status === "RESOLVED") ticket.status = "OPEN";
  if (req.user.role !== "CONSUMER") ticket.status = "IN_PROGRESS";
  ticket.updatedAt = now;
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Reply sent.", data: presentTicket(ticket) });
});

router.patch("/tickets/:ticketId/status", requireAuth, requireRole("HOTEL_OWNER", "SUPER_ADMIN"), async (req, res) => {
  const ticket = demoStore.supportTickets.find(item => item._id === req.params.ticketId);
  if (!ticket) return res.status(404).json({ success: false, message: "Support ticket not found." });
  if (!canAccessTicket(ticket, req.user)) return res.status(403).json({ success: false, message: "You cannot manage this support ticket." });
  const status = String(req.body.status || "").toUpperCase();
  if (!ticketStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: "Choose OPEN, IN_PROGRESS, RESOLVED, or CLOSED." });
  }
  ticket.status = status;
  ticket.updatedAt = new Date().toISOString();
  await demoStore.saveDemoStore();
  res.json({ success: true, message: "Support ticket status updated.", data: presentTicket(ticket) });
});

module.exports = router;
