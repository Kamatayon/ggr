import { isCurrency, isDecimal, isIdentifier } from '../common/validation.ts';

export type EventName = 'bet.settled' | 'bet.rollback';

export type BetEvent =
  | {
      type: 'bet.settled';
      betId: string;
      playerId: string;
      currency: string;
      winAmount: string;
      settledAt: string;
    }
  | { type: 'bet.rollback'; betId: string };

export class InvalidEvent extends Error {}

// PostgreSQL accepts numeric time zone offsets with an hour component up to 15.
const timestampPattern =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-5]):[0-5]\d)$/;

function decimalAmount(value: unknown, field: string): string {
  if (!isDecimal(value)) {
    throw new InvalidEvent(`${field} must be a non-negative decimal string`);
  }
  return value;
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim() !== value) return false;
  const match = timestampPattern.exec(value);
  if (!match || match[1].startsWith('0000')) return false;
  const midnight = Date.parse(`${match[1]}T00:00:00Z`);
  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === match[1];
}

export function parseEvent(type: string, body: string): BetEvent {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    throw new InvalidEvent('Message body must be valid JSON');
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidEvent('Message body must be a JSON object');
  }

  const { betId, playerId, currency, stake, winAmount, settledAt } = value as Record<string, unknown>;
  if (!isIdentifier(betId)) throw new InvalidEvent('Invalid betId');
  if (type === 'bet.rollback') return { type, betId };
  if (type !== 'bet.settled') throw new InvalidEvent('Unsupported event type');

  if (!isIdentifier(playerId)) throw new InvalidEvent('Invalid playerId');
  if (!isCurrency(currency)) throw new InvalidEvent('Invalid currency');
  if (!isTimestamp(settledAt)) throw new InvalidEvent('Invalid settledAt');
  decimalAmount(stake, 'stake');

  return { type, betId, playerId, currency, winAmount: decimalAmount(winAmount, 'winAmount'), settledAt };
}
