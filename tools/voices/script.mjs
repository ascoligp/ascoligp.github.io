// Lists the sentences to record as JSON: node tools/voices/script.mjs it tv | en tv | en radio
// Each clip goes to public/assets/voice/<language>/<id>.mp3.
import "../../src/simulation/track.js";
import "../../src/simulation/field.js";
import "../../src/ui/lines.js";
const [language = "it", channel = "tv"] = process.argv.slice(2);
console.log(JSON.stringify(AP.lines.script(language, channel), null, 1));
