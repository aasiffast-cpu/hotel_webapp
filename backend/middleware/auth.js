const jwt = require("jsonwebtoken");
const demoStore = require("../services/demoStore");

function getToken(req) {
  if (req.cookies?.token) return req.cookies.token;
  const authorization = req.headers.authorization;
  if (authorization?.startsWith("Bearer ")) return authorization.slice(7);
  return null;
}

async function requireAuth(req, res, next) {
  try {
    const token = getToken(req);
    if (!token) return res.status(401).json({ success: false, message: "Authentication required." });

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = demoStore.users.find(item => item._id === payload.sub);
    if (!user) return res.status(401).json({ success: false, message: "Account no longer exists." });
    if (user.accountStatus !== "ACTIVE") {
      return res.status(403).json({ success: false, message: "This account is suspended or pending." });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, message: "Your session is invalid or has expired." });
    }
    next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "You do not have permission for this action." });
    }
    next();
  };
}

function optionalAuth(req, res, next) {
  if (!getToken(req)) return next();
  return requireAuth(req, res, next);
}

module.exports = { requireAuth, requireRole, optionalAuth };
