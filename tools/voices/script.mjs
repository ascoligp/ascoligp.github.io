// Lists the sentences to record as JSON: node tools/voices/script.mjs it|en
// Each entry has the name of the clip (id), the channel (tv or radio) and the text.
import "../../src/simulation/track.js";
import "../../src/simulation/field.js";
import "../../src/ui/lines.js";
console.log(JSON.stringify(AP.lines.script(process.argv[2] || "it"), null, 1));
