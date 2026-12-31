/** The host program as the app runs it: the same one as `npm run host`, told to close by message. */
import '../server/host';

const port = (process as unknown as { parentPort?: { on(event: 'message', then: () => void): void } }).parentPort;
// The host's own handler saves what the party has learned, then exits.
port?.on('message', () => process.emit('SIGTERM'));
