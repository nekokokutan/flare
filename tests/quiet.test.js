const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { inTimes, cleanTimes, obsBusy, DEFAULT_TIMES } = require('../src/core/hush');
const { obs } = require('../src/running');
const { pick, news } = require('../src/core/updater');

// 2026-12-20 is a Sunday. day: 0 = Sunday ... 6 = Saturday
const at = (day, h, m = 0) => new Date(2026, 11, 20 + day, h, m);

test('horário no mesmo dia: começa em ponto e acaba em ponto', () => {
  const t = [{ days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' }];
  assert.ok(inTimes(t, at(1, 9)) && inTimes(t, at(5, 17, 59)));
  assert.ok(!inTimes(t, at(1, 8, 59)) && !inTimes(t, at(1, 18)) && !inTimes(t, at(0, 12)) && !inTimes(t, at(6, 12)));
  assert.equal(inTimes([], at(1, 9)), false);
});
test('horário que vira a noite pertence ao dia em que começa', () => {
  const sat = [{ days: [6], from: '22:00', to: '08:00' }];
  assert.ok(inTimes(sat, at(6, 22)) && inTimes(sat, at(6, 23, 59)) && inTimes(sat, at(7, 0)) && inTimes(sat, at(7, 7, 59)));
  assert.ok(!inTimes(sat, at(7, 8)) && !inTimes(sat, at(6, 7)) && !inTimes(sat, at(0, 22)) && !inTimes(sat, at(5, 23)));
  // Default: Sunday night runs until 10:00 on Monday; Saturday, until 8:00 on Sunday.
  assert.ok(inTimes(DEFAULT_TIMES, at(1, 9, 59)) && !inTimes(DEFAULT_TIMES, at(1, 10)) && !inTimes(DEFAULT_TIMES, at(0, 9)) && !inTimes(DEFAULT_TIMES, at(2, 9)));
});
test('começo igual ao fim é o dia todo', () => {
  const t = [{ days: [0], from: '10:00', to: '10:00' }];
  assert.ok(inTimes(t, at(0, 0)) && inTimes(t, at(0, 23, 59)) && !inTimes(t, at(1, 0)) && !inTimes(t, at(6, 23, 59)));
});
test('cleanTimes conserta o que vier torto', () => {
  assert.deepEqual(cleanTimes([{ days: [6, 1, 1, 9, -1, '2', 1.5], from: '25:00', to: 'x' }]), [{ days: [1, 6], from: '22:00', to: '08:00' }]);
  assert.deepEqual(cleanTimes([{ from: '07:30', to: '23:59' }]), [{ days: [], from: '07:30', to: '23:59' }]);
  assert.deepEqual([cleanTimes(), cleanTimes('x'), cleanTimes({})], [[], [], []]);
  assert.equal(cleanTimes(Array(50).fill({ days: [1] })).length, 14);
});
test('obsBusy: vale a última anotação de cada uma', () => {
  assert.equal(obsBusy(''), '');
  assert.equal(obsBusy('==== Streaming Start ===='), 'live');
  assert.equal(obsBusy('==== Streaming Start ====\n==== Streaming Stop ===='), '');
  assert.equal(obsBusy('==== Recording Start ===='), 'gravação');
  assert.equal(obsBusy('==== Recording Start ====\n==== Streaming Start ====\n==== Recording Stop ===='), 'live');
  assert.equal(obsBusy('==== Streaming Start ====\n==== Recording Start ====\n==== Streaming Stop ===='), 'gravação');
});

const logs = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flare-obs-'));
const mark = (w) => `12:00:00.000: ==== ${w} ===============================================\n`;
test('registro do OBS: acompanha, corta e troca de arquivo', () => {
  const dir = logs(), a = path.join(dir, '2026-12-20 10-00-00.txt'), old = (f, s) => fs.utimesSync(f, new Date(Date.now() - s * 1000), new Date(Date.now() - s * 1000));
  assert.equal(obs(dir), '');
  fs.writeFileSync(a, 'começo\n'); assert.equal(obs(dir), '');
  fs.appendFileSync(a, mark('Streaming Start')); assert.equal(obs(dir), 'live'); assert.equal(obs(dir), 'live');
  fs.appendFileSync(a, 'x'.repeat(5000)); assert.equal(obs(dir), 'live');
  fs.appendFileSync(a, mark('Streaming Stop')); assert.equal(obs(dir), '');
  fs.appendFileSync(a, mark('Recording Start')); assert.equal(obs(dir), 'gravação');
  fs.writeFileSync(a, 'novo\n'); assert.equal(obs(dir), '', 'arquivo cortado: esquece o que leu');
  // OBS crashed while live, without logging the end. Reopening creates another log, and that one counts.
  fs.appendFileSync(a, mark('Streaming Start')); assert.equal(obs(dir), 'live'); old(a, 60);
  const b = path.join(dir, '2026-12-20 11-00-00.txt'); fs.writeFileSync(b, 'aberto de novo\n'); assert.equal(obs(dir), '');
  fs.writeFileSync(path.join(dir, 'nota.log'), mark('Streaming Start')); assert.equal(obs(dir), '');
  assert.throws(() => obs(path.join(dir, 'nao-existe')));
});
test('registro do OBS: acentos, arquivo grande e anotação partida em duas leituras', () => {
  const dir = logs(), f = path.join(dir, 'a.txt'), m = Buffer.from(mark('Streaming Start'));
  fs.writeFileSync(f, 'Cena “São João” 🎮 日本\n'.repeat(3)); assert.equal(obs(dir), '');
  fs.appendFileSync(f, m.subarray(0, 28)); assert.equal(obs(dir), ''); fs.appendFileSync(f, m.subarray(28)); assert.equal(obs(dir), 'live');
  const g = path.join(logs(), 'b.txt'), cut = (1 << 20) - 28; // the entry falls right on the 1 MB seam
  fs.writeFileSync(g, Buffer.concat([Buffer.alloc(cut, 'é'), m, Buffer.alloc(2 << 20, 'ã')])); assert.equal(obs(path.dirname(g)), 'live');
});

test('atualização: o que mudou vira até 8 frases curtas', () => {
  const t = { version: '2.0.0', url: 'https://github.com/nekokokutan/flare/releases/download/v2/F.exe', sha256: 'a'.repeat(64), notes: 'Resumo' };
  const ch = (changes, more = {}) => pick({ vigia: { ...t, changes, ...more } }, 'vigia', '1.0.0').changes;
  assert.deepEqual(ch({ pt: ['  um ', '', null, 'dois'] }), ['um', 'dois']);
  assert.equal(ch({ pt: Array(20).fill('a') }).length, 8); assert.equal(ch({ pt: ['a'.repeat(500)] })[0].length, 160);
  for (const c of [undefined, {}, { pt: [] }, { pt: 'texto' }, { en: ['x'] }]) assert.deepEqual(ch(c), ['Resumo']);
  assert.deepEqual(ch(undefined, { notes: undefined }), []);
});
test('news: só conta o que mudou na versão que está rodando', async () => {
  let body = { vigia: { version: '2.0.0', changes: { pt: ['Novo', ' Outro '] } } };
  const srv = http.createServer((_q, r) => r.end(JSON.stringify(body))).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const was = process.env.AVISANTE_TEST_UPDATE; process.env.AVISANTE_TEST_UPDATE = `http://127.0.0.1:${srv.address().port}/version.json`;
  try {
    assert.deepEqual(await news('vigia', '2.0.0'), ['Novo', 'Outro']);
    assert.deepEqual([await news('vigia', '1.9.0'), await news('nexus', '2.0.0')], [[], []]);
    body = { vigia: { version: '2.0.0', notes: 'só resumo' } }; assert.deepEqual(await news('vigia', '2.0.0'), []);
  } finally { if (was === undefined) delete process.env.AVISANTE_TEST_UPDATE; else process.env.AVISANTE_TEST_UPDATE = was; srv.closeAllConnections(); srv.close(); }
});
