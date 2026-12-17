/**
 * Les logos de l'app, en une seule liste : l'ouverture (`Launch.jsx`), la page
 * « Apparence » et les icônes d'iOS (`scripts/make-icons.mjs`) la lisent toutes.
 *
 * Le premier est celui de Lacet, gratuit ; les autres viennent avec Lacet+.
 * `key` nomme aussi l'icône côté iOS (`Logo-<key>`) : la renommer ferait perdre
 * leur choix à ceux qui l'ont pris.
 */

// Le fond de l'écran de lancement d'iOS (`capacitor.config.json`) : l'ouverture
// en part, quel que soit le logo.
export const INK = '#0a0910'

export const LOGOS = [
  { key: 'nuit', label: 'Noir et bleu', mark: 'lacet', ink: INK, line: '#4c87ff' },
  { key: 'bleu', label: 'Bleu', mark: 'lacet', ink: '#1f5eff', line: '#fff' },
  { key: 'blanc', label: 'Noir et blanc', mark: 'lacet', ink: INK, line: '#fff' },
  { key: 'marine', label: 'Bleu nuit', mark: 'lacet', ink: '#10204f', line: '#8db4ff' },
  { key: 'creme', label: 'Crème', mark: 'lacet', ink: '#f3f1ea', line: '#1f5eff', text: INK },
  { key: 'foret', label: 'Forêt', mark: 'lacet', ink: '#0f4d37', line: '#c9f56a' },
  { key: 'vert', label: 'Vert', mark: 'lacet', ink: '#2ed38a', line: '#06281a', text: '#06281a' },
  { key: 'corail', label: 'Corail', mark: 'lacet', ink: '#ff5b3a', line: '#fff' },
  { key: 'soleil', label: 'Soleil', mark: 'lacet', ink: '#ffc42e', line: INK, text: INK },
  { key: 'framboise', label: 'Framboise', mark: 'lacet', ink: '#4a0f2a', line: '#ff86b0' },
  // Le premier logo de Lacet, gardé pour ceux qui l'ont connu.
  { key: 'boucle', label: 'La boucle', mark: 'boucle', ink: INK, line: '#4c87ff' },
  { key: 'boucle-bleue', label: 'Boucle bleue', mark: 'boucle', ink: '#1f5eff', line: '#fff' },
]
