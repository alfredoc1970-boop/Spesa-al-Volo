'use strict';
/* Estrae funzioni e costanti dallo script principale di index.html, senza aprire la pagina.
   L'app resta un file unico: qui si prende il testo di ogni dichiarazione e la si esegue in un contesto vm.
   La fine di una dichiarazione è la prima '}' (o ';') dopo la quale il testo si compila: regge regex e stringhe con graffe. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const SW = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

function compiles(src){ try{ new vm.Script(src); return true; }catch(e){ return false; } }

function declaration(name){
  const starts = [new RegExp('\\n(?:async )?function ' + name + '\\('), new RegExp('\\nconst ' + name + ' = ')];
  for(const re of starts){
    const m = re.exec(HTML);
    if(!m) continue;
    const from = m.index + 1, isFn = !m[0].includes('const ');
    const stop = isFn ? '}' : ';';
    for(let i = HTML.indexOf(stop, from); i !== -1 && i - from < 200000; i = HTML.indexOf(stop, i + 1)){
      const src = HTML.slice(from, i + 1);
      if(compiles(src)) return src;
    }
    throw new Error('Non riesco a delimitare ' + name);
  }
  throw new Error('Non trovo ' + name + ' in index.html');
}

/* carica i nomi indicati in un contesto nuovo; globals: variabili dell'app da simulare (es. cart, settings) */
function load(names, globals){
  const ctx = vm.createContext(Object.assign({ console }, globals || {}));
  const src = names.map(declaration).join('\n') + '\n;({' + names.join(',') + '})';
  return Object.assign(vm.runInContext(src, ctx), { ctx });
}

module.exports = { load, declaration, HTML, SW };
