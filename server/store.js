"use strict";
// Tiny JSON-file persistence (no native deps). Atomic write: temp file + rename.
const fs = require("fs");
const path = require("path");
class Store {
  constructor(dir) {
    this.dir = dir; this.file = dir ? path.join(dir, "leaderboard.json") : null; this.records = [];
    if (this.file) {
      fs.mkdirSync(dir, { recursive: true });
      try { this.records = JSON.parse(fs.readFileSync(this.file, "utf8")).records || []; }
      catch (e) { if (e.code !== "ENOENT") console.error("[store] could not read leaderboard, starting empty:", e.message); }
    }
  }
  add(rec) { this.records.push(rec); this._flush(); return rec; }
  all() { return this.records; }
  clear() { this.records = []; this._flush(); }
  _flush() {
    if (!this.file) return;
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, records: this.records }));
    fs.renameSync(tmp, this.file);
  }
}
module.exports = { Store };
