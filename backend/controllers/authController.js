const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const demoStore = require("../services/demoStore");
const { saveDocument } = require("../services/documentStore");
const { saveDemoStore } = demoStore;

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function signToken(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function setAuthCookie(res, token) {
  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    accountStatus: user.accountStatus,
    deliveryAddress: user.deliveryAddress || "",
    deliveryLocation: user.deliveryLocation || null
  };
}

function getDeliveryDetails(body) {
  const addressValue = body.deliveryAddress ?? "";
  if (typeof addressValue !== "string" || addressValue.trim().length > 500) {
    return { error: "Delivery address must be 500 characters or fewer." };
  }

  const location = body.deliveryLocation && typeof body.deliveryLocation === "object"
    ? body.deliveryLocation
    : {};
  const latitudeValue = location.latitude ?? body.deliveryLatitude;
  const longitudeValue = location.longitude ?? body.deliveryLongitude;
  const hasLatitude = latitudeValue !== undefined && latitudeValue !== null && latitudeValue !== "";
  const hasLongitude = longitudeValue !== undefined && longitudeValue !== null && longitudeValue !== "";
  if (hasLatitude !== hasLongitude) {
    return { error: "Choose a complete map location before saving." };
  }

  let deliveryLocation = null;
  if (hasLatitude) {
    const latitude = Number(latitudeValue);
    const longitude = Number(longitudeValue);
    const cityValue = location.city ?? body.deliveryCity ?? "";
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return { error: "Enter valid map coordinates." };
    }
    if (typeof cityValue !== "string" || cityValue.trim().length > 120) {
      return { error: "City must be 120 characters or fewer." };
    }
    deliveryLocation = { latitude, longitude, city: cityValue.trim() };
  }

  return {
    deliveryAddress: addressValue.trim(),
    deliveryLocation
  };
}

async function saveOwnerDocuments(files) {
  const authorityFile = files?.foodAuthorityDocument?.[0];
  if (!authorityFile) return null;

  const uploadDirectory = path.join(__dirname, "..", "uploads");
  if (process.env.VERCEL !== "1") await fs.mkdir(uploadDirectory, { recursive: true });
  const inputFiles = [
    { file: authorityFile, documentType: "FOOD_AUTHORITY" },
    ...(files.legalDocuments || []).map(file => ({ file, documentType: "LEGAL" }))
  ];
  const saved = [];
  for (const { file, documentType } of inputFiles) {
    const extension = path.extname(file.originalname).toLowerCase();
    const storedName = `${crypto.randomUUID()}${extension}`;
    if (process.env.VERCEL === "1") {
      await saveDocument(storedName, file.mimetype, file.buffer);
    } else {
      await fs.writeFile(path.join(uploadDirectory, storedName), file.buffer, { flag: "wx" });
    }
    saved.push({
      documentType,
      fileName: file.originalname.replace(/[^\w.-]/g, "_"),
      fileUrl: `/api/admin/documents/${storedName}`,
      mimeType: file.mimetype,
      sizeBytes: file.size
    });
  }
  return saved;
}

