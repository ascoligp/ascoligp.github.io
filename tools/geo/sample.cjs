// Use the very same width and curvature rules as the live simulator.
const fs = require("node:fs");
require("../../src/simulation/track.js");
const tr = AP.trackFrom(JSON.parse(fs.readFileSync("track.json", "utf8")));
fs.writeFileSync("lines.json", JSON.stringify([tr.nodes, tr.pit.nodes]));
