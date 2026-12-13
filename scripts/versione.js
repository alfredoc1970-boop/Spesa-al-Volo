'use strict';
/* Calcola la versione dell'app dal contenuto dei suoi file e la scrive in sw.js (const VERSION).
   Stesso contenuto → stessa versione: se nulla è cambiato non tocca niente, quindi non può girare in tondo.
   Uso: node scripts/versione.js          → aggiorna sw.js se serve
        node scripts/versione.js --check  → esce con errore se sw.js non è aggiornato */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
// i file che il service worker tiene in cache SHELL (ocr/ ha una versione sua: OCR_VERSION)
const PARTS = ['index.html', 'manifest.webmanifest', 'lib', 'icons'];

function files(rel){
  const abs = path.join(ROOT, rel);
  if(!fs.existsSync(abs)) return [];
  if(fs.statSync(abs).isFile()) return [rel];
  return fs.readdirSync(abs).sort().flatMap(n => files(path.posix.join(rel, n)));
}

function appVersion(){
  const h = crypto.createHash('sha256');
  for(const f of PARTS.flatMap(files)){ h.update(f + '\0'); h.update(fs.readFileSync(path.join(ROOT, f))); h.update('\0'); }
  return h.digest('hex').slice(0, 12);
}

const SW = path.join(ROOT, 'sw.js');
const RE = /const VERSION = '([^']*)';/;

function run(argv){
  const sw = fs.readFileSync(SW, 'utf8');
  const m = sw.match(RE);
  if(!m) throw new Error("In sw.js manca la riga const VERSION = '...';");
  const want = appVersion();
  if(m[1] === want){ console.log('sw.js già aggiornato: VERSION = ' + want); return 0; }
  if(argv.includes('--check')){ console.error('sw.js non aggiornato: VERSION = ' + m[1] + ', dovrebbe essere ' + want + '. Esegui: npm run versione'); return 1; }
  fs.writeFileSync(SW, sw.replace(RE, "const VERSION = '" + want + "';"));
  console.log('sw.js aggiornato: VERSION ' + m[1] + ' → ' + want);
  return 0;
}

if(require.main === module) process.exitCode = run(process.argv.slice(2));
module.exports = { appVersion };
