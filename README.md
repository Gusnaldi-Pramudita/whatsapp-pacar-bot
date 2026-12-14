# WhatsApp Pacar Auto-Reply Bot (Baileys + Gemini AI)

Bot WhatsApp otomatis untuk membalas chat pacar dengan gaya bahasa yang natural menggunakan **Baileys** (WhatsApp Web) dan **Gemini AI** (via Vercel AI SDK).

## Fitur Utama
- **Whitelist Khusus (`PARTNER_NUMBERS`)**: Hanya membalas nomor pacar yang didaftarkan. Grup dan chat orang lain diabaikan.
- **Persona & Memori Konteks**: Mengingat hingga 20 pesan terakhir (termasuk balasan manual kamu dari HP) supaya percakapan tetap nyambung.
- **Debounce Chat**: Menunggu beberapa detik (`DEBOUNCE_MS`) jika pacar mengirim beberapa chat pendek berturut-turut, lalu membalas sekaligus.
- **Indikator Mengetik**: Menampilkan status *sedang mengetik...* sebelum mengirim balasan.
- **Kontrol Cepat via WhatsApp**: Kirim pesan ke nomor sendiri (*Message Yourself*):
  - `!bot off` — jeda auto-reply sementara
  - `!bot on` — aktifkan kembali auto-reply
  - `!bot reset` — hapus memori percakapan AI
- **Halaman QR Web (`/qr`)**: Memudahkan scan QR saat bot dijalankan di cloud/server tanpa akses terminal.

## Persiapan Lokal
1. Salin `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
2. Isi `GOOGLE_GENERATIVE_AI_API_KEY` (dapatkan gratis dari [Google AI Studio](https://aistudio.google.com/apikey)), `PARTNER_NUMBERS` (contoh `6281234567890`), dan sesuaikan `BOT_PERSONA`.
3. Install dependensi dan jalankan:
   ```bash
   npm install
   npm run dev
   ```
4. Scan QR code yang muncul di terminal (atau buka `http://localhost:3000/qr?token=rahasia123`) menggunakan WhatsApp -> **Perangkat Tertaut**.

## Catatan Penting Deploy ke Cloud
Karena **Baileys (WhatsApp Web)** membutuhkan koneksi WebSocket yang aktif terus-menerus 24/7 dan menyimpan sesi login di folder `auth_info/`, bot ini **tidak bisa** dijalankan di *Vercel Serverless Functions* biasa (yang bersifat stateless dan mati setelah request selesai).

Gunakan platform cloud yang mendukung **container / proses persistent + volume**:
- **Railway / Render / Fly.io / VPS**:
  1. Deploy menggunakan `Dockerfile` yang sudah tersedia.
  2. Pasang **Persistent Volume** ke `/app/auth_info` (dan set `AUTH_DIR=/app/auth_info`) agar sesi WhatsApp tidak hilang saat redeploy/restart.
  3. Set semua environment variable dari `.env.example`.
  4. Buka `https://<domain-kamu>/qr?token=<ADMIN_TOKEN>` di browser untuk scan QR pertama kali.

*(Jika suatu saat ingin benar-benar berjalan 100% di Vercel Serverless tanpa server persistent, arsitekturnya harus diganti ke **Meta WhatsApp Cloud API** resmi yang berbasis HTTP webhook.)*
