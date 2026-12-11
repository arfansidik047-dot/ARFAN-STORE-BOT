import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';
import readline from 'node:readline';

const BOT_NAME = 'ARFAN STORE';
const CUSTOM_PAIRING_CODE = 'ARFAN123';
const MENU_TRIGGER = 'kk mau beli nokos';
// Nomor admin penerima notifikasi pesanan (format 62..., tanpa +). Ganti jika perlu.
const ADMIN_NUMBER = '6285831449439';
const CHOICE_TTL_MS = 10 * 60 * 1000; // pilihan menu berlaku 10 menit
const RECONNECT_DELAY_MS = 5000;
const MAX_PAIRING_FAILURES = 8;

const LABELS = { '1': 'NOKOS 4K', '2': 'NOKOS 7K', '3': 'NOKOS 10K' };
const menu = Object.entries(LABELS).map(([n, label]) => `${n}. ${label}`).join('\n');

const awaitingChoice = new Map();
let pairingPhone = null;
let failedAttempts = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => {
    rl.close();
    resolve(answer);
  }));
}

async function notifyAdmin(sock, jid, pushName, label) {
  try {
    const number = jid.split('@')[0];
    const contact = jid.endsWith('@s.whatsapp.net') ? `wa.me/${number}` : `(ID WhatsApp: ${number})`;
    await sock.sendMessage(`${ADMIN_NUMBER}@s.whatsapp.net`, {
      text: `🛒 *Pesanan baru*\n\nPaket: *${label}*\nNama: ${pushName || 'Tanpa nama'}\nKontak: ${contact}`
    });
  } catch (error) {
    console.error('Gagal mengirim notifikasi ke admin:', error?.message || error);
  }
}

async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@g.us') || jid.endsWith('@newsletter')) return;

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
    return;
  }

  // Pilihan hanya diproses setelah menu dikirim dan belum kedaluwarsa.
  const askedAt = awaitingChoice.get(jid);
  if (!askedAt) return;
  if (Date.now() - askedAt > CHOICE_TTL_MS) {
    awaitingChoice.delete(jid);
    return;
  }
  if (!Object.hasOwn(LABELS, normalized)) return;

  awaitingChoice.delete(jid);
  const label = LABELS[normalized];
  await sock.sendMessage(jid, {
    text: `Kamu memilih *${label}*.\nAdmin ARFAN STORE akan membantu proses selanjutnya.`
  }, { quoted: msg });
  await notifyAdmin(sock, jid, msg.pushName, label);
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./session');

  if (!state.creds.registered && !pairingPhone) {
    const phone = (await ask('Masukkan nomor WhatsApp bot (contoh 62812xxxx, tanpa +): ')).trim().replace(/\D/g, '');
    if (!phone.startsWith('62')) {
      console.log('Gunakan nomor Indonesia dengan kode negara 62.');
      process.exit(1);
    }
    pairingPhone = phone;
  }

  // Versi WhatsApp bawaan Baileys bisa usang dan membuat koneksi ditolak.
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    console.log('Gagal mengambil versi WhatsApp terbaru, memakai versi bawaan.');
  }

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu(BOT_NAME),
    printQRInTerminal: false,
    markOnlineOnConnect: true,
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);

  let pairingRequested = false;
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    // Event qr muncul saat koneksi siap menerima pairing.
    if (qr && !state.creds.registered && pairingPhone && !pairingRequested) {
      pairingRequested = true;
      try {
        const code = await sock.requestPairingCode(pairingPhone, CUSTOM_PAIRING_CODE);
        console.log('\n================================');
        console.log('PAIRING CODE:', code);
        console.log('Buka WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon.');
        console.log('Masukkan kode di atas pada WhatsApp.');
        console.log('================================\n');
      } catch (error) {
        console.error('Gagal membuat pairing code:', error?.message || error);
      }
    }

    if (connection === 'open') {
      failedAttempts = 0;
      console.log('✅ ARFAN STORE BOT terhubung ke WhatsApp.');
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        console.log('Sesi keluar. Hapus folder session lalu jalankan ulang untuk pairing baru.');
        process.exit(0);
      }
      if (!state.creds.registered) {
        failedAttempts += 1;
        if (failedAttempts >= MAX_PAIRING_FAILURES) {
          console.log(`Pairing gagal ${failedAttempts} kali (kode terakhir: ${statusCode ?? 'tidak diketahui'}). Berhenti.`);
          process.exit(1);
        }
      }
      console.log(`Koneksi terputus (kode ${statusCode ?? 'tidak diketahui'}). Menghubungkan ulang...`);
      await sleep(RECONNECT_DELAY_MS);
      startBot().catch(console.error);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await handleMessage(sock, msg);
      } catch (error) {
        console.error('Gagal memproses pesan:', error?.message || error);
      }
    }
  });
}

startBot().catch((error) => {
  console.error('Bot gagal dijalankan:', error);
  process.exit(1);
});
