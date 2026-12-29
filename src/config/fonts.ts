/**
 * The first group ships with the editor, so those titles look the same on every computer. Bundled faces have
 * their own family names, one per script, so an installed font with a similar name is never picked instead.
 * The second group is installed with common desktop systems and may differ between computers.
 */
export const fonts = {
  montserrat: {
    name: 'Montserrat',
    stack: '"FF Montserrat", "FF Montserrat Ext", sans-serif',
    weight: 700,
    bundled: true,
  },
  playfair: {
    name: 'Playfair',
    stack: '"FF Playfair", "FF Playfair Ext", serif',
    weight: 700,
    bundled: true,
  },
  anton: { name: 'Anton', stack: '"FF Anton", "FF Anton Ext", sans-serif', weight: 400, bundled: true },
  hind: {
    name: 'Hind Siliguri · বাংলা',
    stack: '"FF Hind Bengali", "FF Hind", "FF Hind Ext", sans-serif',
    weight: 700,
    bundled: true,
  },
  sans: {
    name: 'Helvetica / Arial',
    stack: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    weight: 700,
    bundled: false,
  },
  verdana: { name: 'Verdana', stack: 'Verdana, Geneva, sans-serif', weight: 400, bundled: false },
  trebuchet: {
    name: 'Trebuchet',
    stack: '"Trebuchet MS", "Lucida Grande", sans-serif',
    weight: 700,
    bundled: false,
  },
  impact: { name: 'Impact', stack: 'Impact, "Arial Narrow Bold", sans-serif', weight: 400, bundled: false },
  georgia: { name: 'Georgia', stack: 'Georgia, "Times New Roman", serif', weight: 400, bundled: false },
  times: { name: 'Times', stack: '"Times New Roman", Times, serif', weight: 400, bundled: false },
  courier: { name: 'Courier', stack: '"Courier New", Courier, monospace', weight: 700, bundled: false },
} as const
export type FontId = keyof typeof fonts
export const fontIds = Object.keys(fonts) as [FontId, ...FontId[]]
/** Font bytes, read once on the page and also handed to the export worker. */
export type FontFile = { family: string; weight: number; data: ArrayBuffer }
