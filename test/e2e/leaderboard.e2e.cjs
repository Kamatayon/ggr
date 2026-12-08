const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { connect } = require('amqplib');
const { BetConsumerService } = require('../../dist/bets/bet-consumer.service.js');
const { BET_EXCHANGE, DEAD_QUEUE, declareTopology } = require('../../dist/bets/broker.js');
const { rabbitUrl } = require('../../dist/config/environment.js');

const api = process.env.API_URL ?? 'http://localhost:3000';
const prefix = randomUUID();

async function leaderboard(playerId) {
  const headers = playerId === undefined ? {} : { 'X-Player-Id': playerId };
  const response = await fetch(`${api}/leaderboard`, {
    headers,
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(response.status, 200);
  return response.json();
}

async function waitFor(read, predicate, message) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = await read();
    if (predicate(value)) return value;
    await delay(250);
  }
  assert.fail(message ?? 'Timed out waiting for the consumer to process events');
}

test('scoring, duplicate delivery, ranking, and rollback through RabbitMQ and HTTP', { timeout: 65000 }, async (t) => {
  const connection = await connect(rabbitUrl(), { timeout: 5000 });
  t.after(() => connection.close());
  const channel = await connection.createConfirmChannel();
  await declareTopology(channel);
  const ready = await waitFor(
    async () => {
      const response = await fetch(`${api}/health/ready`, { signal: AbortSignal.timeout(3000) });
      return { status: response.status, body: await response.json() };
    },
    (response) => response.status === 200,
    'Timed out waiting for the RabbitMQ subscription to become ready',
  );
  assert.deepEqual(ready.body, { status: 'ready' });

  const player = (id) => `${prefix}-${id}`;
  const betId = (id) => `${prefix}-bet-${id}`;
  const send = (name, data) => channel.publish(BET_EXCHANGE, name, Buffer.from(JSON.stringify(data)), {
    persistent: true,
    contentType: 'application/json',
  });
  const settle = (bet, id, winAmount, currency = 'USD', settledAt = '2026-12-08T10:00:00Z') => send('bet.settled', {
    betId: betId(bet),
    playerId: player(id),
    currency,
    stake: '3',
    winAmount,
    settledAt,
  });
  const rollback = (bet) => send('bet.rollback', { betId: betId(bet) });
  const initialDeadCount = (await channel.checkQueue(DEAD_QUEUE)).messageCount;

  for (let i = 0; i < 101; i++) {
    const id = String(i).padStart(3, '0');
    settle(id, id, '20');
  }
  settle('converted', 'fraction', '12.50', 'EUR');
  settle('extra', 'fraction', '1.01');
  settle('extra', 'fraction', '1000');
  rollback('early');
  rollback('early');
  settle('early', 'early', '1000');
  settle('zero', 'zero', '0');
  const invalidOffset = '2026-12-08T10:00:00+16:00';
  settle('invalid-offset', 'invalid-offset', '1000', 'USD', invalidOffset);
  settle('marker', 'marker', '0.01');
  await channel.waitForConfirms();

  const marker = await waitFor(
    () => leaderboard(player('marker')),
    (body) => body.player !== null,
    'The valid settlement after the invalid timestamp did not score',
  );
  assert.equal(marker.player.points, '0.01');

  const dead = await waitFor(
    () => channel.get(DEAD_QUEUE, { noAck: false }),
    (message) => message !== false,
    'The invalid timestamp did not reach the dead-letter queue',
  );
  const rejected = JSON.parse(dead.content.toString('utf8'));
  assert.equal(rejected.betId, betId('invalid-offset'));
  assert.equal(rejected.settledAt, invalidOffset);
  channel.ack(dead);
  assert.equal((await leaderboard(player('invalid-offset'))).player, null);

  settle('unsupported', 'unsupported', '1', 'ZZZ');
  await channel.waitForConfirms();
  const fraction = await leaderboard(player('fraction'));
  assert.deepEqual(fraction.player, { playerId: player('fraction'), points: '14.76', rank: 102 });
  assert.equal(fraction.top.length, 100);
  assert.deepEqual(fraction.top[0], { playerId: player('000'), points: '20', rank: 1 });
  assert.deepEqual(fraction.top[99], { playerId: player('099'), points: '20', rank: 1 });
  assert.deepEqual((await leaderboard(player('100'))).player, {
    playerId: player('100'), points: '20', rank: 1,
  });
  assert.equal((await leaderboard(player('early'))).player, null);
  assert.equal((await leaderboard(player('zero'))).player, null);
  assert.equal((await leaderboard()).player, null);
  await waitFor(() => channel.checkQueue(DEAD_QUEUE), (queue) => queue.messageCount > initialDeadCount);
  const invalidHeader = await fetch(`${api}/leaderboard`, { headers: { 'X-Player-Id': 'a,b' } });
  assert.equal(invalidHeader.status, 400);
  await invalidHeader.arrayBuffer();

  rollback('converted');
  rollback('converted');
  rollback('100');
  settle('converted', 'fraction', '123');
  settle('last', 'last', '0.001');
  await channel.waitForConfirms();

  await waitFor(() => leaderboard(player('last')), (body) => body.player !== null);
  assert.deepEqual((await leaderboard(player('fraction'))).player, {
    playerId: player('fraction'), points: '1.01', rank: 101,
  });
  assert.equal((await leaderboard(player('100'))).player, null);

  settle('exact', 'exact', '100000000000000.01');
  await channel.waitForConfirms();
  const exact = await waitFor(() => leaderboard(player('exact')), (body) => body.player !== null);
  assert.equal(exact.player.points, '100000000000000.01');
});

test('consumer recovers after RabbitMQ closes its channel', { timeout: 45000 }, async (t) => {
  const unexpectedDelivery = async () => { assert.fail('Expected an idle queue'); };
  const consumer = new BetConsumerService({ settle: unexpectedDelivery, rollback: unexpectedDelivery });
  t.after(() => consumer.beforeApplicationShutdown());
  consumer.onModuleInit();

  const firstChannel = await waitFor(() => consumer.subscription, Boolean);
  const closed = new Promise((resolve) => firstChannel.once('close', resolve));
  // A passive declaration of a missing queue closes this channel at the broker.
  await assert.rejects(firstChannel.checkQueue(`nonexistent-${randomUUID()}`), /NOT_FOUND/);
  await closed;
  assert.equal(consumer.isReady(), false);
  await waitFor(() => consumer.subscription, (channel) => channel && channel !== firstChannel);
  assert.equal(consumer.isReady(), true);
});
