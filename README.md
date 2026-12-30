# FrameForge

A local-first browser editor with layered video, titles and separate audio tracks. Use desktop Chrome. No account, uploads, backend or application installation is needed.

## Edit a video

1. Open **FrameForge.html** in the parent folder with Chrome. The deployed website works the same way.
2. Drop a video directly on **Video 1**, or click **Import** and then click its thumbnail. Multiple clips play in sequence. The first clip sets the dimensions, capped at 1920 pixels on the long edge. The frame rate is rounded to a whole number up to 60. For a Short or Reel, click **Sequence** in the inspector first and set **Video shape** to **Vertical 9:16**. Then set **Framing** to **Fill** for each clip.
3. Press **Space** to preview. Seek on the ruler, or step with the arrow keys. Drag a clip edge to trim. For a precise trim, select a clip and enter source seconds in the inspector.
4. Place the playhead inside the selected clip and press **S** to split. **Backspace** or **Delete** closes the gap. The toolbar also duplicates and reorders clips. **Cmd/Ctrl Z** undoes edits, and **Cmd/Ctrl Shift Z** redoes them.
5. Click **Export**, select a supported format, name and bitrate, then **Start export**. After validation, click **Download video**. The preview speed has no effect on export. Track mute, solo, gain and visibility also apply to the export.

### Preview zoom and resizing

Use **Fit** or 25–400% in Preview to inspect the picture. Scroll to pan when zoomed in. This setting stays out of your export.

To edit the output, select a video, title, shape or picture and click **Resize** beside the zoom menu. Drag the layer to move it, drag a corner to resize it, or use the slider. The check mark hides the controls. Each drag takes one undo step. Handles appear while paused outside a transition. The slider also works when the corners are off screen.

### Color, Effects and SFX

* **Color** groups nine palettes into Warm, Cool and Graphic panels. On a video, click a palette and adjust Mix. It maps shadows through highlights onto the five colors and replaces the current color style. On titles and shapes, choose the text, fill, outline or box and click a swatch.
* **Effects → Video** offers Pixelate, RGB split, Film grain, Mirror and Soft focus with an adjustable amount. Choose one per clip. Combine it with a palette and a preset under **Effects → Filters**. Filter presets change the Inspector sliders and respect existing color points.
* **Effects → Transitions** offers ten transitions between touching clips on the same track. Pick the cut before or after the selection. New transitions last up to one second and can shorten clips. Adjust the length in the Inspector.
* **SFX** offers eight offline sounds. Play auditions a sound and **+** inserts it at the playhead. A free, unlocked audio track is used when available. Overlapping sounds can create another track. Use **Media → Import** for your own audio.

### Layers

Click **+** above the track names to add a video track. Higher tracks cover lower ones. Drag a clip to move it in time or to another track. It snaps to clip edges and the playhead. Hold **Alt** to place it freely. A clip never overwrites another clip on its track and lands in the nearest free space. For picture-in-picture, put a clip on Video 2 and set **Scale** and **Position** in the inspector.

Each track has buttons to hide, mute, solo and lock it. Set track gain in the inspector with no clip selected. **Shift+Delete** removes a clip and leaves a gap. Gaps are black and silent.

### Titles

Move the playhead and press **T**, or click **Title** in the timeline toolbar. Type the text in the inspector and set its start, duration, font, size, colour, alignment, position and animations. Press Enter in the text for a new line. Long lines wrap. Drag a title to move it, or drag its edges to change its length. To show two titles at once, click the **T** above the track names to add another title track.

### Music and voice

Import an audio file like a video. Click it to add it at the playhead, or drag it to an audio track. Drag its edges to trim. Select it to set fades in the inspector. With nothing selected, the inspector sets the gain of each track. The note button above the track names adds another audio track, so music and voice can overlap.

### Quotes

Click the quote marks in the timeline toolbar, search by word, author or topic, and click a quote to add it as a title. This needs an internet connection. Edit the text, font and position in the inspector. For Bengali text, choose the font **Hind Siliguri**.

### Import subtitles

Click **Subtitles** in the timeline toolbar and choose **Import subtitle file**. You can also use **Media → Import** or drop an `.srt` or `.vtt` file on the media panel or timeline. This works offline, including on silent video.

FrameForge adds editable titles at the file’s timestamps, measured from the start of the timeline and rounded to the nearest frame. Overlapping captions use separate title tracks. Select a caption to edit its text, timing or style. **Cmd/Ctrl Z** undoes the whole file. The project saves the titles, so you can reopen it without the original subtitle file.

Use UTF-8 or UTF-16 with a byte order mark, up to 5 MB per file. Text and line breaks are imported with FrameForge’s subtitle style. Visible captions are burned into the exported video. Hide the track to export without them.

### Automatic subtitles

Click the captions button in the timeline toolbar, choose the spoken language and the track with the voice, and click **Create subtitles**. The first time, this downloads a speech model (110 MB for English, 1.1 GB for Bengali). Recognition runs on your computer and the sound is not uploaded. Check the text before you publish it. To restyle all subtitles, change one and click **Use this style on the whole track**.

### Speed and volume

Select a video or audio clip and use **Speed and volume** in the Inspector. Speed goes from 25 to 800 percent and voices keep their pitch. Volume goes from 0 to 200 percent and applies to that clip only.

* **Gradual speed** changes the speed smoothly inside the clip: slow to fast, fast to slow, or slow or fast in the middle. It goes from half to double speed.
* **Play backwards** reverses the clip and its sound.
* **Remove noise** turns down steady noise such as a fan or hiss.
* **Volume at playhead** changes the volume inside a clip. Add a volume point, move the playhead and set another volume.

