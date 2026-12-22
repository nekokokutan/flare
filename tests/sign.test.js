const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const u = require('../src/core/updater');

// Vetores do formato 7zone-update-v1 (chave descartável t1, só para teste)
const V = {
  t1: 'zDN5eFQckXgFRg5XCbIBAdk52A9fh4EOnDt3QrTugoQ=',
  msg1: '7zone-update-v1\nexemplo\n1.2.3\nhttps://github.com/nekokokutan/exemplo/releases/download/v1.2.3/Exemplo-1.2.3.exe\nabababababababababababababababababababababababababababababababab',
  base: { version: '1.2.3', url: 'https://github.com/nekokokutan/exemplo/releases/download/v1.2.3/Exemplo-1.2.3.exe', sha256: 'ab'.repeat(32), sig_key: 't1', sig: '0v/cGE1BXbvTDgr6xKBR77zdLktbp0y9j3FjDpe8SMT8Ok0kzAgyANN4P6ORxUHMwDRxLdA5ybU7PumIF29CAA==' },
};
const { sig, sig_key, ...unsigned } = V.base;
const CASES = [
  ['valida', 'exemplo', V.base, true],
  ['version adulterada', 'exemplo', { ...V.base, version: '1.2.4' }, false],
  ['url adulterada', 'exemplo', { ...V.base, url: 'https://github.com/nekokokutan/exemplo/releases/download/v1.2.3/Outro.exe' }, false],
  ['sha256 adulterado', 'exemplo', { ...V.base, sha256: 'cd'.repeat(32) }, false],
  ['sem sig', 'exemplo', unsigned, false],
  ['sig_key desconhecido', 'exemplo', { ...V.base, sig_key: 'zz' }, false],
  ['entrada de outro produto', 'outro', V.base, false],
  ['url fora do github.com/nekokokutan', 'exemplo', { ...V.base, url: 'https://exemplo.com/x.exe' }, false],
];

test('mensagem assinada bate com o vetor', () => {
  assert.equal(u.sigMessage('exemplo', V.base).toString('utf8'), V.msg1);
  assert.equal(u.sigMessage('exemplo', { ...V.base, sha256: 'AB'.repeat(32) }).toString('utf8'), V.msg1); // sha em minúsculo
});

for (const [name, product, entry, ok] of CASES) {
  test(`vetor: ${name}`, () => {
    const why = u.verifyEntry(product, entry, { t1: u.pubKey(V.t1) });
    assert.equal(why === null, ok, why || 'aceitou');
  });
}

test('vetores do arquivo da 7Zone, se estiver no PC', (t) => {
  const f = require('path').join(require('os').homedir(), '.7zone-assinatura', 'vetores-teste.json');
  if (!require('fs').existsSync(f)) return t.skip('vetores-teste.json não está neste PC');
  const v = JSON.parse(require('fs').readFileSync(f, 'utf8'));
  const keys = Object.fromEntries(Object.entries(v.chave_publica_teste).map(([k, b]) => [k, u.pubKey(b)]));
  for (const c of v.casos) assert.equal(u.verifyEntry(c.produto, c.entrada, keys) === null, c.aceitar, c.nome);
});

test('chaves reais k1 e k2 embutidas, e a de teste não vale para o GitHub', () => {
  assert.deepEqual(Object.keys(u.KEYS), ['k1', 'k2']);
  assert.match(u.verifyEntry('exemplo', V.base), /chave desconhecida/); // t1 não está nas chaves do app
});

// Entrada do Flare assinada por uma chave gerada aqui
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pool = { k1: publicKey };
const sign = (e, product = 'vigia', key = privateKey) => ({ ...e, sig_key: 'k1', sig: crypto.sign(null, u.sigMessage(product, e), key).toString('base64') });
const good = sign({ version: '3.0.0', url: 'https://github.com/nekokokutan/vigia/releases/download/v3.0.0/Flare-Setup-3.0.0.exe', sha256: 'e'.repeat(64) });

