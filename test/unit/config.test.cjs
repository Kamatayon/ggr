const assert = require('node:assert/strict');
const test = require('node:test');
const { loadRates } = require('../../src/config/environment.ts');

test('USD defaults to a rate of one', () => {
  const rates = loadRates('{}');
  assert.equal(rates.size, 1);
  assert.equal(rates.get('USD'), '1');
});

test('configured rates preserve decimal precision and unknown currencies have no rate', () => {
  const rates = loadRates('{"EUR":"1.100000000001","GBP":"1.25"}');
  assert.equal(rates.get('EUR'), '1.100000000001');
  assert.equal(rates.get('GBP'), '1.25');
  assert.equal(rates.get('JPY'), undefined);
});

test('USD can be configured explicitly with a decimal representation of one', () => {
  assert.equal(loadRates('{"USD":"1.00"}').get('USD'), '1.00');
  assert.throws(() => loadRates('{"USD":"1.01"}'), /USD must have a rate of 1/);
});

test('the rates configuration must be a JSON object', () => {
  assert.throws(() => loadRates('{'), SyntaxError);
  for (const raw of ['[]', 'null', '42', '"USD"']) {
    assert.throws(() => loadRates(raw), /USD_RATES must be a JSON object/);
  }
});

test('currency entries require an uppercase code and a positive decimal string', () => {
  for (const settings of [
    { eur: '1.1' },
    { US: '1.1' },
    { EUR: 1.1 },
    { EUR: '1e-2' },
    { EUR: '-0.01' },
    { EUR: '0.00' },
    { EUR: '0.0000000000001' },
  ]) {
    assert.throws(() => loadRates(JSON.stringify(settings)), /Invalid USD_RATES entry/);
  }
});
