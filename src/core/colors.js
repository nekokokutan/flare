// Uma cor por rede, a mesma no Discord, no aviso da tela e no brilho das bordas. Cada rede já vem com a sua; a pessoa pode trocar.
const networks = require('../sources');
const FLARE = '#f7941d';
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
const defaultColor = (id) => (networks[id] ? hex(networks[id].color) : FLARE);
const colorOf = (config, id) => (isColor(config.colors?.[id]) ? config.colors[id].toLowerCase() : defaultColor(id));
// O Discord entende preto puro como "sem cor".
const toNumber = (c) => parseInt(c.slice(1), 16) || 0x010101;
module.exports = { FLARE, colorOf, defaultColor, isColor, toNumber };
