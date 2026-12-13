# Spesa al Volo — regole per chi modifica il repository

App PWA a file unico: `index.html` (con `SAV_LOCAL = true`), `sw.js`, `manifest.webmanifest`, `lib/`, `icons/`, `ocr/`.
Questa è la versione ufficiale; la pagina su claude.ai è solo un archivio.

## Versione del service worker (obbligatorio)
- Dopo **ogni** modifica a `index.html`, `manifest.webmanifest`, `lib/` o `icons/`, esegui `npm run versione`
  e includi `sw.js` nello stesso commit. Se `VERSION` non cambia, i telefoni continuano a usare le copie vecchie.
- Le PR lo controllano (`node scripts/versione.js --check` nel workflow «Prove»); su `main` il workflow
  «Versione» lo corregge comunque da solo, ma non fare affidamento solo su quello.
- Se cambia qualcosa in `ocr/`: aumenta `OCR_VERSION` in `sw.js` **e** il nome `'sav-ocr-…'` in `index.html`
  (funzione `offlineState`). Un test fallisce se i due nomi non coincidono.

## Prove
- `npm test` prima di ogni commit (Node 18+, nessuna dipendenza). `test/estrai.js` prende le funzioni
  direttamente da `index.html`: le funzioni pure vanno dichiarate a livello dello script principale
  (`function nome(...)` o `const NOME = ...` a inizio riga) per poterle provare.

## Regole dell'app da non rompere
- Importi sempre in centesimi interi; mai float per i soldi.
- Testo nella pagina solo con `textContent` (niente `innerHTML` con dati).
- Salvataggi con `store.set`, che restituisce `false` se la memoria è piena e avvisa: non ignorarlo in flussi nuovi.
- Ogni dato che arriva da fuori (backup, Open Food Facts, OCR) va controllato prima dell'uso (vedi `cleanBackup`, `csvCell`).
- Se un testo parla di privacy, deve dire il vero su cosa esce dal telefono (oggi: posizione verso Overpass/OpenStreetMap, codici verso Open Food Facts).
