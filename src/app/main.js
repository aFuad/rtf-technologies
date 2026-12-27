import { startContact } from "./contact.js";
import { startJumps } from "./jumps.js";
import { startLanguages } from "./language.js";
import { readSettings } from "./settings.js";
import { startTextStops } from "./text-stops.js";
import { startView } from "./view.js";

// First, because the view measures the page.
startContact(readSettings(window.RTF_SETTINGS).values);
const getPlaces = startView();
startLanguages();
startJumps();
if (document.documentElement.dataset.length === "long") {
  startTextStops(getPlaces);
}