test('entrada assinada passa; mexer em qualquer campo derruba', () => {
  assert.equal(u.verifyEntry('vigia', good, pool), null);
  assert.equal(u.verifyEntry('vigia', { ...good, version: '3.0.1' }, pool), 'assinatura inválida');
  assert.equal(u.verifyEntry('vigia', { ...good, url: good.url.replace('3.0.0.exe', '3.0.0b.exe') }, pool), 'assinatura inválida');
  assert.equal(u.verifyEntry('vigia', { ...good, sha256: 'f'.repeat(64) }, pool), 'assinatura inválida');
  assert.equal(u.verifyEntry('nexus', good, pool), 'assinatura inválida');
  assert.equal(u.verifyEntry('vigia', { ...good, sig_key: 'k9' }, pool), 'chave desconhecida (k9)');
  assert.equal(u.verifyEntry('vigia', { ...good, sig_key: '__proto__' }, pool), 'chave desconhecida (__proto__)');
  assert.equal(u.verifyEntry('vigia', { ...good, sig: undefined }, pool), 'sem assinatura');
  assert.equal(u.verifyEntry('vigia', { ...good, sig: 'AAAA' }, pool), 'assinatura mal formada');
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  assert.equal(u.verifyEntry('vigia', sign(good, 'vigia', other), pool), 'assinatura inválida');
  const evil = sign({ ...good, url: 'https://evil.example/Flare-Setup-3.0.0.exe' });
  assert.equal(u.verifyEntry('vigia', evil, pool), 'link fora do GitHub do dono');
});

test('accept: sem assinatura válida não atualiza e diz o motivo no log', () => {
  const lines = []; const log = (...a) => lines.push(a.join(' '));
  const { sig: _s, ...bare } = good;
  assert.equal(u.accept({ vigia: bare }, 'vigia', '2.0.0', log), null);
  assert.match(lines.pop(), /recusada: 3\.0\.0 - sem assinatura/);
  assert.equal(u.accept({ vigia: good }, 'vigia', '2.0.0', log), null); // chave gerada aqui não é a k1 real
  assert.match(lines.pop(), /assinatura inválida/);
  assert.equal(u.accept({ vigia: { ...good, sig_key: 'x' } }, 'vigia', '2.0.0', log), null);
  assert.match(lines.pop(), /chave desconhecida/);
  assert.equal(u.accept({ vigia: good }, 'vigia', '3.0.0', log), null); // mesma versão: nem confere
  assert.equal(u.accept({ vigia: good }, 'vigia', '4.0.0'), null); // versão menor
  assert.equal(lines.length, 0);
});

test('modo de teste: chave injetada só vale com AVISANTE_TEST_UPDATE e link 127.0.0.1', () => {
  const env = { ...process.env };
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const local = { version: '9.0.0', url: 'http://127.0.0.1:5555/Vigia.exe', sha256: 'c'.repeat(64) };
  const signed = { ...sign(local), sig_key: 'teste' };
  try {
    process.env.AVISANTE_TEST_SIGKEY = spki;
    assert.equal(u.accept({ vigia: signed }, 'vigia', '1.0.0'), null, 'sem AVISANTE_TEST_UPDATE não vale');
    process.env.AVISANTE_TEST_UPDATE = 'http://127.0.0.1:5555/version.json';
    assert.equal(u.accept({ vigia: signed }, 'vigia', '1.0.0')?.version, '9.0.0');
    const { sig: _s, ...bare } = signed;
    assert.equal(u.accept({ vigia: bare }, 'vigia', '1.0.0'), null, 'local sem assinatura também é recusado');
    const gh = { ...sign(good), sig_key: 'teste' };
    assert.equal(u.accept({ vigia: gh }, 'vigia', '1.0.0'), null, 'chave de teste não vale para link do GitHub');
    process.env.AVISANTE_TEST_UPDATE = 'https://example.com/version.json';
    assert.equal(u.accept({ vigia: signed }, 'vigia', '1.0.0'), null, 'servidor de teste fora de 127.0.0.1 não vale');
  } finally { process.env = env; }
});

test('notas e mudanças só como texto curto', () => {
  const e = { notes: { html: '<b>x</b>' }, changes: { pt: ['  Nova  ', { x: 1 }, 7, 'a'.repeat(500), 'linha\ncom\tcontrole'] } };
  const info = u.pick({ vigia: { ...good, ...e } }, 'vigia', '1.0.0');
  assert.equal(info.notes, '');
  assert.deepEqual(info.changes, ['Nova', 'a'.repeat(160), 'linha com controle']);
});
