import type { Channel } from 'amqplib';
import type { EventName } from './events';

export const BET_EXCHANGE = 'tournament.bets';
export const BET_QUEUE = 'tournament.bets.events';
export const DEAD_QUEUE = 'tournament.bets.dead';
const DEAD_EXCHANGE = 'tournament.bets.dlx';
const EVENT_NAMES: EventName[] = ['bet.settled', 'bet.rollback'];

export async function declareTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(BET_EXCHANGE, 'direct', { durable: true });
  await channel.assertExchange(DEAD_EXCHANGE, 'fanout', { durable: true });
  await channel.assertQueue(DEAD_QUEUE, { durable: true });
  await channel.bindQueue(DEAD_QUEUE, DEAD_EXCHANGE, '');
  await channel.assertQueue(BET_QUEUE, { durable: true, deadLetterExchange: DEAD_EXCHANGE });
  for (const name of EVENT_NAMES) {
    await channel.bindQueue(BET_QUEUE, BET_EXCHANGE, name);
  }
}
