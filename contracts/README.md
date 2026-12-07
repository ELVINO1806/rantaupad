# RantauPad NFT Contracts

Kontrak buat pasar NFT parodi OpenSea di RantauPad v3.0 (GIWA Sepolia,
chainId 91342). Siapa pun bisa mengajukan koleksi NFT-nya sendiri lewat satu
transaksi `createCollection`, koleksinya langsung tercatat di factory dan
(baca dari website) tayang di pasar buat di-mint publik.

## File

| File | Isi |
|---|---|
| `RantauCollection.sol` | Satu koleksi NFT (ERC-721 minimal, ditulis sendiri). |
| `RantauFactory.sol` | Factory: deploy + daftar semua koleksi. |
| `remix/RantauCollection.sol` | Salinan standalone siap tempel ke Remix. |
| `remix/RantauFactory.sol` | File flattened (Collection + Factory) siap tempel ke Remix — deploy dari file ini. |
| `remix/DEPLOY-GUIDE.md` | Langkah deploy persis buat operator (user, dari wallet utamanya). |

## Desain

### RantauCollection
- ERC-721 ditulis tangan, tanpa dependensi eksternal (satu-satunya interface
  pendamping adalah `IERC721Receiver` di file yang sama). Mendukung ERC-165,
  ERC-721 dan ERC-721-Metadata (`supportsInterface` 0x01ffc9a7 / 0x80ac58cd /
  0x5b5e139f), termasuk `safeTransferFrom` dengan cek receiver.
- Constructor: `(name, symbol, collectionMetadataURI, maxSupply, mintPrice, creator)`.
  `maxSupply` dan `mintPrice` immutable; `creator` immutable.
- `mint()` payable: menuntut `msg.value == mintPrice` persis (0 = gratis),
  menuntut `totalMinted < maxSupply`, token id mulai dari 1, event `Mint`.
  Tidak ada callback eksternal saat mint (plain mint, bukan safe-mint) —
  semua perubahan state selesai sebelum event, pola checks-effects-interactions.
- `withdraw()`: hanya `creator`, menarik seluruh saldo kontrak (hasil mint
  berbayar) ke creator.
- Getter publik: `name`, `symbol`, `collectionMetadataURI`, `maxSupply`,
  `mintPrice`, `creator`, `totalMinted`, plus fungsi ERC-721 standar.

### RantauFactory
- `createCollection(name, symbol, collectionMetadataURI, maxSupply, mintPrice)`
  men-deploy `RantauCollection` baru dengan `msg.sender` sebagai creator,
  menambahkannya ke daftar, dan memancarkan
  `CollectionCreated(address collection, address creator, string name)`.
- `getCollections()` mengembalikan semua alamat koleksi; `collectionCount()`
  jumlahnya. Website membaca dua ini buat membangun grid pasar.
- **Factory tidak punya owner dan tidak ada fungsi privileged apa pun** —
  tidak bisa di-pause, di-upgrade, atau disensor siapa pun sesudah deploy.

## Keputusan yang disengaja (jujur)

1. **Metadata tunggal per koleksi.** `tokenURI(tokenId)` mengembalikan URL
   JSON metadata koleksi yang sama buat semua token (name / description /
   image koleksi). Tidak ada gambar per token di v1 — lebih sederhana,
   tidak butuh hosting per token, dan cukup buat pasar testnet.
2. **Tanpa royalti on-chain.** Tidak ada ERC-2981. Hasil mint berbayar 100%
   ke creator lewat `withdraw()`.
3. **Factory tanpa privilege.** Konsekuensinya koleksi spam bisa masuk —
   diterima, sama seperti banjir token bot di factory Ammora; obatnya di
   lapisan website (pin koleksi sendiri paling atas), bukan di kontrak.
4. **Deploy oleh user sendiri** lewat Remix dari wallet utamanya, supaya
   identitas creator on-chain konsisten dengan RANTAU. Panduan:
   `remix/DEPLOY-GUIDE.md`.

## Hasil kompilasi lokal (Fase 1, 7 Des 2026)

- Tool: solc-js (npm `solc`) **0.8.26+commit.8a97fa7a**, optimizer 200 runs,
  target pragma `^0.8.24`.
- `RantauCollection.sol` → **OK**, 0 error, 0 warning. Bytecode 5.679 byte, 26 entri ABI.
- `RantauFactory.sol` → **OK**, 0 error, 0 warning. Bytecode 6.820 byte, 4 entri ABI.
- File Remix flattened di `remix/` juga dikompilasi ulang terpisah: **OK**,
  0 error di kedua file.
- Belum ada deploy on-chain di fase ini (deploy adalah fase terpisah lewat
  Chrome user — lihat DEPLOY-GUIDE).
