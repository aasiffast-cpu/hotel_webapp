const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const authRoutes = require("./routes/authRoutes");
const demoStore = require("./services/demoStore");
const { requireAuth, requireRole } = require("./middleware/auth");
const platformRoutes = require("./routes/platformRoutes");
const estimateWaitMinutes = require("./services/waitEstimate");
const supportRoutes = require("./routes/supportRoutes");
const ticketRoutes = require("./routes/ticketRoutes");
const { isDemoMode } = require("./config/runtime");
const { deleteHotel } = require("./services/hotelService");

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_URL || true, credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());
app.use(
  "/api/",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false
  })
);

let apiRequestQueue = Promise.resolve();
app.use("/api", async (req, res, next) => {
  if (process.env.VERCEL !== "1" || isDemoMode()) return next();

  const previousRequest = apiRequestQueue;
  let releaseRequest;
  apiRequestQueue = new Promise(resolve => {
    releaseRequest = resolve;
  });
  await previousRequest;

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    releaseRequest();
  };
  try {
    await require("./services/store").loadStore(demoStore);
  } catch (error) {
    release();
    return next(error);
  }
  res.once("finish", release);
  res.once("close", release);
  next();
});

app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "Dineora API is healthy", timestamp: new Date().toISOString() });
});

app.use("/api/auth", authRoutes);
app.use("/api/support", supportRoutes);
app.use("/api", ticketRoutes);

