# FrameForge

FrameForge is a local-first video editor for desktop Chrome. Edit video, layer titles, mix audio and export a finished file in your browser. No account or media upload is required.

**[Open the user guide](docs/USER_GUIDE.md)** · [Find a tool](docs/USER_GUIDE.md#find-a-tool) · [Keyboard shortcuts](docs/USER_GUIDE.md#keyboard-shortcuts) · [Troubleshooting](docs/USER_GUIDE.md#troubleshooting) · [Development](#development)

## Edit a video

1. Open the website or **FrameForge.html** in Chrome. Choose **New project**, give it a name and click **Create project**.
2. In the left panel, click **Media → Import** and click a video thumbnail to add it. You can also drop a file straight onto **Video 1**.
3. Click the clip **on the timeline**. Press `Space` to play or pause, then click the ruler to place the playhead. Drag an edge to trim, or press `S` inside the clip to split.
4. Use the right **Inspector** to adjust the selected clip. Click **Sequence** in that panel for the video shape, frame rate and track volumes.
5. Click **Export** at the top right. Check the resolution, format and bitrate, click **Start export**, then **Download video**.

**4K export.** Adding a 4K UHD clip first sets a new sequence to 3840 × 2160 or 2160 × 3840. For an existing HD sequence with 4K footage, choose **Export → Resolution → 4K UHD** to render from the original clips without changing the sequence.

## Where to find the tools

The two panel icons near the top-right search button are **Show media library** and **Show inspector**. Hover over a button to read its name. Scroll inside the Inspector to see settings below the fold.

| Task | Where to click |
| --- | --- |
| [Keyframes and the graph](docs/USER_GUIDE.md#keyframes-and-movement) | Select a visual clip → **Inspector → Movement → Keyframes**. The graph appears below **Speed to next**. |
| [Color palettes](docs/USER_GUIDE.md#color-palettes) | Left **Color** tab beside **Media**. Try **Create palette → From preview** to sample five colors. Select a video for **Mix**, or a title or shape for individual swatches. |
| [Filters, LUTs and color points](docs/USER_GUIDE.md#filters-and-color-points) | Left **Effects → Filters** for thumbnails. Right **Inspector → Color** for quarter-step sliders, exposure, tonal ranges and **Add color point**. |
| [Free effect packs](docs/EFFECT_PACKS.md) | Left **Effects → Plugins → Free starter pack**. Use **Import pack** to add the file. |
| [Edit slow motion](docs/USER_GUIDE.md#edit-a-velocity-curve) | **Inspector → Speed and volume → Velocity graph**. Set point speeds from 0.25× to 4×. |
| [Video effects and transitions](docs/USER_GUIDE.md#effects-and-transitions) | Left **Effects → Video** or **Transitions**. Transitions need two touching clips on the same track. |
| [Resize and crop](docs/USER_GUIDE.md#resize-and-frame-a-shot) | **Preview → Resize** changes the layer. **Fit** changes the view. For video, **Inspector → Transform** includes framing and crop. |
| [Vertical and square exports](docs/USER_GUIDE.md#set-the-shape-and-frame-rate) | Add your first shot, then choose **Inspector → Sequence → Video shape**. |
| [Trim by frames](docs/USER_GUIDE.md#trim-by-seconds-or-source-frames) | Select a video → **Inspector → Trim source**. Enter seconds or a source offset such as `13f` in supported builds. |
| [Tracks and layers](docs/USER_GUIDE.md#tracks-and-layers) | Add tracks above the track names. Use **Inspector → Mask** or **Blend** on an upper video. |
| [Titles, shapes, logos and tracking](docs/USER_GUIDE.md#titles-and-graphics) | Look above the ruler for **Title**, **Add a quote** and **Shapes and stickers**. Select an overlay to find **Follow an object** in the Inspector. |
| [Subtitles](docs/USER_GUIDE.md#subtitles) | Timeline toolbar → **Subtitles** → **Import subtitle file** or **Create subtitles**. |
| [Speed and video tools](docs/USER_GUIDE.md#speed-and-video-tools) | Select a clip → **Inspector → Speed and volume**. Scroll to **Video tools** for freeze, stabilization and background removal. |
| [Audio and sound effects](docs/USER_GUIDE.md#audio-and-sound-effects) | Open **SFX** and choose **Built-in** or **Import SFX**. Preview a sound and click **+** to place it at the playhead. |
| [Speech and music](docs/USER_GUIDE.md#speech-and-music) | Timeline toolbar → **Cut silent parts** or **Lower music under speech**. |

### Try a two-second zoom

Select a video longer than two seconds and place the playhead on its first frame. Choose **Inspector → Movement → Keyframes**. The first diamond appears automatically. Move forward two seconds, set **Key zoom** to 125% and press `Enter`. Click the first diamond and press `Space` to watch the zoom. [Edit the timing and curve](docs/USER_GUIDE.md#edit-the-graph).

### Try a color palette

Select the video, click **Color → Cool → Lagoon** on the left and reduce **Mix** to 30%. To match a title, select the title on the timeline, choose **Text** in the same panel and click a single Lagoon swatch. [Animate a color change](docs/USER_GUIDE.md#fade-from-color-to-black-and-white).

## Save and restore

FrameForge autosaves in the current browser. Press `Cmd/Ctrl + S` to save immediately. Use **Download project JSON** for an editable backup and keep the media files with it. Restore with **Open project → Open project JSON**. The website and portable file can have separate storage.

[Back up and relink media](docs/USER_GUIDE.md#save-and-restore) · [Export a finished MP4 or WebM](docs/USER_GUIDE.md#export-a-video)

## Development

Use Node 22.16+ on the 22.x line, Node 24 LTS or Node 26+. A fresh checkout needs npm registry access.

```sh
npm ci
npm run dev
```

Run commands from this directory. The static site build is **npm run build:web**. Serve **dist/** over HTTPS or localhost. The page preloads the media importer so the first local import works if the connection drops after page load. **npm run build** also creates a portable HTML file in the parent directory. The latter intentionally inlines its worker and styles. Vite warns about the size of that single bundle.

| Command | Checks |
| --- | --- |
| `npm run typecheck` | Strict TypeScript |
| `npm run lint` | Oxlint |
| `npm test` | Timeline, tracks, migration, history, mixer and layout unit tests |
| `npm run test:e2e` | 23 Playwright suites in installed Chrome, listed in `e2e/all.mjs`, with independently decoded exports. Run a full build first |
| `npm run test:browser-page` | Generate an isolated test page in .test-results after a full build |
| `npm run test:outputs` | Compare the saved verification files with the programmatically generated source |

The two end-to-end paths and file checks use FFmpeg and FFprobe on the developer machine for generating and inspecting the test footage. Editor users do not need these tools. For the isolated check, open **.test-results/workflow.html** in Chrome. The page downloads its own generated MP4. Append **?webm** to validate both encoders and download the VP9 output. The test page uses its own browser database. Never use the test page for personal projects.

## Hosting and configuration

The optional build variable **VITE_APP_NAME** sets the visible brand and document title. No other variables or secrets are required. Vite variables are public. The Vercel configuration sets security headers, worker access, isolated origins, WebAssembly MIME type and cache policy for hashed assets. There is one route at the site root. Publish only **dist/**.

FrameForge is available under the [MIT license](LICENSE). The libraries and fonts in it keep their own licenses. Runtime notices and source links are in [third-party notices](public/third-party-notices.txt). Review redistribution and codec licensing before commercial distribution. See [architecture](ARCHITECTURE.md), [verification](docs/verification/README.md) and [progress](PROGRESS.md) for tradeoffs, test boundaries and next steps.
