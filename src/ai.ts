import { generateText, ModelMessage } from 'ai';
import { google } from '@ai-sdk/google';
import { config } from './config';

const chatHistories = new Map<string, ModelMessage[]>();

function getHistory(jid: string): ModelMessage[] {
  let history = chatHistories.get(jid);
  if (!history) {
    history = [];
    chatHistories.set(jid, history);
  }
  return history;
}

export function seedHistoryMessage(
  jid: string,
  role: 'user' | 'assistant',
  text: string
): void {
  const history = getHistory(jid);
  history.push({ role, content: text });
  if (history.length > config.maxHistoryMessages) {
    history.splice(0, history.length - config.maxHistoryMessages);
  }
}

export function recordOwnMessage(jid: string, text: string): void {
  seedHistoryMessage(jid, 'assistant', text);
}

export function clearHistory(jid: string): void {
  chatHistories.delete(jid);
}

export async function generatePartnerReply(jid: string, incomingText: string): Promise<string> {
  if (!config.googleApiKey) {
    throw new Error('GOOGLE_GENERATIVE_AI_API_KEY belum diisi di environment variables.');
  }

  const history = getHistory(jid);
  history.push({ role: 'user', content: incomingText });

  if (history.length > config.maxHistoryMessages) {
    history.splice(0, history.length - config.maxHistoryMessages);
  }

  const now = new Date().toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

  const systemPrompt = [
    config.botPersona,
    `Nama pacarmu: ${config.partnerName}.`,
    `Waktu saat ini (WIB): ${now}.`,
    'Perhatikan riwayat chat sebelumnya dari role assistant (itu gaya chat asli aku). Tiru gaya bahasa, panjang kalimat, singkatan, dan cara aku merespons pacarku supaya konsisten dan normal.',
    'Balas langsung isi pesannya saja tanpa tanda kutip atau awalan nama.',
  ].join('\n');

  const { text } = await generateText({
    model: google(config.aiModel),
    system: systemPrompt,
    messages: history,
    temperature: 0.8,
    maxOutputTokens: 250,
  });

  const reply = text.trim();
  if (reply) {
    history.push({ role: 'assistant', content: reply });
  }
  return reply;
}
