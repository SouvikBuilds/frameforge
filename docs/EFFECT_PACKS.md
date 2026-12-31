# FrameForge effect packs

[Download the starter pack](FrameForge-Starter.ffpack.json) or use **Effects → Plugins → Free starter pack** in FrameForge. Choose **Import pack**, select the saved JSON file, then click an effect thumbnail with a video selected. The **Amount** slider blends the effect into the original shot.

To make a pack, copy this example into a plain text file called `channel-swap.ffpack.json`. It exchanges the red and blue channels and leaves green and alpha unchanged.

```json
{
  "format": "frameforge-effects-v1",
  "name": "Channel tools",
  "effects": [
    {
      "kind": "plugin",
      "name": "Swap red and blue",
      "strength": 1,
      "matrix": [
        0, 0, 1, 0,
        0, 1, 0, 0,
        1, 0, 0, 0
      ]
    }
  ]
}
```

## Design an effect

The renderer reads display RGB channels on a 0–1 scale. It applies an optional spatial filter, then a color transform, then blends with the original by `strength`. The clip’s color adjustments and LUT follow.

| Field | How it works |
| --- | --- |
| `matrix` | Twelve numbers in three rows of four. Each output channel is red times the first number plus green times the second plus blue times the third plus the fourth number. Rows produce red, green and blue in order. |
| `kernel` | Optional nine numbers in a 3×3 grid, read left to right from the top row. Each number weights one source pixel. The center is the current pixel. Edges repeat the nearest pixel. A kernel of `[0,-1,0,-1,5,-1,0,-1,0]` sharpens edges. |
| `strength` | A value from 0 to 1. Use 0.5 for an even mix. |
| `name` | Each effect needs a unique name in its pack, up to 40 characters. A pack name can have up to 48 characters. |

Use coefficients between −16 and 16. A pack can hold 1–24 effects and must fit in 128 KiB. Each browser library holds up to 32 packs. Give a revised pack a fresh name or remove the old one before importing. Existing clips retain their own copy of each applied effect.

The importer accepts only the fields in this format. It never executes code from a pack. Native Adobe plugins and scripts are unsupported. Use **Media → Import** for standard 3D `.cube` files.
