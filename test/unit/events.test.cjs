const assert = require('node:assert/strict');
const test = require('node:test');
const { InvalidEvent, parseEvent } = require('../../src/bets/events.ts');

const settled = {
  betId: 'bet-1',
  playerId: 'player-1',
  currency: 'EUR',
  stake: '5.00',
  winAmount: '12.75',
  settledAt: '2026-12-08T10:00:00.123456+07:00',
};

const parseSettlement = (overrides = {}) =>
  parseEvent('bet.settled', JSON.stringify({ ...settled, ...overrides }));

test('valid settlement returns the fields used to score the bet', () => {
  assert.deepEqual(parseSettlement(), {
    type: 'bet.settled',
    betId: settled.betId,
    playerId: settled.playerId,
    currency: settled.currency,
    winAmount: settled.winAmount,
    settledAt: settled.settledAt,
  });
});

test('monetary strings preserve all digits at the precision limit', () => {
  const winAmount = '123456789012345678901234.123456789012';
  assert.equal(parseSettlement({ winAmount }).winAmount, winAmount);
});

test('decimal strings accept zero and preserve fractional digits', () => {
  for (const winAmount of ['0', '0.000000000001', '100000000000000.01', '12.7500']) {
    assert.equal(parseSettlement({ winAmount }).winAmount, winAmount);
  }
});

test('both monetary fields reject JSON numbers', () => {
  for (const field of ['stake', 'winAmount']) {
    for (const value of [0, 12.75, 100000000000000.01]) {
      assert.throws(() => parseSettlement({ [field]: value }), {
        message: `${field} must be a non-negative decimal string`,
      });
    }
  }
});

test('settlement rejects missing required fields', () => {
  for (const field of Object.keys(settled)) {
    assert.throws(() => parseSettlement({ [field]: undefined }), InvalidEvent, field);
  }
});

test('settlement enforces identifier length and allowed characters', () => {
  const betId = 'a'.repeat(128);
  assert.equal(parseSettlement({ betId, playerId: 'player._:-1' }).betId, betId);

  for (const overrides of [
    { betId: 'a'.repeat(129) },
    { betId: 'bet-1\n' },
    { playerId: '' },
    { playerId: 'alice,bob' },
  ]) {
    assert.throws(() => parseSettlement(overrides), InvalidEvent);
  }
});

test('settlement requires a three-letter uppercase currency code', () => {
  for (const currency of ['eur', 'EU', 'EUR\n', 'US1', 978]) {
    assert.throws(() => parseSettlement({ currency }), /Invalid currency/);
  }
});

test('amount validation rejects negatives and excess precision', () => {
  for (const winAmount of ['-1', ' 0.01', '1e2', '0.0000000000001', '1'.repeat(25)]) {
    assert.throws(() => parseSettlement({ winAmount }), /winAmount must be a non-negative decimal string/);
  }
  assert.throws(() => parseSettlement({ stake: '-1' }), /stake must be a non-negative decimal string/);
});

test('settlement accepts a leap day and preserves the timestamp', () => {
  const settledAt = '2024-02-29T23:59:59.123456-05:00';
  assert.equal(parseSettlement({ settledAt }).settledAt, settledAt);
});

test('settlement rejects invalid dates, times, and missing time zones', () => {
  for (const settledAt of [
    '2026-02-29T10:00:00Z',
    '2026-04-31T10:00:00Z',
    '2026-12-08T24:00:00Z',
    '2026-12-08T10:00:00+25:00',
    '2026-12-08T10:00:00',
  ]) {
    assert.throws(() => parseSettlement({ settledAt }), /Invalid settledAt/);
  }
});

test('settlement applies the PostgreSQL offset limit in both directions', () => {
  for (const offset of ['+15:59', '-15:59']) {
    const settledAt = `2026-12-08T10:00:00${offset}`;
    assert.equal(parseSettlement({ settledAt }).settledAt, settledAt);
  }
  for (const offset of ['+16:00', '-16:00', '+23:59']) {
    const settledAt = `2026-12-08T10:00:00${offset}`;
    assert.throws(() => parseSettlement({ settledAt }), /Invalid settledAt/);
  }
});

test('rollback needs only a betId and also accepts the full settlement payload', () => {
  for (const payload of [{ betId: settled.betId }, settled]) {
    assert.deepEqual(parseEvent('bet.rollback', JSON.stringify(payload)), {
      type: 'bet.rollback',
      betId: settled.betId,
    });
  }
});

test('rollback rejects missing or invalid bet IDs', () => {
  for (const payload of [{}, { betId: 1 }, { betId: 'bet 1' }]) {
    assert.throws(() => parseEvent('bet.rollback', JSON.stringify(payload)), InvalidEvent);
  }
});

test('events reject malformed JSON, non-object bodies, and unknown routing keys', () => {
  assert.throws(() => parseEvent('bet.settled', 'bad json'), /must be valid JSON/);
  for (const body of ['null', '[]', '42', '"hello"']) {
    assert.throws(() => parseEvent('bet.settled', body), /must be a JSON object/);
  }
  assert.throws(() => parseEvent('bet.other', JSON.stringify(settled)), /Unsupported event type/);
});
