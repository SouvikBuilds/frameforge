/** Five stops, from shadow to highlight. The same colors are available as individual swatches. */
export const palettes = [
  {
    group: 'Warm',
    id: 'ember',
    name: 'Ember',
    stops: ['#190e23', '#652438', '#ce4932', '#ff9951', '#ffe8ba'],
  },
  {
    group: 'Warm',
    id: 'sand',
    name: 'Sandstone',
    stops: ['#241610', '#674131', '#ad7352', '#e9b486', '#fff6db'],
  },
  {
    group: 'Warm',
    id: 'rose',
    name: 'Rosewater',
    stops: ['#311631', '#7e3658', '#cb6681', '#ffb3b3', '#fff4e9'],
  },
  {
    group: 'Cool',
    id: 'lagoon',
    name: 'Lagoon',
    stops: ['#04172e', '#064464', '#008587', '#58d1b6', '#efffd1'],
  },
  {
    group: 'Cool',
    id: 'arctic',
    name: 'Arctic',
    stops: ['#09132a', '#183d75', '#3478ba', '#87cbee', '#f4feff'],
  },
  { group: 'Cool', id: 'moss', name: 'Moss', stops: ['#0f211c', '#26493b', '#5b8651', '#b1c376', '#ffface'] },
  {
    group: 'Graphic',
    id: 'neon',
    name: 'Neon dusk',
    stops: ['#130d35', '#4925a0', '#b32acb', '#ff6299', '#ffd9a3'],
  },
  {
    group: 'Graphic',
    id: 'arcade',
    name: 'Arcade',
    stops: ['#100935', '#232884', '#0083bd', '#17e5d6', '#fffcac'],
  },
  {
    group: 'Graphic',
    id: 'ink',
    name: 'Ink',
    stops: ['#000000', '#282931', '#72757d', '#c4c7ce', '#ffffff'],
  },
  {
    group: 'Film',
    id: 'coast',
    name: 'Coastline',
    stops: ['#081529', '#1e5363', '#938976', '#eca967', '#fff2c9'],
  },
  {
    group: 'Film',
    id: 'print',
    name: 'Print',
    stops: ['#201e29', '#584344', '#a47760', '#dcb183', '#fff9e3'],
  },
  {
    group: 'Film',
    id: 'silver-screen',
    name: 'Silver screen',
    stops: ['#0c1016', '#313843', '#78838c', '#c8ccca', '#fffdf6'],
  },
  {
    group: 'Nature',
    id: 'cedar',
    name: 'Cedar',
    stops: ['#0b1613', '#274338', '#557d67', '#c1b178', '#fff2c4'],
  },
  {
    group: 'Nature',
    id: 'terracotta',
    name: 'Terracotta',
    stops: ['#261924', '#653634', '#b06542', '#e6ac7a', '#fff2d9'],
  },
  {
    group: 'Nature',
    id: 'tide',
    name: 'Tide pool',
    stops: ['#061e38', '#09566b', '#349f9a', '#a2d9b9', '#f8ffea'],
  },
  {
    group: 'Pastel',
    id: 'lilac',
    name: 'Lilac',
    stops: ['#292039', '#635579', '#a794c7', '#e6bed8', '#fff6ef'],
  },
  {
    group: 'Pastel',
    id: 'sorbet',
    name: 'Sorbet',
    stops: ['#442336', '#96526e', '#ec8982', '#ffcc9b', '#fff9da'],
  },
  {
    group: 'Pastel',
    id: 'sea-glass',
    name: 'Sea glass',
    stops: ['#142530', '#416575', '#7fa7ac', '#bfe3d4', '#fffbe5'],
  },
  {
    group: 'Duotone',
    id: 'cobalt',
    name: 'Cobalt',
    stops: ['#090430', '#191278', '#3448dc', '#8da4fa', '#fffbef'],
  },
  {
    group: 'Duotone',
    id: 'berry',
    name: 'Mulberry',
    stops: ['#210831', '#531341', '#9a2453', '#e88182', '#ffe3ca'],
  },
  {
    group: 'Duotone',
    id: 'saffron',
    name: 'Saffron',
    stops: ['#140f0d', '#452813', '#a76013', '#f4b420', '#fff4af'],
  },
] as const
export const paletteGroups = [...new Set(palettes.map((p) => p.group))]

/** An applied gradient embeds the five colors, so deleting the swatch set never changes a clip. */
export const gradientPattern = /^gradient:[0-9a-f]{30}$/
export const gradientId = (stops: readonly string[]) => 'gradient:' + stops.map((s) => s.slice(1)).join('')
export function gradientColors(id: string) {
  if (!gradientPattern.test(id)) return
  return Array.from({ length: 5 }, (_, i) => '#' + id.slice(9 + i * 6, 15 + i * 6))
}
export function gradientValues(id: string) {
  return gradientColors(id)?.flatMap((hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255))
}