async function registerConsumer(req, res, next) {
  try {
    const { name, email, phone, password, confirmPassword } = req.body;
    if (!name || !email || !phone || !password || !confirmPassword) {
      return res.status(400).json({ success: false, message: "All registration fields are required." });
    }
    if (!validateEmail(email)) return res.status(400).json({ success: false, message: "Enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    if (password !== confirmPassword) return res.status(400).json({ success: false, message: "Passwords do not match." });
    const deliveryDetails = getDeliveryDetails(req.body);
    if (deliveryDetails.error) return res.status(400).json({ success: false, message: deliveryDetails.error });
    const normalizedEmail = email.toLowerCase().trim();
    if (demoStore.users.some(user => user.email === normalizedEmail)) {
      return res.status(409).json({ success: false, message: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = {
      _id: `user-${crypto.randomUUID()}`,
      name: name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      passwordHash,
      role: "CONSUMER",
      accountStatus: "ACTIVE",
      ...deliveryDetails
    };
    demoStore.users.push(user);
    await saveDemoStore();
    const token = signToken(user);
    setAuthCookie(res, token);

    res.status(201).json({ success: true, message: "Registration successful.", data: { user: publicUser(user), token } });
  } catch (error) {
    next(error);
  }
}

async function registerOwner(req, res, next) {
  try {
    const {
      ownerName, email, phone, password, confirmPassword,
      hotelName, address, city, contactNumber, description, logo, coverImage
    } = req.body;

    const required = [ownerName, email, phone, password, confirmPassword, hotelName, address, city, contactNumber];
    if (required.some(value => !value || !String(value).trim())) {
      return res.status(400).json({ success: false, message: "Please complete all required registration fields." });
    }
    if (!validateEmail(email)) return res.status(400).json({ success: false, message: "Enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    if (password !== confirmPassword) return res.status(400).json({ success: false, message: "Passwords do not match." });
    for (const imageUrl of [logo, coverImage]) {
      if (imageUrl && !/^https:\/\/\S+$/i.test(imageUrl.trim())) {
        return res.status(400).json({ success: false, message: "Hotel logo and cover image must use secure HTTPS URLs." });
      }
    }
    if (!req.files?.foodAuthorityDocument?.length) {
      return res.status(400).json({ success: false, message: "Upload the Food Authority registration/license document." });
    }
    const normalizedEmail = email.toLowerCase().trim();
    if (demoStore.users.some(user => user.email === normalizedEmail)) {
      return res.status(409).json({ success: false, message: "An account with this email already exists." });
    }

    const documents = await saveOwnerDocuments(req.files);
    const passwordHash = await bcrypt.hash(password, 12);
    const owner = { _id: `user-${crypto.randomUUID()}`, name: ownerName.trim(), email: normalizedEmail, phone: phone.trim(), passwordHash, role: "HOTEL_OWNER", accountStatus: "ACTIVE" };
    const hotel = {
      _id: `hotel-${crypto.randomUUID()}`,
      ownerId: owner._id,
      hotelName: hotelName.trim(),
      address: address.trim(),
      city: city.trim(),
      description: description?.trim() || "",
      contactNumber: contactNumber.trim(),
      logo: logo?.trim() || "",
      coverImage: coverImage?.trim() || "",
      approvalStatus: "PENDING",
      isActive: true,
      documents
    };
    demoStore.users.push(owner);
    demoStore.hotels.push(hotel);
    await saveDemoStore();

    const token = signToken(owner);
    setAuthCookie(res, token);
    res.status(201).json({
      success: true,
      message: "Application submitted successfully. Your hotel is pending administrator approval.",
      data: { user: publicUser(owner), hotel: { id: String(hotel._id), approvalStatus: hotel.approvalStatus }, token }
    });
  } catch (error) {
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, message: "Email and password are required." });
    if (!validateEmail(email)) return res.status(400).json({ success: false, message: "Enter a valid email address." });
    const normalizedEmail = email.toLowerCase().trim();
    const user = demoStore.users.find(item => item.email === normalizedEmail);
    if (!user) return res.status(401).json({ success: false, message: "Invalid email or password." });

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) return res.status(401).json({ success: false, message: "Invalid email or password." });
    if (user.accountStatus !== "ACTIVE") return res.status(403).json({ success: false, message: "This account is suspended or pending." });

    const token = signToken(user);
    setAuthCookie(res, token);
    res.json({ success: true, message: "Login successful.", data: { user: publicUser(user), token } });
  } catch (error) {
    next(error);
  }
}

function logout(req, res) {
  res.clearCookie("token", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  res.json({ success: true, message: "Logged out successfully." });
}

async function profile(req, res) {
  res.json({ success: true, data: { user: publicUser(req.user) } });
}

async function updateProfile(req, res, next) {
  try {
    const { name, phone, currentPassword, newPassword, confirmNewPassword } = req.body;
    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ success: false, message: "Name and phone are required." });
    }
    if (name.trim().length > 80) {
      return res.status(400).json({ success: false, message: "Name must be 80 characters or fewer." });
    }

    const user = demoStore.users.find(item => item._id === String(req.user._id));
    if (!user) return res.status(404).json({ success: false, message: "Account not found." });

    const wantsPasswordChange = Boolean(currentPassword || newPassword || confirmNewPassword);
    if (wantsPasswordChange) {
      if (!currentPassword || !newPassword || !confirmNewPassword) {
        return res.status(400).json({ success: false, message: "Fill in current, new, and confirm password fields." });
      }
      if (String(newPassword).length < 8) {
        return res.status(400).json({ success: false, message: "New password must be at least 8 characters." });
      }
      if (newPassword !== confirmNewPassword) {
        return res.status(400).json({ success: false, message: "New passwords do not match." });
      }
      const matchesCurrent = await bcrypt.compare(String(currentPassword), user.passwordHash);
      if (!matchesCurrent) {
        return res.status(400).json({ success: false, message: "Current password is incorrect." });
      }
      user.passwordHash = await bcrypt.hash(String(newPassword), 12);
    }

    const hasDeliveryFields =
      Object.prototype.hasOwnProperty.call(req.body, "deliveryAddress") ||
      Object.prototype.hasOwnProperty.call(req.body, "deliveryLocation") ||
      Object.prototype.hasOwnProperty.call(req.body, "deliveryLatitude") ||
      Object.prototype.hasOwnProperty.call(req.body, "deliveryLongitude");

    if (user.role === "CONSUMER" && hasDeliveryFields) {
      const deliveryDetails = getDeliveryDetails(req.body);
      if (deliveryDetails.error) return res.status(400).json({ success: false, message: deliveryDetails.error });
      user.deliveryAddress = deliveryDetails.deliveryAddress;
      user.deliveryLocation = deliveryDetails.deliveryLocation;
    }

    user.name = name.trim();
    user.phone = phone.trim();
    await saveDemoStore();

    res.json({
      success: true,
      message: wantsPasswordChange ? "Profile and password updated." : "Profile updated successfully.",
      data: { user: publicUser(user) }
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { registerConsumer, registerOwner, login, logout, profile, updateProfile };
