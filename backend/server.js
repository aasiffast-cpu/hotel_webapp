require("dotenv").config();
const http = require("http");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const app = require("./app");
const connectDatabase = require("./config/db");
const { isDemoMode } = require("./config/runtime");
const demoStore = require("./services/demoStore");
const { closeDatabase } = require("./config/db");

const port = process.env.PORT || 5000;
const server = http.createServer(app);
const activeOrderLocations = new Map();
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_URL || true, credentials: true }
});

app.set("io", io);
app.set("activeOrderLocations", activeOrderLocations);

io.use(async (socket, next) => {
  const cookieHeader = socket.handshake.headers.cookie || "";
  const cookieToken = cookieHeader.split(";").map(value => value.trim()).find(value => value.startsWith("token="))?.slice(6);
  const token = socket.handshake.auth?.token || cookieToken;
  if (!token) return next(new Error("Authentication required."));
  try {
    const payload = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET);
    if (!payload.sub || !payload.role) return next(new Error("Invalid session."));
    const account = demoStore.users.find(user => user._id === payload.sub && user.accountStatus === "ACTIVE");
    if (!account || account.role !== payload.role || account.accountStatus !== "ACTIVE") {
      return next(new Error("Account is inactive or no longer available."));
    }
    socket.data.user = { sub: String(payload.sub), role: payload.role };
    next();
  } catch {
    next(new Error("Invalid or expired session."));
  }
});

io.on("connection", socket => {
  socket.on("join:hotel", async hotelId => {
    const user = socket.data.user;
    if (user.role !== "HOTEL_OWNER" || typeof hotelId !== "string") return;
    const hotel = demoStore.hotels.find(item => item._id === hotelId && item.ownerId === user.sub && item.approvalStatus === "APPROVED" && item.isActive);
    if (hotel) {
      socket.join(`hotel:${hotelId}`);
      socket.emit("location:current", [...activeOrderLocations.values()]
        .filter(location => location.hotelId === hotelId)
        .map(({ socketId, ...location }) => location));
    }
  });
  socket.on("join:consumer", consumerId => {
    if (socket.data.user.role === "CONSUMER" && consumerId === socket.data.user.sub) {
      socket.join(`consumer:${consumerId}`);
    }
  });
  socket.on("location:update", (data, acknowledge) => {
    const reject = message => {
      if (typeof acknowledge === "function") acknowledge({ success: false, message });
    };
    const user = socket.data.user;
    if (user.role !== "CONSUMER" || !data || typeof data.orderId !== "string") return reject("Live location is available to the ordering consumer only.");
    const order = demoStore.orders.find(item =>
      item._id === data.orderId &&
      item.consumerId === user.sub &&
      item.locationSharingEnabled === true &&
      ["CONFIRMED", "ACCEPTED", "PREPARING", "READY", "SERVED"].includes(item.status)
    );
    const { latitude, longitude, accuracy } = data;
    if (!order || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
        !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000) return reject("This order is not eligible for location sharing.");
    const previousLocation = activeOrderLocations.get(order._id);
    if (previousLocation && Date.now() - new Date(previousLocation.updatedAt).getTime() < 4000) {
      return typeof acknowledge === "function" ? acknowledge({ success: true, throttled: true }) : undefined;
    }
    const location = {
      orderId: order._id,
      hotelId: order.hotelId,
      latitude,
      longitude,
      accuracy,
      updatedAt: new Date().toISOString()
    };
    activeOrderLocations.set(order._id, { ...location, socketId: socket.id });
    io.to(`hotel:${order.hotelId}`).emit("location:update", location);
    if (typeof acknowledge === "function") acknowledge({ success: true, updatedAt: location.updatedAt });
  });
  socket.on("location:stop", orderId => {
    const user = socket.data.user;
    const order = demoStore.orders.find(item => item._id === orderId && item.consumerId === user.sub);
    if (user.role !== "CONSUMER" || !order) return;
    activeOrderLocations.delete(order._id);
    io.to(`hotel:${order.hotelId}`).emit("location:ended", { orderId: order._id });
  });
  socket.on("location:revoke", async (orderId, acknowledge) => {
    const user = socket.data.user;
    const order = demoStore.orders.find(item => item._id === orderId && item.consumerId === user.sub);
    if (user.role !== "CONSUMER" || !order || !order.locationSharingEnabled) return;
    order.locationSharingEnabled = false;
    try {
      await demoStore.saveDemoStore();
    } catch (error) {
      order.locationSharingEnabled = true;
      console.error(`Could not persist location-sharing revocation: ${error.message}`);
      if (typeof acknowledge === "function") acknowledge({ success: false, message: "Could not save your location-sharing preference." });
      return;
    }
    activeOrderLocations.delete(order._id);
    io.to(`hotel:${order.hotelId}`).emit("location:ended", { orderId: order._id });
    if (typeof acknowledge === "function") acknowledge({ success: true });
  });
  socket.on("disconnect", () => {
    for (const [orderId, location] of activeOrderLocations) {
      if (location.socketId === socket.id) {
        activeOrderLocations.delete(orderId);
        io.to(`hotel:${location.hotelId}`).emit("location:ended", { orderId });
      }
    }
  });
});

async function start() {
  if (isDemoMode()) {
    console.warn("Running local demo mode. Data is saved to backend/data/demo-store.json; no live payment is processed.");
  } else {
    await connectDatabase(demoStore);
  }

  server.listen(port, () => {
    console.log(`DineIn Royal running at http://localhost:${port}`);
  });
}

start().catch(async error => {
  console.error(`Server startup failed: ${error.message}`);
  await closeDatabase();
  process.exitCode = 1;
});
