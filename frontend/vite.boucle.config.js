// La page des liens « Envoyer à un ami » (`boucle.html`) : elle vit sur le site,
// pas dans l'app. Lancé par Wrangler à chaque mise en ligne (`cloudflare/wrangler.toml`).
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  // `mapStyles.js` écrirait la clé Mapbox d'un `.env` dans cette page publique, qui n'en a pas besoin.
  define: { 'import.meta.env.VITE_MAPBOX_TOKEN': 'undefined' },
  build: {
    outDir: '../cloudflare/public',
    // Le reste du site est à côté.
    emptyOutDir: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: 'boucle.html',
      // Des noms fixes : rien ne s'empile d'une mise en ligne à l'autre.
      output: { entryFileNames: 'boucle/page.js', chunkFileNames: 'boucle/[name].js', assetFileNames: 'boucle/[name][extname]' },
    },
  },
})
