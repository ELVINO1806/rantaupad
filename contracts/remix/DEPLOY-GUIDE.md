# DEPLOY GUIDE — RantauPad NFT (Fase Deploy, lewat Chrome + Remix)

Dokumen ini buat operator browser (Sutan sendiri, dari wallet utamanya).
**Deploy dilakukan oleh Sutan dari wallet utama `0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2`**
supaya identitas creator kontrak sama dengan creator token RANTAU.
Tidak ada deploy dari VM/agent. Semua biaya adalah ETH testnet GIWA Sepolia ($0 uang asli).

Jaringan: **GIWA Sepolia, chainId 91342**, RPC `https://sepolia-rpc.giwa.io`,
explorer `https://sepolia-explorer.giwa.io`.

---

## Langkah 0 — Persiapan

1. Pastikan wallet utama terhubung ke GIWA Sepolia (RantauPad bisa menambahkannya:
   buka https://elvino1806.github.io/rantaupad/ lalu Connect Wallet, jaringan
   ditambahkan otomatis).
2. Pastikan ada ETH testnet buat gas (saldo terakhir diketahui ±0,0637 ETH — cukup
   buat deploy factory + 1 createCollection + beberapa mint).
3. Pastikan file metadata koleksi perdana sudah live sesudah website di-deploy ulang:
   `https://elvino1806.github.io/rantaupad/metadata/sailors.json`
   (file-nya sudah ada di repo `public/metadata/sailors.json`; dia ikut terbit
   pada deploy website fase berikutnya. Kalau belum live, TUNDA deploy —
   tokenURI akan menunjuk ke alamat itu.)

## Langkah 1 — Deploy RantauFactory dari Remix

1. Buka https://remix.ethereum.org
2. Di File Explorer, buat file baru bernama `RantauFactory.sol`.
3. Tempel SELURUH isi file repo `contracts/remix/RantauFactory.sol`
   (file flattened: sudah berisi RantauCollection + RantauFactory jadi satu).
4. Buka tab **Solidity Compiler**:
   - Compiler version: **0.8.26** (atau 0.8.24+ mana pun yang tersedia).
   - Centang **Enable optimization** (200 runs) — samakan dengan uji lokal.
   - Klik **Compile RantauFactory.sol**. Harus hijau tanpa error.
5. Buka tab **Deploy & Run Transactions**:
   - Environment: **Injected Provider** (wallet browser Sutan).
   - Pastikan account yang tampil adalah wallet utama `0xd486…f1a2`
     dan network-nya GIWA Sepolia (91342).
   - Di dropdown CONTRACT pilih **RantauFactory** (BUKAN RantauCollection).
   - RantauFactory **tidak punya argumen constructor** — langsung klik **Deploy**.
   - Konfirmasi di wallet. Tunggu status ok.
6. Catat alamat RantauFactory dari panel Deployed Contracts / explorer.
   **Alamat ini yang dibutuhkan fase website (Fase 2).**

Urutan wajib: **factory dulu, selalu.** Koleksi tidak di-deploy manual;
koleksi lahir lewat factory supaya tercatat di daftar pasar.

## Langkah 2 — Buat koleksi perdana "Rantau Sailors" lewat factory

Masih di Remix, dari kontrak RantauFactory yang sudah ter-deploy:

1. Panggil fungsi **createCollection** dengan argumen persis ini:
   - `name_`: `Rantau Sailors`
   - `symbol_`: `SAIL`
   - `collectionMetadataURI_`: `https://elvino1806.github.io/rantaupad/metadata/sailors.json`
   - `maxSupply_`: `1000`
   - `mintPrice_`: `0`
2. Klik **transact**, konfirmasi di wallet (ini transaksi kedua, tetap dari
   wallet utama — wallet utama tercatat on-chain sebagai creator koleksi).
3. Sesudah ok, panggil **collectionCount** → harus `1`, dan **getCollections**
   → elemen pertama adalah alamat kontrak Rantau Sailors.
   **Catat alamat koleksi itu juga buat Fase 2.**

Cek silang di explorer: alamat koleksi harus punya `name()` = "Rantau Sailors",
`creator()` = wallet utama, `maxSupply()` = 1000, `mintPrice()` = 0.

## Langkah 3 — Mint token #1

Dua jalur, pilih satu:

- **Jalur Remix (langsung, sebelum website Fase 2 jadi):** buka file
  `contracts/remix/RantauCollection.sol` (atau pakai file flattened yang sama),
  compile, lalu di Deploy & Run pilih **At Address** dan tempel alamat koleksi
  Rantau Sailors. Panggil **mint** (value 0, karena harga 0) → konfirmasi.
  Token #1 masuk ke wallet utama. Cek dengan **ownerOf(1)** dan **totalMinted**.
- **Jalur website (sesudah Fase 2 live):** buka halaman pasar NFT RantauPad,
  connect wallet utama, klik Mint di kartu Rantau Sailors. Hasilnya sama.

## Catatan jujur

- tokenURI semua token Rantau Sailors menunjuk ke SATU JSON yang sama
  (`metadata/sailors.json`) — gambar dan deskripsi koleksi, bukan per token.
  Ini keputusan desain v1 yang disengaja, tertulis juga di contracts/README.md.
- Mint berbayar di koleksi lain nanti: hasilnya menumpuk di kontrak koleksi
  dan hanya creator koleksi itu yang bisa menariknya lewat `withdraw()`.
- Factory tidak punya owner dan tidak bisa di-pause/diubah siapa pun,
  termasuk kita. Koleksi spam yang masuk lewat factory adalah konsekuensi
  yang sudah diterima (sama seperti banjir token bot di factory Ammora).

## Yang harus diserahkan balik sesudah deploy

1. Alamat RantauFactory.
2. Alamat koleksi Rantau Sailors.
3. Hash tx deploy factory + tx createCollection (+ tx mint #1 bila lewat Remix).
   Tiga hal ini jadi bahan Fase 2 (website) dan Proof section.
