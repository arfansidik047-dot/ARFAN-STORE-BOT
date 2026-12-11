# ARFAN STORE BOT

## Instalasi di Termux
Pastikan Node.js versi 20 atau lebih baru.

```bash
pkg update && pkg upgrade -y
pkg install nodejs git -y
git clone https://github.com/arfansidik047-dot/ARFAN-STORE-BOT.git
cd ARFAN-STORE-BOT
npm install --allow-git=all
npm start
```

Jika `npm install` biasa menolak dengan error EALLOWGIT, gunakan `--allow-git=all` seperti di atas (file `.npmrc` di repo ini juga sudah mengaturnya).

Masukkan nomor WhatsApp bot dengan format angka internasional, misalnya 62812xxxxxxx. Hubungkan melalui WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon.

Menu hanya muncul ketika pelanggan mengirim pesan yang mengandung "kk mau beli nokos". Pilihan 1, 2, dan 3 adalah NOKOS 4K, NOKOS 7K, dan NOKOS 10K. Setiap pilihan diteruskan ke nomor admin (atur `ADMIN_NUMBER` di `index.js`).

Folder session berisi kredensial login pribadi dan tidak diunggah. Jangan bagikan folder itu.

Catatan: Bot ini hanya menampilkan menu dan mengonfirmasi pilihan; belum memproses pembayaran, stok, atau pengiriman nomor.
