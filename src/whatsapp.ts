import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  proto,
  useMultiFileAuthState,
  WASocket,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import qrcodeTerminal from 'qrcode-terminal';
import QRCode from 'qrcode';
import { config } from './config';
import { clearHistory, generatePartnerReply, recordOwnMessage, seedHistoryMessage } from './ai';

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

interface PendingBuffer {
  messages: string[];
  timer: NodeJS.Timeout;
}

export const botState = {
  autoReplyEnabled: config.autoReplyEnabled,
  connectionStatus: 'initializing' as 'initializing' | 'qr' | 'connected' | 'disconnected',
  latestQrDataUrl: null as string | null,
};

let sock: WASocket | null = null;
const pendingBuffers = new Map<string, PendingBuffer>();
const botSentMessageIds = new Set<string>();
const allowedPartnerJids = new Set<string>(config.partnerJids);
const ownJids = new Set<string>();

function extractMessageText(msg: proto.IWebMessageInfo): string | null {
  const m = msg.message;
  if (!m) return null;
  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
  if (m.imageMessage?.caption) return `[Mengirim foto] ${m.imageMessage.caption}`;
  if (m.videoMessage?.caption) return `[Mengirim video] ${m.videoMessage.caption}`;
  if (m.imageMessage) return '[Mengirim foto]';
  if (m.audioMessage) return '[Mengirim voice note]';
  if (m.stickerMessage) return '[Mengirim stiker]';
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processBufferedMessages(jid: string): Promise<void> {
  const buffer = pendingBuffers.get(jid);
  if (!buffer || buffer.messages.length === 0) return;

  pendingBuffers.delete(jid);
  const combinedText = buffer.messages.join('\n');

  if (!sock || !botState.autoReplyEnabled) return;

  try {
    await sock.sendPresenceUpdate('composing', jid);
    const reply = await generatePartnerReply(jid, combinedText);
    if (!reply) {
      await sock.sendPresenceUpdate('paused', jid);
      return;
    }

    // Jeda natural proporsional dengan panjang balasan (maks 2.5 detik)
    const typingDelay = Math.min(2500, Math.max(800, reply.length * 25));
    await sleep(typingDelay);

    const sent = await sock.sendMessage(jid, { text: reply });
    if (sent?.key?.id) {
      botSentMessageIds.add(sent.key.id);
      if (botSentMessageIds.size > 500) {
        const first = botSentMessageIds.values().next().value;
        if (first) botSentMessageIds.delete(first);
      }
    }

    await sock.sendPresenceUpdate('paused', jid);
    logger.info({ jid, reply }, 'Balasan terkirim');
  } catch (err) {
    logger.error({ err, jid }, 'Gagal memproses atau mengirim balasan AI');
    await sock?.sendPresenceUpdate('paused', jid).catch(() => undefined);
  }
}

function enqueueIncomingMessage(jid: string, text: string): void {
  const existing = pendingBuffers.get(jid);
  if (existing) {
    clearTimeout(existing.timer);
    existing.messages.push(text);
    existing.timer = setTimeout(() => {
      void processBufferedMessages(jid);
    }, config.debounceMs);
  } else {
    const timer = setTimeout(() => {
      void processBufferedMessages(jid);
    }, config.debounceMs);
    pendingBuffers.set(jid, { messages: [text], timer });
  }
}

export async function startWhatsAppBot(): Promise<void> {
  if (config.partnerJids.size === 0) {
    logger.warn('PARTNER_NUMBERS kosong! Bot tidak akan membalas siapa pun sampai nomor diisi.');
  }

  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    browser: ['WhatsApp Bot', 'Chrome', '1.0.0'],
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      botState.connectionStatus = 'qr';
      botState.latestQrDataUrl = await QRCode.toDataURL(qr);
      logger.info('Scan QR code berikut di WhatsApp (Perangkat Tertaut):');
      qrcodeTerminal.generate(qr, { small: true });
    }

    if (connection === 'open') {
      botState.connectionStatus = 'connected';
      botState.latestQrDataUrl = null;
      logger.info('WhatsApp berhasil terhubung!');

      // Resolve LID untuk setiap nomor pacar & nomor sendiri (WhatsApp versi terbaru sering memakai @lid)
      try {
        const ownJid = sock?.user?.id ? `${sock.user.id.split(':')[0]}@s.whatsapp.net` : null;
        if (ownJid) ownJids.add(ownJid);
        const ownLidFromUser = (sock?.user as { lid?: string } | undefined)?.lid;
        if (ownLidFromUser) ownJids.add(ownLidFromUser);

        const numbers = Array.from(config.partnerJids);
        const toLookup = ownJid ? [...numbers, ownJid] : numbers;
        if (toLookup.length > 0 && sock) {
          const results = await sock.onWhatsApp(...toLookup);
          for (const res of results || []) {
            const isOwn = ownJid && res.jid === ownJid;
            if (isOwn) {
              if (typeof res.lid === 'string' && res.lid) ownJids.add(res.lid);
            } else {
              if (res.jid) allowedPartnerJids.add(res.jid);
              if (typeof res.lid === 'string' && res.lid) {
                allowedPartnerJids.add(res.lid);
              }
            }
          }
          logger.info(
            { allowedPartnerJids: Array.from(allowedPartnerJids), ownJids: Array.from(ownJids) },
            'Target JID pacar & self-chat aktif'
          );
        }
      } catch (err) {
        logger.warn({ err }, 'Gagal resolve LID pacar, tetap memakai nomor standar');
      }
    }

    if (connection === 'close') {
      botState.connectionStatus = 'disconnected';
      const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      logger.warn({ statusCode, shouldReconnect }, 'Koneksi WhatsApp terputus');
      if (shouldReconnect) {
        setTimeout(() => {
          void startWhatsAppBot();
        }, 3000);
      } else {
        logger.error('Sesi logout. Hapus folder auth_info lalu scan ulang QR.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      if (!jid || jid === 'status@broadcast' || jid.endsWith('@g.us')) continue;

      const text = extractMessageText(msg);
      logger.info(
        { type, jid, fromMe: msg.key.fromMe, pushName: msg.pushName, hasText: Boolean(text) },
        'Event messages.upsert diterima'
      );

      if (!text) continue;

      const msgId = msg.key.id;
      if (msgId && botSentMessageIds.has(msgId)) continue;

      // Simpan riwayat chat yang tersinkronisasi (type === 'append') agar AI bisa menyesuaikan gaya bahasa
      if (type === 'append') {
        if (allowedPartnerJids.has(jid)) {
          seedHistoryMessage(jid, msg.key.fromMe ? 'assistant' : 'user', text);
        }
        continue;
      }

      if (type !== 'notify') continue;

      // Perintah kontrol dari chat ke nomor sendiri (Self-chat)
      const isSelfChat = msg.key.fromMe && ownJids.has(jid);

      if (isSelfChat) {
        const cmd = text.trim().toLowerCase();
        if (cmd === '!bot on') {
          botState.autoReplyEnabled = true;
          await sock?.sendMessage(jid, { text: '✅ Auto-reply pacar AKTIF.' });
        } else if (cmd === '!bot off') {
          botState.autoReplyEnabled = false;
          await sock?.sendMessage(jid, { text: '⏸️ Auto-reply pacar DIJEDA.' });
        } else if (cmd === '!bot reset') {
          for (const partnerJid of allowedPartnerJids) {
            clearHistory(partnerJid);
          }
          await sock?.sendMessage(jid, { text: '🧹 Memori percakapan direset.' });
        }
        continue;
      }

      // Filter hanya nomor/LID pacar yang ada di whitelist
      if (!allowedPartnerJids.has(jid)) continue;

      // Jika kamu membalas manual dari HP, catat ke riwayat agar AI tetap nyambung
      if (msg.key.fromMe) {
        recordOwnMessage(jid, text);
        continue;
      }

      if (!botState.autoReplyEnabled) {
        logger.info({ jid }, 'Pesan masuk diabaikan karena auto-reply sedang dijeda');
        continue;
      }

      logger.info({ jid, text }, 'Pesan pacar masuk');
      enqueueIncomingMessage(jid, text);
    }
  });
}
