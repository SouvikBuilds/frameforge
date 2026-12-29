/**
 * Fonts installed with common desktop systems. Nothing is downloaded, and the export worker resolves the
 * same family as the preview. The rest of each stack is used where the first choice is not installed.
 */
export const fonts = {
  sans: { name: 'Helvetica / Arial', stack: '"Helvetica Neue", Helvetica, Arial, sans-serif', weight: 700 },
  verdana: { name: 'Verdana', stack: 'Verdana, Geneva, sans-serif', weight: 400 },
  trebuchet: { name: 'Trebuchet', stack: '"Trebuchet MS", "Lucida Grande", sans-serif', weight: 700 },
  impact: { name: 'Impact', stack: 'Impact, "Arial Narrow Bold", sans-serif', weight: 400 },
  georgia: { name: 'Georgia', stack: 'Georgia, "Times New Roman", serif', weight: 400 },
  times: { name: 'Times', stack: '"Times New Roman", Times, serif', weight: 400 },
  courier: { name: 'Courier', stack: '"Courier New", Courier, monospace', weight: 700 },
} as const
export type FontId = keyof typeof fonts
export const fontIds = Object.keys(fonts) as [FontId, ...FontId[]]
