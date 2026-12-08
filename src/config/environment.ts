import { isCurrency, isDecimal } from '../common/validation.ts';

export function loadRates(raw: string): ReadonlyMap<string, string> {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('USD_RATES must be a JSON object');
  }

  const rates = new Map([['USD', '1']]);
  for (const [currency, rate] of Object.entries(value)) {
    if (!isCurrency(currency) || !isDecimal(rate) || !/[1-9]/.test(rate)) {
      throw new Error(`Invalid USD_RATES entry for ${currency}`);
    }
    if (currency === 'USD' && !/^0*1(?:\.0+)?$/.test(rate)) {
      throw new Error('USD must have a rate of 1');
    }
    rates.set(currency, rate);
  }
  return rates;
}

export const databaseUrl = () => process.env.DATABASE_URL ??
  'postgresql://tournament:tournament@localhost:5432/tournament';

export const rabbitUrl = () => process.env.RABBITMQ_URL ??
  'amqp://tournament:tournament@localhost:5672';

export const loadPort = () => {
  const port = Number(process.env.PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  return port;
};