app.get("/api/hotels/featured", (req, res) => {
  const featuredHotels = demoStore.hotels
    .filter(hotel => hotel.approvalStatus === "APPROVED" && hotel.isActive)
    .slice(0, 3)
    .map(hotel => ({
      id: hotel._id,
      name: hotel.hotelName,
      city: hotel.city,
      address: hotel.address,
      rating: 4.8,
      reviewCount: 100,
      eta: "20-30 min",
      estimatedWait: estimateWaitMinutes(hotel._id),
      cuisine: demoStore.menuItems.filter(item => item.hotelId === hotel._id).map(item => item.category).filter((value, index, list) => list.indexOf(value) === index).slice(0, 3),
      image: hotel.coverImage
    }));
  res.json({
    success: true,
    data: featuredHotels
  });
});

  app.get("/api/hotels", (req, res) => {
    const search = String(req.query.search || "").toLowerCase();
    const city = String(req.query.city || "").toLowerCase();
    const hotels = demoStore.hotels.filter(hotel =>
      hotel.approvalStatus === "APPROVED" &&
      hotel.isActive &&
      (!city || hotel.city.toLowerCase().includes(city)) &&
      (!search || `${hotel.hotelName} ${hotel.address} ${hotel.description}`.toLowerCase().includes(search))
    ).map(hotel => ({ ...hotel, estimatedWait: estimateWaitMinutes(hotel._id) }));
    res.json({ success: true, data: hotels });
  });

  app.get("/api/menu/recommendations", (req, res) => {
    const cuisine = String(req.query.cuisine || "").trim().toLowerCase();
    const keyword = String(req.query.keyword || "").trim().toLowerCase();
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : Infinity;
    const maxPrep = req.query.maxPrep ? Number(req.query.maxPrep) : Infinity;
    if (!Number.isFinite(maxPrice) && maxPrice !== Infinity || !Number.isFinite(maxPrep) && maxPrep !== Infinity ||
        maxPrice <= 0 || maxPrep <= 0) {
      return res.status(400).json({ success: false, message: "Enter valid positive budget and preparation limits." });
    }
    const recommendations = demoStore.menuItems
      .filter(item => item.isAvailable && (item.stockQuantity == null || Number(item.stockQuantity) > 0) &&
        Number(item.discountPrice || item.price) <= maxPrice && item.preparationTime <= maxPrep &&
        (!cuisine || item.category.toLowerCase() === cuisine) &&
        (!keyword || `${item.foodName} ${item.category} ${item.description}`.toLowerCase().includes(keyword)) &&
        demoStore.hotels.some(hotel => hotel._id === item.hotelId && hotel.approvalStatus === "APPROVED" && hotel.isActive))
      .map(item => {
        const hotel = demoStore.hotels.find(entry => entry._id === item.hotelId);
        return {
          ...item,
          hotelName: hotel.hotelName,
          estimatedWait: estimateWaitMinutes(hotel._id)
        };
      })
      .sort((a, b) => a.preparationTime - b.preparationTime || Number(a.discountPrice || a.price) - Number(b.discountPrice || b.price));
    res.json({ success: true, data: recommendations });
  });

  app.get("/api/menu/search", (req, res) => {
    const search = String(req.query.search || "").toLowerCase();
    const items = demoStore.menuItems.filter(item =>
      (!search || `${item.foodName} ${item.category}`.toLowerCase().includes(search)) &&
      item.isAvailable && (item.stockQuantity == null || Number(item.stockQuantity) > 0) &&
      demoStore.hotels.some(hotel => hotel._id === item.hotelId && hotel.approvalStatus === "APPROVED" && hotel.isActive)
    ).map(item => ({
      ...item,
      hotel: demoStore.hotels.find(hotel => hotel._id === item.hotelId)
    }));
    res.json({ success: true, data: items });
  });

  app.get("/api/menu/hotel/:hotelId", (req, res) => {
    const hotel = demoStore.hotels.find(item => item._id === req.params.hotelId && item.approvalStatus === "APPROVED" && item.isActive);
    if (!hotel) return res.status(404).json({ success: false, message: "Restaurant not found." });
    const items = demoStore.menuItems.filter(item =>
      item.hotelId === req.params.hotelId && item.isAvailable && (item.stockQuantity == null || Number(item.stockQuantity) > 0)
    );
    res.json({ success: true, data: items });
  });

  app.get("/api/tables/available/:hotelId", (req, res) => {
    const now = Date.now();
    const soon = now + 60 * 60 * 1000;
    const tables = demoStore.tables.filter(table => table.hotelId === req.params.hotelId && table.status === "AVAILABLE" &&
      !demoStore.reservations.some(reservation =>
        reservation.tableId === table._id &&
        reservation.status === "CONFIRMED" &&
        new Date(reservation.reservationAt).getTime() < soon &&
        new Date(reservation.expectedReleaseAt).getTime() > now
      ));
    res.json({ success: true, data: tables });
  });

  app.get("/api/hotels/owner/dashboard", requireAuth, requireRole("HOTEL_OWNER"), (req, res) => {
    const hotel = demoStore.hotels.find(item => item.ownerId === String(req.user._id));
    if (!hotel) return res.status(404).json({ success: false, message: "No hotel application is linked to this account." });
    const tables = demoStore.tables.filter(item => item.hotelId === hotel._id);
    const orders = demoStore.orders.filter(item => item.hotelId === hotel._id);
    const todayOrders = orders.filter(order => new Date(order.createdAt).toDateString() === new Date().toDateString());
    res.json({
      success: true,
      data: {
        hotel,
        stats: {
          todayOrders: todayOrders.length,
          pending: orders.filter(order => ["PAYMENT_PENDING", "CONFIRMED", "ACCEPTED"].includes(order.status)).length,
          preparing: orders.filter(order => order.status === "PREPARING").length,
          ready: orders.filter(order => order.status === "READY").length,
          completed: orders.filter(order => order.status === "COMPLETED").length,
          revenue: demoStore.payments.filter(payment => payment.hotelId === hotel._id && payment.status === "SUCCESSFUL").reduce((sum, payment) => sum + payment.amount, 0),
          availableTables: tables.filter(item => item.status === "AVAILABLE").length,
          occupiedTables: tables.filter(item => item.status === "OCCUPIED").length,
          reservations: 4
        }
      }
    });
  });

  app.get("/api/admin/dashboard", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
    const successfulPayments = demoStore.payments.filter(payment => payment.status === "SUCCESSFUL");
    res.json({
      success: true,
      data: {
        stats: {
          registeredHotels: demoStore.hotels.length,
          approvedHotels: demoStore.hotels.filter(hotel => hotel.approvalStatus === "APPROVED").length,
          pendingApplications: demoStore.hotels.filter(hotel => hotel.approvalStatus === "PENDING").length,
          rejectedApplications: 0,
          consumers: demoStore.users.filter(user => user.role === "CONSUMER").length,
          owners: demoStore.users.filter(user => user.role === "HOTEL_OWNER").length,
          orders: demoStore.orders.length,
          revenue: successfulPayments.reduce((sum, payment) => sum + payment.amount, 0)
        },
        hotels: demoStore.hotels,
        users: demoStore.users.map(user => ({
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          accountStatus: user.accountStatus
        }))
      }
    });
  });

  app.get("/api/admin/hotels", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
    const status = String(req.query.status || "");
    const hotels = (status ? demoStore.hotels.filter(hotel => hotel.approvalStatus === status.toUpperCase()) : demoStore.hotels)
      .map(hotel => ({
        ...hotel,
        owner: demoStore.users.find(user => user._id === hotel.ownerId)
          ? {
              name: demoStore.users.find(user => user._id === hotel.ownerId).name,
              email: demoStore.users.find(user => user._id === hotel.ownerId).email,
              phone: demoStore.users.find(user => user._id === hotel.ownerId).phone
            }
          : null
      }));
    res.json({ success: true, data: hotels });
  });

  app.get("/api/admin/hotels/:hotelId", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
    const hotel = demoStore.hotels.find(item => item._id === req.params.hotelId);
    if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
    const owner = demoStore.users.find(user => user._id === hotel.ownerId);
    res.json({
      success: true,
      data: {
        hotel,
        owner: owner ? { name: owner.name, email: owner.email, phone: owner.phone } : null,
        menu: demoStore.menuItems.filter(item => item.hotelId === hotel._id),
        tables: demoStore.tables.filter(table => table.hotelId === hotel._id),
        orders: demoStore.orders.filter(order => order.hotelId === hotel._id),
        payments: demoStore.payments.filter(payment => payment.hotelId === hotel._id)
      }
    });
  });

  app.delete("/api/admin/hotels/:hotelId", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
    try {
      const result = await deleteHotel(req.params.hotelId);
      if (!result) return res.status(404).json({ success: false, message: "Hotel not found." });
      res.json({
        success: true,
        message: "Hotel deleted. Historical orders, reservations, payments, and support tickets were retained.",
        data: {
          hotelId: result.hotel._id,
          removedMenuItems: result.removedMenuItems,
          removedTables: result.removedTables
        }
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/documents/:filename", requireAuth, requireRole("SUPER_ADMIN"), async (req, res, next) => {
    const fileName = req.params.filename;
    if (!/^[a-f0-9-]+\.(pdf|jpe?g|png)$/i.test(fileName)) {
      return res.status(400).json({ success: false, message: "Invalid document reference." });
    }
    try {
      const localDocumentExists = demoStore.hotels.some(hotel => hotel.documents?.some(document => document.fileUrl === `/api/admin/documents/${fileName}`));
      if (!localDocumentExists) return res.status(404).json({ success: false, message: "Document not found." });
      if (process.env.VERCEL === "1") {
        const document = await require("./services/documentStore").getDocument(fileName);
        if (!document) return res.status(404).json({ success: false, message: "Document not found." });
        return res
          .type(document.mime_type)
          .set("Content-Disposition", `inline; filename="${path.basename(fileName)}"`)
          .send(document.content);
      }
      res.sendFile(path.join(__dirname, "uploads", fileName), error => {
        if (error && !res.headersSent) next(error);
      });
    } catch (error) {
      next(error);
    }
  });
  app.get("/api/admin/users", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
    const users = demoStore.users.map(user => ({
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      accountStatus: user.accountStatus
    }));
    res.json({ success: true, data: users });
  });

  app.get("/api/admin/orders", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
    res.json({ success: true, data: demoStore.orders.map(order => ({
      ...order,
      consumer: demoStore.users.find(user => user._id === order.consumerId)?.name || "Customer",
      hotel: demoStore.hotels.find(hotel => hotel._id === order.hotelId)?.hotelName || "Restaurant"
    })) });
  });

  app.get("/api/admin/payments", requireAuth, requireRole("SUPER_ADMIN"), (req, res) => {
    res.json({ success: true, data: demoStore.payments.map(payment => ({
      ...payment,
      consumer: demoStore.users.find(user => user._id === payment.consumerId)?.name || "Customer",
      hotel: demoStore.hotels.find(hotel => hotel._id === payment.hotelId)?.hotelName || "Restaurant"
    })) });
  });

  app.post("/api/admin/hotels/:id/approve", requireAuth, requireRole("SUPER_ADMIN"), async (req, res) => {
    const hotel = demoStore.hotels.find(item => item._id === req.params.id);
    if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
    hotel.approvalStatus = "APPROVED";
    hotel.isActive = true;
    await demoStore.saveDemoStore();
    res.json({ success: true, message: "Hotel approved.", data: hotel });
  });

  app.post("/api/admin/hotels/:id/reject", requireAuth, requireRole("SUPER_ADMIN"), async (req, res) => {
    const hotel = demoStore.hotels.find(item => item._id === req.params.id);
    if (!hotel) return res.status(404).json({ success: false, message: "Hotel not found." });
    hotel.approvalStatus = "REJECTED";
    hotel.isActive = false;
    hotel.rejectionReason = req.body.reason || "Application did not meet verification requirements.";
    await demoStore.saveDemoStore();
    res.json({ success: true, message: "Hotel application rejected.", data: hotel });
  });

  app.use("/api", platformRoutes);

const frontendPath = path.join(__dirname, "..", "frontend", "dist");
app.use(express.static(frontendPath));

app.get("/{*splat}", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(frontendPath, "index.html"));
});

app.use((req, res) => {
  res.status(404).json({ success: false, message: "API route not found." });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || (err.name === "MulterError" ? 400 : 500)).json({
    success: false,
    message: err.status || err.name === "MulterError" ? err.message : "An unexpected server error occurred."
  });
});

module.exports = app;
