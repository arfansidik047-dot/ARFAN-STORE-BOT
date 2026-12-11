import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  Browsers
} from '@whiskeysockets/baileys';
import pino from 'pino';
import readline from 'node:readline';

const BOT_NAME = 'ARFAN STORE';
const CUSTOM_PAIRING_CODE = 'ARFAN123';
const MENU_TRIGGER = 'kk mau beli nokos';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (question) => new Promise((resolve) => rl.question(question, resolve));

const menu = [
  '1. NOKOS 4K',
  '2. NOKOS 7K',
  '3. NOKOS 10K'
].join('\n');

const awaitingChoice = new Map();

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./session');
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu(BOT_NAME),
    printQRInTerminal: false,
    markOnlineOnConnect: true,
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);

  if (!state.creds.registered) {
    const phone = (await ask('Masukkan nomor WhatsApp bot (contoh 62812xxxx, tanpa +): ')).trim().replace(/\D/g, '');
    if (!phone || !phone.startsWith('62')) {
      console.log('Gunakan nomor Indonesia dengan kode negara 62.');
      process.exit(1);
    }

    // Beri waktu koneksi terbentuk sebelum meminta pairing code.
    await new Promise((resolve) => setTimeout(resolve, 5000));
    try {
      const code = await sock.requestPairingCode(phone, CUSTOM_PAIRING_CODE);
      console.log('\n================================');
      console.log('PAIRING CODE:', code);
      console.log('Buka WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon.');
      console.log('Masukkan kode di atas pada WhatsApp.');
      console.log('================================\n');
    } catch (error) {
      console.error('Gagal membuat pairing code:', error?.message || error);
      console.log('Coba jalankan ulang dengan npm start.');
    }
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') console.log('✅ ARFAN STORE BOT terhubung ke WhatsApp.');
    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode !== DisconnectReason.loggedOut) {
        console.log('Koneksi terputus. Mencoba menghubungkan ulang...');
        startBot().catch(console.error);
      } else {
        console.log('Sesi keluar. Hapus folder session lalu jalankan ulang untuk pairing baru.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') continue;
      const jid = msg.key.remoteJid;
      const text = (
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.buttonsResponseMessage?.selectedDisplayText ||
        msg.message.listResponseMessage?.title ||
        ''
      ).trim();
      const normalized = text.toLowerCase().replace(/\s+/g, ' ');

      // Menu hanya dikirim jika pelanggan mengirim frasa pemicu.
      if (normalized.includes(MENU_TRIGGER)) {
        awaitingChoice.set(jid, Date.now());
        await sock.sendMessage(jid, {
          text: `🛍️ *${BOT_NAME}*\n\nSilakan pilih menu NOKOS:\n\n${menu}\n\nBalas dengan angka *1*, *2*, atau *3*.`
        }, { quoted: msg });
        continue;
      }

      // Pilihan diproses hanya setelah menu pernah dikirim ke chat tersebut.
      if (awaitingChoice.has(jid) && ['1', '2', '3'].includes(normalized)) {
        const labels = { '1': 'NOKOS 4K', '2': 'NOKOS 7K', '3': 'NOKOS 10K' };
        awaitingChoice.delete(jid);
        await sock.sendMessage(jid, {
          text: `Kamu memilih *${labels[normalized]}*.\nAdmin ARFAN STORE akan membantu proses selanjutnya.`
        }, { quoted: msg });
      }
    }
  });
}

startBot().catch((error) => {
  console.error('Bot gagal dijalankan:', error);
  process.exit(1);
});
