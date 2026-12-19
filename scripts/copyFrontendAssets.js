const fs = require("fs");
const path = require("path");

const sourceRoot = path.join(__dirname, "..", "frontend", "assets");
const outputRoot = path.join(__dirname, "..", "frontend", "dist", "assets");

for (const directory of ["css", "js"]) {
  const source = path.join(sourceRoot, directory);
  if (fs.existsSync(source)) {
    fs.cpSync(source, path.join(outputRoot, directory), { recursive: true });
  }
}
