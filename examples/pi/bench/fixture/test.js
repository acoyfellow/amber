const fs = require("fs");
const text = fs.readFileSync("app.txt", "utf8");
if (!text.includes("price")) { console.error("missing price"); process.exit(1); }
console.log("ok");
