import { startHttpServer } from './server';
import { startWhatsAppBot } from './whatsapp';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection (ditangani agar bot tetap berjalan):', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception (ditangani agar bot tetap berjalan):', err);
});

async function main(): Promise<void> {
  startHttpServer();
  await startWhatsAppBot();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
