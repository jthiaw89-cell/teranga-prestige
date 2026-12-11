import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Point d'entrée Node.js pour Hostinger (LiteSpeed lsnode.js), PlanetHoster & CLI Node
// IMPORTANT : Aucun `await` au niveau racine afin que `require('./server.js')` fonctionne sous Node 22.
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compiledEntry = path.join(__dirname, 'dist-server', 'index.mjs');
const require = createRequire(import.meta.url);

async function startAsyncFallback(useCompiled) {
  if (useCompiled) {
    await import('./dist-server/index.mjs');
    return;
  }
  await import('tsx/esm');
  await import('./server/index.ts');
}

try {
  if (fs.existsSync(compiledEntry)) {
    try {
      require('./dist-server/index.mjs');
    } catch (err) {
      if (err && typeof err === 'object' && err.code === 'ERR_REQUIRE_ASYNC_MODULE') {
        void startAsyncFallback(true).catch((asyncErr) => {
          console.error('[server.js] Échec critique au démarrage asynchrone:', asyncErr);
          process.exit(1);
        });
      } else {
        throw err;
      }
    }
  } else {
    void startAsyncFallback(false).catch((asyncErr) => {
      console.error('[server.js] Échec critique au démarrage TSX:', asyncErr);
      process.exit(1);
    });
  }
} catch (err) {
  console.error('[server.js] Échec critique au démarrage:', err);
  process.exit(1);
}
