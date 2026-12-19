const multer = require("multer");

const allowedTypes = new Map([
  [".pdf", new Set(["application/pdf"])],
  [".jpg", new Set(["image/jpeg"])],
  [".jpeg", new Set(["image/jpeg"])],
  [".png", new Set(["image/png"])]
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: process.env.VERCEL === "1" ? 4 * 1024 * 1024 : 5 * 1024 * 1024, files: 6 },
  fileFilter(req, file, callback) {
    if (!file.originalname) return callback(null, false);
    const extension = file.originalname.toLowerCase().match(/\.[^.]+$/)?.[0];
    if (!extension || !allowedTypes.get(extension)?.has(file.mimetype)) {
      const error = new Error("Upload PDF, JPG, or PNG documents only.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  }
});

const parseDocuments = upload.fields([
  { name: "foodAuthorityDocument", maxCount: 1 },
  { name: "legalDocuments", maxCount: 5 }
]);

module.exports = (req, res, next) => {
  parseDocuments(req, res, error => {
    if (error) return next(error);
    if (process.env.VERCEL === "1") {
      const totalSize = Object.values(req.files || {}).flat().reduce((sum, file) => sum + file.size, 0);
      if (totalSize > 4 * 1024 * 1024) {
        const sizeError = new Error("Keep all uploaded documents under 4 MB total for this deployment.");
        sizeError.status = 413;
        return next(sizeError);
      }
    }
    next();
  });
};
