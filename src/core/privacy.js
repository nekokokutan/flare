// Verification codes never leave the PC: a message that mentions a code or password loses its numbers and links.
const HINT = /c[óo]dig|\bcode\b|senha|password|passcode|passwort|contraseñ|verifi|\botp\b|\b2fa\b|two[- ]factor|dois fatores|\bpin\b|log[- ]?in|sign[- ]?in|autentic|authentic|token/i;
function hideCodes(text, about = '') {
  const s = String(text || '');
  if (!HINT.test(s) && !HINT.test(about)) return s;
  return s.replace(/\bhttps?:\/\/\S+|\bt\.me\/\S+/gi, '[link]')
    .replace(/(?<![\p{L}\d])(?=[\p{L}\d-]*\d)[\p{L}\d]+(?:[-.][\p{L}\d]+)*(?:[ ]\d{2,4})*(?![\p{L}\d])/gu, (m) => (m.replace(/\D/g, '').length >= 3 || (/\d/.test(m) && m.length >= 5) ? '••••' : m));
}
module.exports = { hideCodes };
