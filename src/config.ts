import dotenv from 'dotenv';

dotenv.config();

function parsePartnerJids(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  const jids = raw
    .split(',')
    .map((num) => num.replace(/\D/g, ''))
    .filter((num) => num.length >= 8)
    .map((num) => `${num}@s.whatsapp.net`);
  return new Set(jids);
}

export const config = {
  googleApiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'gemini-3.5-flash-lite',
  partnerJids: parsePartnerJids(process.env.PARTNER_NUMBERS),
  partnerName: process.env.PARTNER_NAME || 'Sayang',
  myName: process.env.MY_NAME || 'Aku',
  botPersona:
    process.env.BOT_PERSONA ||
    'Kamu adalah pacar yang perhatian, hangat, santai, dan natural. Balas chat dalam bahasa Indonesia sehari-hari (aku-kamu), singkat seperti chat WhatsApp biasa (1-3 kalimat), tidak kaku, dan jangan pernah mengaku sebagai AI atau bot.',
  debounceMs: Number(process.env.DEBOUNCE_MS || 3500),
  autoReplyEnabled: (process.env.AUTO_REPLY_ENABLED || 'true').toLowerCase() === 'true',
  port: Number(process.env.PORT || 3000),
  adminToken: process.env.ADMIN_TOKEN || '',
  authDir: process.env.AUTH_DIR || './auth_info',
  maxHistoryMessages: 40,
};
