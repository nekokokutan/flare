// One color per network, shared by Discord, the on-screen alert and the edge glow. Each network has a default the user can change.
const networks = require('../sources');
const FLARE = '#f7941d';
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
const defaultColor = (id) => (networks[id] ? hex(networks[id].color) : FLARE);
const colorOf = (config, id) => (isColor(config.colors?.[id]) ? config.colors[id].toLowerCase() : defaultColor(id));
// Discord treats pure black as "no color".
const toNumber = (c) => parseInt(c.slice(1), 16) || 0x010101;
module.exports = { FLARE, colorOf, defaultColor, isColor, toNumber };
