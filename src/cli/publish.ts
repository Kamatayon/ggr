import { randomUUID } from 'node:crypto';
import { connect } from 'amqplib';
import { BET_EXCHANGE, declareTopology } from '../bets/broker';
import { rabbitUrl } from '../config/environment';
import { parseEvent } from '../bets/events';

async function publish(): Promise<void> {
  const [type, raw] = process.argv.slice(2);
  if (!type || !raw || process.argv.length !== 4) {
    console.error("Usage: npm run publish -- bet.settled|bet.rollback '<JSON>'");
    process.exitCode = 1;
    return;
  }

  const event = parseEvent(type, raw);
  const connection = await connect(rabbitUrl(), { timeout: 5000 });
  connection.on('error', (error: Error) => console.error(error.message));
  try {
    const channel = await connection.createConfirmChannel();
    channel.on('error', (error: Error) => console.error(error.message));
    await declareTopology(channel);
    const messageId = randomUUID();
    let returned = false;
    channel.on('return', () => { returned = true; });
    channel.publish(BET_EXCHANGE, event.type, Buffer.from(raw), {
      contentType: 'application/json',
      persistent: true,
      mandatory: true,
      messageId,
    });
    await channel.waitForConfirms();
    if (returned) throw new Error('RabbitMQ could not route the message');
    console.log(`Published ${event.type} for ${event.betId} (${messageId})`);
  } finally {
    await connection.close();
  }
}

publish().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
