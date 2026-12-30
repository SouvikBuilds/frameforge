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
] as const
