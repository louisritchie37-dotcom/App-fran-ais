// À lancer avant chaque envoi : change le numéro de version, ce qui affiche « Mettre à jour » dans l'appli.
import { readFileSync, writeFileSync } from "node:fs";
const v = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "h"), f = new URL("../app.js", import.meta.url);
writeFileSync(f, readFileSync(f, "utf8").replace(/const VERSION = ".*?";/, `const VERSION = "${v}";`));
writeFileSync(new URL("../version.json", import.meta.url), JSON.stringify({ version: v }) + "\n");
console.log(v);
