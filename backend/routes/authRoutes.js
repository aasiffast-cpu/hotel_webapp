const express = require("express");
const rateLimit = require("express-rate-limit");
const { registerConsumer, registerOwner, login, logout, profile, updateProfile } = require("../controllers/authController");
const { requireAuth } = require("../middleware/auth");
const documentUpload = require("../middleware/documentUpload");

const router = express.Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many authentication attempts. Please try again later." }
});

router.post("/register", authLimiter, registerConsumer);
router.post("/owner/register", authLimiter, documentUpload, registerOwner);
router.post("/login", authLimiter, login);
router.post("/logout", logout);
router.get("/profile", requireAuth, profile);
router.put("/profile", requireAuth, updateProfile);

module.exports = router;
