import express, { NextFunction, Request, Response } from 'express';
import { config } from './config';
import { botState } from './whatsapp';

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!config.adminToken) {
    next();
    return;
  }
  const token = req.query.token || req.headers['x-admin-token'];
  if (token !== config.adminToken) {
    res.status(401).json({ error: 'Unauthorized: invalid or missing ADMIN_TOKEN' });
    return;
  }
  next();
}

export function startHttpServer(): void {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      whatsapp: botState.connectionStatus,
      autoReplyEnabled: botState.autoReplyEnabled,
      partnerCount: config.partnerJids.size,
    });
  });

  app.get('/qr', requireAdmin, (_req, res) => {
    if (botState.connectionStatus === 'connected') {
      res.send('<h2>WhatsApp sudah terhubung!</h2>');
      return;
    }
    if (!botState.latestQrDataUrl) {
      res.send('<h2>QR code belum siap. Refresh beberapa detik lagi...</h2>');
      return;
    }
    res.send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Scan QR WhatsApp Bot</title>
          <meta http-equiv="refresh" content="15" />
          <style>
            body { font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; }
            img { background: white; padding: 16px; border-radius: 12px; }
          </style>
        </head>
        <body>
          <h2>Scan QR dengan WhatsApp (Perangkat Tertaut)</h2>
          <img src="${botState.latestQrDataUrl}" alt="WhatsApp QR Code" />
          <p>Halaman otomatis refresh setiap 15 detik.</p>
        </body>
      </html>
    `);
  });

  app.post('/toggle', requireAdmin, (req, res) => {
    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !botState.autoReplyEnabled;
    botState.autoReplyEnabled = enabled;
    res.json({ autoReplyEnabled: botState.autoReplyEnabled });
  });

  app.listen(config.port, () => {
    console.log(`HTTP server berjalan di port ${config.port}`);
  });
}
