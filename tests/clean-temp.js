// Loaded before every test file: removes the temporary folders it created, also when a test fails.
const fs = require('fs'), make = fs.mkdtempSync, made = [];
fs.mkdtempSync = (...a) => { const d = make(...a); made.push(d); return d; };
process.on('exit', () => { for (const d of made) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* in use */ } });