These tools, except the volume points, make a new file in the media panel. The original stays, and Undo brings it back.

### Keyframes, transitions and blending

Select a clip and set **Movement** to **Keyframes**. Move the playhead, change a value, and the editor adds a keyframe there. Diamonds on the clip show the keyframes. **Speed to next** sets how the movement starts and stops. To change a transition, add a cross-dissolve, select the second clip and choose another **Transition**. **Blend mode** mixes a clip with the tracks below it.

The **Graph** shows one value of the keyframes as a curve. Drag a point to change its time and value, or double-click to add one. Volume points have the same graph.

To change colors over time, click **Add color point** under **Color**, move the playhead and change a color.

### Silent parts, music and voice

**Cut silent parts** in the timeline toolbar finds pauses and removes them from the video, titles and voice in one step. Choose the voice track if music on another track should keep playing. **Lower music under speech** makes a music track quieter while somebody speaks. In **Speed and volume**, **Clearer voice** reduces rumble and lifts speech, and **Set a good volume** brings a clip to a normal level.

### Shapes, stickers, pictures and masks

The shapes button in the timeline toolbar adds shapes, emoji and your own pictures or logo. They sit on title tracks, so they have the same animations and keyframes as titles. You can also import PNG, JPG and WebP files. Select a video clip and choose a **Mask shape** to show only a part of it.

### Video tools

Select a video clip and use **Video tools** in the Inspector. The first three make a new file in the library and use it on the timeline. **Undo** brings the original back.

* **Remove background** keeps people and makes the rest transparent. Put another video on a track below. The first time, this downloads about 50 MB. The video is not uploaded.
* **Steady the shot** reduces camera shake and enlarges the picture by 12 percent.
* **Freeze this frame** holds the picture at the playhead for 2 seconds. Drag its edge for up to 10 seconds.
* **Make a light copy** helps when a large video does not play smoothly. Export still uses the original.

To make a title, shape or sticker move with something in the video, select it, click **Follow an object** and click the object.

### Tablets

Swipe the timeline to scroll it. Tap a clip to select it, then drag it to move it or drag its edges to trim. Phones are not supported.

### Shortcuts and commands

**Cmd/Ctrl K** finds any command by name. The keyboard icon lists the shortcuts. Click one to change it.

### Color, movement and text style

Select a video clip and choose a **Filter** under Color, or move the sliders. **Color style** adds one of the included styles or an imported `.cube` LUT. The chart icon above the preview shows color scopes. **Use on all video clips** gives the whole video one look. **Movement** adds a slow zoom or pan to a clip or a title. For titles, **Readability** adds a shadow, an outline or a background box, and the **Word by word** entrance reveals the text one word at a time.

### Cross-dissolve

Select a clip that touches another clip on its track and click the overlapping circles in the timeline toolbar. The clips blend for one second, and so does their sound. Change the length under **Transition in** in the inspector, or set it to 0 to remove it. If a clip has no unused footage at the cut, it is shortened to make room.

The magnet menu sets how strongly dragged clips snap.

The keyboard icon lists shortcuts and browser API availability. The two panel buttons hide or reveal the side panels. Drag the horizontal divider to resize the timeline.

## Save and restore

The editor autosaves metadata after changes. **Cmd/Ctrl S** saves immediately. The folder button opens saved projects or imports a project JSON file. The file-download icon exports metadata and edit decisions. Keep the original videos with the JSON backup. Reconnect unavailable media by clicking the missing asset in the library.

Projects from the first version open normally and convert on their first save. An older copy of the editor cannot open a converted project.

Local copies live in browser storage, which can be cleared or evicted. A different browser profile, the local HTML file and a hosted URL can have different storage. When moving between them, use a JSON backup and the original media. Avoid simultaneous edits to the same project in two tabs. To delete a local project, switch to a different project and use the trash button in Open project. Confirm the project and unused media deletion. Clearing browser site data removes all local projects for that site.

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
| `npm run test:e2e` | 20 Playwright suites in installed Chrome, listed in `e2e/all.mjs`, with independently decoded exports. Run a full build first |
| `npm run test:browser-page` | Generate an isolated test page in .test-results after a full build |
| `npm run test:outputs` | Compare the saved verification files with the programmatically generated source |

The two end-to-end paths and file checks use FFmpeg and FFprobe on the developer machine for generating and inspecting the test footage. Editor users do not need these tools. For the isolated check, open **.test-results/workflow.html** in Chrome. The page downloads its own generated MP4. Append **?webm** to validate both encoders and download the VP9 output. The test page uses its own browser database. Never use the test page for personal projects.

## Hosting and configuration

The optional build variable **VITE_APP_NAME** sets the visible brand and document title. No other variables or secrets are required. Vite variables are public. The Vercel configuration sets security headers, worker access, isolated origins, WebAssembly MIME type and cache policy for hashed assets. There is one route at the site root. Publish only **dist/**. Deployment has not been tested on a remote host.

FrameForge is available under the [MIT license](LICENSE). The libraries and fonts in it keep their own licenses. Runtime notices and source links are in [third-party notices](public/third-party-notices.txt). Review redistribution and codec licensing before commercial distribution. See [architecture](ARCHITECTURE.md), [verification](docs/verification/README.md) and [progress](PROGRESS.md) for tradeoffs, test boundaries and next steps.
