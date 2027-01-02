# FrameForge progress

## Phase 0 · Foundation

New folder. No existing project was changed. The plan and module boundaries are recorded in ARCHITECTURE.md. Local npm registry access and listening sockets are restricted in the build shell. Core dependencies are staged from local caches and public npm release archives. Browser testing and schema checks are pending.

### Phase 0 checkpoint

* Created AGENTS.md, ARCHITECTURE.md, PROGRESS.md, Vite and TypeScript configuration, brand configuration, capability detection, schema, timeline and patch history with tests.
* Checked Mediabunny 1.66.8 declarations and package exports locally. React 19, Vite 8, Tailwind 4, strict TypeScript 7 and Oxlint run locally. Seven Vitest tests passed, typecheck and lint passed. Initial diagnostic shell built in 73 ms with a 68.53 kB gzipped JS entry on Node 22.16.0. This is not an editor performance measurement.
* The first live Chrome probe lost focus. Runtime availability still needs confirmation in the complete workflow. No encoder claims yet. Next is the single-track import, playback, editing, persistence and offline export path.

## Phase 1 · Single-track workflow complete in Chrome

### Implemented

* A charcoal desktop editor with a media grid/list, search, source thumbnails, contextual trim controls, resizable timeline, collapsible side panels, transport, safe guides, fullscreen and keyboard help.
* Drag/drop or file picker import, metadata and compatibility checks for MP4, MOV and WebM video, asset duplicate checks, and relinking. Clicking a thumbnail adds the asset to the sequence. Visuals and original sound stay linked.
* One gapless track, reversible trims, split, ripple delete, duplicate, reorder, frame stepping, scrubbing, zoom, loop and preview speed. Timeline rendering limits clip elements and ruler ticks to the visible neighborhood.
* Named local projects, autosave, manual save, reopen, JSON import/download, local project deletion and OPFS with IndexedDB fallback. A JSON export omits media.
* Runtime-supported H.264/AAC MP4 or VP9/VP8 Opus WebM export with bitrate, audio, filename, progress, cancellation, output re-read and download. No backend. No AI models.
* Files added under src/app, components, engine, config, hooks, services, storage, stores, types, workers, tests, e2e, scripts, public and docs. Root configuration includes package metadata and lockfile, TypeScript, Vite and Vercel settings. The project includes a static dist build and a portable ../FrameForge.html.

### Verified

* Strict TypeScript, Oxlint and all 10 Vitest tests passed. Both Vite builds passed. npm ls resolved the dependency tree. An offline npm ci dry run passed. A clean online reinstall was unavailable because the shell could not reach the registry.
* Chrome completed the separate local browser test using the production UI, generated footage and real workers. A 500 ms in trim, a split, delete, undo, save, reload, cancel and successful MP4 and WebM exports were exercised. [Independent checks and samples](docs/verification/README.md) include a complete decode, audio presence and all 84 expected source frames in order for both files.
* Corrected a fractional-timestamp bug that initially chose the previous source frame 28 times at 24 fps. A dedicated unit test and the decoded-file comparisons cover this regression.
* Final hosted build measured 118.39 kB compressed entry JavaScript and 6.89 kB compressed CSS. The 77.78 kB compressed decoder chunk loads on demand. The standalone build intentionally triggers Vite's large-chunk advisory because all worker code is bundled. The small browser fixture reached the validated MP4 download control in about 407 ms on one run. No large-media performance guarantees.

### Known limitations and pending verification

* Chrome is the verified target. Safari initially failed export with an I/O error. A later harness run in Safari passed, see the last Phase 2 section. Firefox, VP8, MOV, long projects, cross-device JSON relinking, quota failure, sustained A/V sync and deployed hosting require more tests.
* Playwright's Chrome subprocess aborted in the restricted shell. The separate browser harness passed. React Testing Library component coverage remains pending. Hardware performance and memory growth need profiling. Some dependency lock entries lack integrity metadata after offline assembly. Regenerate against the registry in a network-enabled checkout before public distribution.
* Linear resampling, integer FPS, one primary video track and at most two source channels. Output size follows the first clip, with a 1920-pixel long-edge cap. No calibrated color management. Native preview can pause briefly when switching sources. The timeline strip repeats the source poster. There is no live waveform yet.
* The first implementation uses custom native controls following the shadcn/ui pattern. Dedicated shadcn registry components, configurable shortcut mapping and a command palette remain future work. Browser storage can be evicted. Interrupted exports and undone imports may leave unreferenced local files. Multi-tab concurrent editing is unsupported.
* No remote deployment or full legal, dependency security or codec distribution audit was performed.

## Phase 2 · Checkpoints A and B complete in Chrome

### Baseline correction

* Playwright launches installed Chrome in an unrestricted shell. The checked-in workflow first failed because it imported a file while the new project was still opening, and imports are ignored while the editor is busy. The test now waits. The application was not at fault.

### Checkpoint A · Schema 2

* `sequence.track` became `sequence.tracks`, ordered from bottom to top (1 to 8). A track has a stable ID, type, name, visible, locked, muted, solo, gain and clips. A clip has an explicit `startUs`, its source range and a `visual` (fit, position, scale, rotation, anchor, opacity, crop). End times and total duration are derived.
* Migrations run 0 → 1 → 2 on read. Opening never writes. The first save of an older record copies the original to the `settings` store under `before-schema-2:<project id>` in the same transaction. There is no restore button for that copy. Deleting the project deletes it.
* Unreadable or newer records are left alone, no longer hide the other projects, and still protect their media when another project is deleted.
* `src/tests/fixtures/project-v1.json` and `migration.test.ts` compare every output frame and audio boundary with a separate statement of the Phase 1 rules.

### Checkpoint B · Layers

* Add and remove tracks, drag clips in time and between tracks (one undo step), hide, mute, solo, lock and per-track gain. Dragged clips snap within 8 screen pixels to clip edges, the playhead and zero. Alt disables snapping. Shift+Delete leaves a gap.
* Shared compositor for preview and export. The inspector edits all transform fields.
* One media element per track in preview, with drift correction and early loading of the next clip on an idle track. Offline mixing on the 48 kHz sample grid.
* Rules are in ARCHITECTURE.md.

### Verified

* Typecheck, lint, 32 unit tests and both builds. `npm run test:e2e` runs four browser suites side by side, all passing. Details and files are in [docs/verification](docs/verification/README.md).
* The original single-track export still matches 84 of 84 frames, both for a new project and for a stored schema 1 record. A project made and saved in the actual Phase 1 build also reopened in this build with its clips, trim, duration and mute state.
* The two-source export was decoded outside the editor in MP4 and WebM: 96 of 96 base frames, overlay position, colour and timing, tone levels, hidden, solo, half gain and half opacity.
* A gap was black and silent in the file, and playback crossed it.
* Fixed during this work: a seek to the position already loaded left the preview black. Covered by the multi-track suite.

### Known limitations

* **Preview colour differs from export.** The video element and WebCodecs convert colour differently in Chrome. On the test pattern the mean difference is about 9 to 10 of 255. It is largest for SD video without colour tags, which export reads as BT.709. The Phase 1 reference export has the same colours. Decoding the preview with WebCodecs (Phase 3) is the likely fix.
* Playback still pauses briefly for all layers at a hard cut to another source or a source jump on one track. A layer entering after a gap on its track does not need that pause when it loaded in time.
* Transform edits commit on Enter or blur. There are no on-canvas handles.  Tracks cannot be renamed or reordered.
* Many simultaneous large sources, long timelines, sustained A/V sync, memory use, relinking in a browser test, Safari and Firefox are untested for layers.
* Phase 1 limits not mentioned here still apply.

## Phase 2 · Title overlays complete in Chrome

### Implemented

* Title tracks and title clips. Add with the **Title** button or **T**. Edit text, start, duration, font, size, colour, alignment, position, entrance and exit (none, fade, slide up, zoom, with adjustable length). Titles can be dragged, trimmed, split, duplicated, deleted, hidden and locked. Typing in one visit to the text field is one undo step.
* Schema 3 adds `type: 'title'` tracks. The 2 → 3 migration changes only the version. `project-v2.json` was produced by the schema 2 code. The backup key is now `before-schema-3:<project id>`, and earlier backups are kept.
* `src/engine/renderer/title.ts` lays out, animates and draws titles. `compose` calls it for both preview and export. `src/config/fonts.ts` lists the fonts.

### Verified

* 42 unit tests, both builds, and five browser suites. The new titles suite exported three titles, two at once, to MP4 and WebM. See [docs/verification](docs/verification/README.md). The earlier four suites pass unchanged except for the new schema number.

### Known limitations

* Fonts come from the computer. Another computer without a font uses the next one in its stack, which can change line breaks.
* Titles have one style each. No outline, shadow, background or on-canvas dragging. Low contrast text on a busy picture can be hard to read.
* Titles do not follow when a video edit shifts clips on a video track.
* Schema 2 was the first layered version. A schema 2 or older editor cannot open a saved schema 3 project.

## Phase 2 · Independent audio complete in Chrome

### Implemented

* Import MP3, WAV, M4A, AAC, OGG and FLAC where the browser can decode them. Audio tracks sit below the video tracks, up to eight, with mute, solo, lock and gain. Clicking an audio file adds it at the playhead.
* Audio clips can be moved, trimmed, split, duplicated and deleted without shifting other clips. Fade in and fade out are linear and shared by preview and export through `src/engine/audio/fade.ts`.
* Waveforms are measured once at import, at up to 100 values per second, and stored in the `posters` store in place of a poster.
* Schema 4 gives assets a `kind` and adds `type: 'audio'` tracks. The 3 → 4 migration marks existing assets as video. `project-v3.json` was produced by the schema 3 code.

### Verified

* 50 unit tests, both builds and six browser suites. The audio suite uses a stereo MP3 and a mono WAV with different sample rates over a video with sound. See [docs/verification](docs/verification/README.md).

### Known limitations

* MP3 and AAC files can start with a few milliseconds of encoder padding, which the preview player may skip and the export may keep. Sync between preview and export has not been measured at that precision. Only MP3 and WAV were tested.
* Long audio files are decoded completely at import to draw the waveform. Import time for them was not measured.
* The mix is limited at full scale, so loud overlapping tracks can distort. Lower the track gain. Clips have fades but no gain of their own. Sound that belongs to a video clip has no fades and no waveform.

## Phase 2 · Cross-dissolve, snapping and storage complete in Chrome

### Implemented

* Cross-dissolve between two touching clips on a video track, from the timeline toolbar or as seconds in the inspector. It is centred on the cut and plays real source from both clips. A clip without unused footage at the cut is shortened by just enough, and later clips on the track close up. The sound crossfades.
* A dissolve is stored on the incoming clip as `{ fromId, us }`. It gets shorter when later edits remove its footage and stops when the clips no longer touch. Schema 5 adds it, with a migration and `project-v4.json` from the schema 4 code.
* Preview uses two media elements per track. The idle one loads the next clip early.
* Snapping distance: Off, Weak (4 px), Normal (8 px) or Strong (16 px), remembered in the browser.
* Temporary export files older than a day are removed at startup. A full browser storage has its own message.

### Verified

* 59 unit tests, both builds and eight browser suites. See [docs/verification](docs/verification/README.md).
* The single-page harness (`npm run test:browser-page`) passed in Chrome and Safari from a local server, including export cancel, MP4 export and validation. The earlier Safari I/O error did not occur.

### Known limitations

* The full-storage message was not triggered by a real full disk.
* The snapping choice was tested for being remembered. Each distance was not measured by dragging.
* A dissolve is a whole number of frames on each side of the cut, so its length can be slightly less than requested. Dissolves apply to video tracks only, not titles or audio clips.

## Phase 2 · Quotes, bundled fonts and Safari export complete

### Implemented

* Quote picker in the timeline toolbar. It downloads the Quotable collection (about 2,100 quotes) from GitHub at a fixed revision when opened, and adds the chosen quote as a title at the playhead, sized to fit and long enough to read. No request is made before that, and nothing about the project is sent. The collection has no license, so it is not shipped in the repository or the app. The requested "Avro API" for quotes was not found. Avro is a Bengali typing tool.
* Bundled title fonts: Montserrat, Playfair, Anton and Hind Siliguri with Bengali. All are under the Open Font License. The page loads them before the first title is drawn and passes the same bytes to the export worker. Schema 6 marks projects that may use them, with `project-v5.json` from the schema 5 code.
* Safari export from `FrameForge.html` opened as a file. Safari does not let the worker read files there, which was the old I/O error. The page now reads the ranges for the worker (`src/engine/export/relay.ts`) and short exports are returned as bytes.
* Safari described its MP4 as full range although the pixels are limited range. The export corrects the label.

### Verified

* 66 unit tests, both builds and nine browser suites in Chrome. The quote suite was also run against the real download (`LIVE_QUOTES=1`).
* `npm run test:safari` exports a dissolve, a bundled-font title and music in Safari 27.2, from a local server and from a file, as MP4 and WebM. It opens tabs in Safari.

### Known limitations

* Safari WebM colors differ by up to 12 of 255 levels. MP4 is within 2.
* In Safari opened as a file, exports estimated above 8 MB were not tested. Layers and playback smoothness were not measured in Safari.
* The picker needs an internet connection. Attributions in the collection are not checked, and it has no Bengali quotes.

## Phase 3 and 4 · Color, movement and readable titles complete

### Implemented

* Color for each video clip: brightness, contrast, saturation, warmth, fade and vignette, with eight filter presets that only set those sliders. "Use on all video clips" copies the values. One WebGL 2 shader (`src/engine/renderer/grade.ts`) serves preview and export.
* Movement for video clips and titles: steady change of zoom and position from the start of a clip to its end, with presets and editable values. A split keeps the movement unchanged.
* Titles: shadow, outline, background box and a word by word entrance or exit. Quotes from the picker get a shadow.
* Schema 7 with a migration and `project-v6.json`, a schema 6 document.

### Verified

* 73 unit tests, both builds and ten browser suites in Chrome. The effects suite checks filter colors against the formula, the size of a moving object, word timing and title styles, in preview and in exported MP4 files.
* `npm run test:safari` with a filter and a shadow, from a server and from a file.
* A 1080p clip at 30 fps on an Apple M2 played without a longer pause and exported in the same time with a filter and zoom as without.

### Known limitations

* Movement has one start and one end at constant speed. There are no keyframes in between and no easing.
* The vignette follows the source picture, so with Fill part of it can lie outside the canvas.
* Color is 8 bit and needs WebGL 2. Speed on slower computers and with 4K sources was not measured.

## Phase 6 · Automatic subtitles complete

### Implemented

* Subtitles from speech in English and Bengali, made in a worker on the user's computer. The model is downloaded when the user starts, kept in IndexedDB (`frameforge-models`) and can be deleted in the dialog. English is about 110 MB. Bengali is about 1.1 GB and needs WebGPU.
* The mix of the sequence, or of one track, is cut at pauses (`src/engine/speech/pieces.ts`). The detector adapts to each passage, so quiet speakers are kept. English has a time for each word. Bengali words are spread over the voiced time of their passage.
* Captions are ordinary titles on their own track, added in one undo step. "Use this style on the whole track" restyles all of them.
* The code ships with the editor. The ONNX Runtime program is downloaded and checked against a SHA-256 value. Models are pinned to fixed revisions.

### Verified

* 86 unit tests, both builds and ten browser suites. `effects` was missing from `e2e/all.mjs` when the previous section was written. It passed on its own then and is now part of the run.
* `npm run test:speech` (macOS, real models): exact English text, caption times, exported captions and no second download.
* Through the app on FLEURS test recordings joined into one file: English 9 percent of 212 words wrong, Bengali 18 percent of 152 words (2 percent of letters). About 100 s of sound took 54 s and 82 s including model loading, with both running at once on an Apple M2.
* English subtitles in Safari from the opened file.

### Known limitations

* These are small samples of read speech. Music, noise, several speakers and mixed languages were not measured.
* Bengali in Safari was not tested. Browsers without WebGPU cannot use it.
* An interrupted download starts the current file again.
* The standard Whisper models are unusable for Bengali. A smaller Bengali model was tried and removed: about half of the words were wrong and it was slower.

## Keyframes, transitions and blend modes complete

### Implemented

* Schema 8, with a migration from 7 and the fixture `project-v7.json`. The backup record is `before-schema-8:<id>`.
* Keyframes for zoom, position, rotation and opacity on video and title clips, with five speed curves. Key times are relative to the clip start and move with the picture on trims, splits and transitions. Keys may lie outside the clip after an edit. Presets are still a steady `{from, to}` movement and become keyframes on the first keyframe edit.
* Seven transitions: cross-dissolve, black, white, wipe, push, zoom and circle. Sound always crossfades.
* Eight blend modes for video clips. The bottom layer is always drawn normally. During a transition the clip that covers more of it decides the mode.

### Verified

* 93 unit tests, both builds, twelve Chrome suites and `test:outputs`. The new `keyframes` suite measures positions and transition colors in the preview and in the exported file. The new `blend` suite compares each mode with its formula in both.

### Known limitations

* Firefox is untested. The Playwright build of Firefox did not start on this Mac. `BROWSER=firefox` selects it in suites that use `e2e/helpers.mjs`. `workflow.mjs` always starts Chrome.
* Keyframes covered movement only at this point. Color and volume points came later.

## Clip speed and volume complete

### Implemented

* Schema 9, with a migration from 8 and the fixture `project-v8.json`. The backup record is `before-schema-9:<id>`.
* Video and audio clips have `durationUs`, `speed` (0.25 to 8) and `gain` (0 to 2). The timeline length is stored, so edits stay exact at any speed. `sourceAt` maps timeline time to source time for preview and export.
* A speed change moves later video clips on the track. Audio never moves, so a change that would overlap the next audio clip is refused with a message.
* Pitch is kept. The preview uses the browser for this and export uses `src/engine/audio/stretch.ts`.

### Verified

* 103 unit tests, both builds, thirteen Chrome suites and `test:outputs`. The new `speed` suite checks frames, pitch and loudness at 50 and 200 percent in preview and export, and the pace of playback at 50 percent.

### Known limitations

* The stretching was measured with test tones, not judged by ear on speech or music. Preview and export use different algorithms, so they can sound slightly different.
* Slow motion repeats frames. It does not create new ones in between.
* Reverse, freeze frames and gradual speed came later.

## Editing tools complete in Chrome

### Implemented

* Schema 10, with a migration from 9 and the fixture `project-v9.json`. The backup record is `before-schema-10:<id>`. It adds image and LUT files, masks, graphics, volume points, clearer voice and color styles.
* Sound: cutting silent parts, lowering music under speech, clearer voice, setting a good volume.
* Picture: 8 shapes, 36 emoji, imported pictures, 5 mask shapes, 7 color styles, `.cube` import, color scopes.
* Video tools: background removal (MODNet, Apache-2.0), steadying, light copies for the preview, titles that follow an object.
* Command search, custom shortcuts, and a web build that can be installed and works offline.

### Verified

* 121 unit tests, both builds, the seventeen Chrome suites of `test:e2e`, and `background` on its own. New suites are `elements`, `sound-tools`, `video-tools`, `offline` and `background` (`npm run test:background`, downloads the model once).
* Silence cutting was also checked once with a synthetic spoken voice. It left 0.17 s before and 0.2 to 0.3 s after the words.
* On this Mac (Apple M2), the background model needs about 0.2 s for each frame.

### Known limitations

* Background removal works for people only. It was checked on one portrait, not on full bodies, groups or fast movement.
* Steadying and following were checked on generated clips, not on camera footage. Following handles position only, not size or rotation.
* Clearer voice is an equalizer. It does not remove noise or echo. It was measured with tones and not judged by ear.
* Lowered music does not move when the voice is moved. Run the tool again.
* Installing needs a website. The single file `FrameForge.html` cannot be installed.
* Firefox is untested.

## Vertical video and a full test edit

### Implemented

* **Video shape** in the sequence settings: 16:9, 9:16, 1:1 and 4:5. A chosen shape other than 16:9 stays when the first clip arrives.
* `settle` in `src/engine/timeline/index.ts` keeps clip starts on their frame. Before, rounding after trims and speed changes could make a clip start one frame late in preview and export.
* `frameCount` stops rounding from adding a frame to an export.
* Subtitles do not leave the last word of a sentence alone. New shapes fit a vertical canvas.
* Missing media reconnects by name and size, so a copied project folder works.

### Verified

* A 23 second vertical short with 44 clips was edited through the interface with every main tool and exported: 560 frames at 1080 by 1920. A copy of the project was opened in a new browser profile, all 24 files reconnected and six frames matched the export.
* 125 unit tests, both builds, the `speech` suite and 16 of the 17 Chrome suites in one parallel run. `speed` failed there because live playback was two to three source frames late while four browsers were running. It passed five times out of five afterwards. The limit was not changed.

### Known limitations

* A row of clips that ends a microsecond early shows a total length one frame too short.
* 16:9 cannot be forced when the first clip has another shape. Choose it after adding the clip.

## Backwards, freeze, gradual speed, noise, volume and color points

### Implemented

* **Play backwards**, **Freeze this frame**, **Gradual speed** (four curves from half to double speed) and **Remove noise**. Each makes a new file with the `copy` task. Backwards, gradual speed and noise removal also work on audio clips.
* **Volume points** and **color points** at the playhead. Both change evenly between points.
* Schema 11 adds `colors` to video clips, with a migration from 10 and the fixture `project-v10.json`.

### Verified in exported files (`e2e/retime.mjs`)

* Backwards: every frame and both test tones in reverse order. Freeze: 48 equal silent frames at the right place.
* Gradual speed: 0.49 times at the start and 1.74 times over the last frames, with the pitch kept.
* Volume points: 75, 50 and 25 percent at a quarter, half and three quarters of the way. Color points: the preview equals the export.
* Noise removal: white noise 17.5 dB quieter in the pauses, and a tone unchanged.
* 139 unit tests, both builds, all 18 Chrome suites, `background`, `speech` and `test:outputs`. `migration` first failed on its fixed version number and passed after that was changed to 11.

### Known limitations

* Noise removal was measured with generated noise and a tone. It was not judged by ear on a real recording.
* Each of these tools encodes the picture again, which loses a little quality.
* Gradual speed drops transitions beside the clip when no unused footage is left.
* The strength and choice of a color style (LUT) cannot change over time. Text style has no keyframes.
* Firefox is untested.

## Graph editor and preview measurement

### Implemented

* A graph for movement keyframes (zoom, offsets, rotation, opacity) and volume points in `src/components/inspector/Graph.tsx`. Points move by dragging or with the arrow keys, on whole frames and never past each other. A drag is one undo step.

### Verified

* 141 unit tests, both builds and the drag, arrow key and undo checks in `e2e/keyframes.mjs`.
* `node e2e/smoothness.mjs project.json folder` plays a project for 21 seconds and measures the preview. The 44-clip vertical short lost about 0.25 s in total, and no picture stood still for more than 0.1 s. Two 4K layers with a cut every 2 seconds had one still of 0.2 s and none of the others reached 0.1 s.

### Decisions

* The preview engine stays. The measurements give no reason to replace it with WebCodecs and WebGPU.
* Edit suggestions were dropped at the user's request, because the user wants to deploy the site.

### Known limitations

* The graph has no curve handles. **Speed to next** sets the shape between keyframes. Color points have no graph.
* The preview was measured on one Mac only.
* Firefox is untested.

### Deployment settings

* MIT license added.
* The content rules in `vercel.json` blocked quotes, subtitles and background removal. They now allow GitHub raw files, jsDelivr and Hugging Face, and compiling WebAssembly. A new download address must be added there too.
* `node e2e/site.mjs` serves `dist` with these rules and uses the real downloads. A clean copy installed with `npm ci` and built with `npm run build:web` passed: quotes, background removal, English subtitles and an MP4 export.
* Not tested on Vercel itself.

## Tablets

### Implemented

* Upright tablets show the preview at full width with the media panel and inspector side by side below it. Timelines up to 1000 pixels wide put snapping and zoom on a second row.
* Touch screens (`pointer: coarse`) get larger buttons, trim handles and fields. Mouse layouts keep their sizes.
* A swipe scrolls the timeline. A tap moves the playhead and selects. A selected clip can be dragged.

### Verified

* `e2e/tablet.mjs` in simulated Chrome tablets at four sizes: no hidden controls, no sideways scrolling, and trim, move, swipe and tap by touch. The other 18 suites and 141 unit tests passed.

### Known limitations

* Not tested on a real tablet. iPads use Safari's engine, which is not a target. Phones are not supported.

## First import after going offline

* The hosted page now preloads the decoder as a separate module. Audio and video imports use it directly, even on the first visit before a service worker controls the page. This moves about 97 kB of compressed JavaScript to startup. The tool and export workers still start on demand.
* Added a first-visit check to `e2e/offline.mjs` that blocks service workers and goes offline immediately after page load. The existing offline reload check runs in a separate browser context.
* In an isolated Chrome page with only startup modules available, the previous build failed to fetch the decoder. The new build imported a generated MP4 and WAV. Typecheck, lint, 142 unit tests and both builds passed.
* The timeline test covers a 0.5 s head trim at 24 fps. A separate check used the export frame reader to select H.264 keyframes for a test MP4. FFmpeg decoded 212 frames with the cut at frame 100, matching source frames 12 through 223. This checked frame selection without the browser encoder.
* The sandbox blocked Playwright's Chrome launch and localhost listeners. Rerun `npm run test:e2e` in an environment that supports both.

## Subtitle file import

* Confirmed that a valid SRT reached the media decoder and failed with “Unrecognized container.” The file picker also excluded subtitles.
* Added local SRT and WebVTT import through Media, the timeline drop area and **Subtitles → Import subtitle file**. Each file creates editable titles in one undo step. Existing preview, storage, JSON and export paths handle them without a schema change. Cues use sequence time and snap to frames. Overlaps use extra title tracks.
* Typecheck, lint, 158 unit tests and both builds passed. An isolated Chrome check on the standalone build covered SRT import with silent video, WebVTT drag-and-drop, invalid input, undo/redo, save, reload, preview and MP4 export. FFmpeg decoded all 72 frames of the 24 fps output. Captions appeared only on frames 12–35 and 48–65, counting from zero.
* Files up to 5 MB can use UTF-8 or BOM-marked UTF-16. Styling and placement metadata are omitted. Visible titles are burned into the picture. The project limits of eight title tracks, 20,000 clips and 24 hours still apply.
* Added `e2e/subtitles.mjs`. The full Playwright run could not start Chrome or bind localhost in this sandbox. Rerun `npm run test:e2e` with those capabilities.

## Color panels, monitor controls, effects and sound library

* Added nine palettes in Warm, Cool and Graphic panels. Videos use the palette as a gradient map with an adjustable mix. Text and shapes use individual swatches. Filter and effect thumbnails use the shared shader.
* Added Fit and 25–400% preview zoom, scrolling, and a Resize tool for dragging and scaling video, titles, images and shapes. Actual edits use the existing project fields and merge into one undo per drag.
* Added five adjustable effects, six filter presets, three transitions (blinds, center split and diagonal wipe) and eight locally generated sound effects. The new panels work offline. One video effect can be combined with a filter and a color style per clip.
* Schema 12 adds video effects, more transition kinds and an optional sound ID on audio assets. Older projects migrate without an active effect. The migration test uses `project-v11.json`. Project storage keeps the original record under `before-schema-12:<id>` at first save.
* Type checking, lint, 168 unit tests and both builds passed. Added `e2e/library.mjs`. Playwright Chrome processes aborted and localhost listeners failed with EPERM in this sandbox. Run `npm run test:e2e` where Chrome and listeners are supported.
* A separate Chrome check exercised monitor zoom and scaling, swatches, presets, all five video effects, the new transitions, overlapping sounds, undo, reload and MP4 export. FFmpeg decoded all 72 frames of the 480 × 270, 24 fps file. It showed the 75% mirrored layer with Lagoon and Honey, a diagonal wipe at frame 36, and 48 kHz AAC with the whoosh in the expected 1.5–2.3 s window. This export preceded the last handle clipping and player sizing changes.
* Safari exercised all eight sounds and a corner drag. A restored project had a black initial frame until stepping forward and back. Further Safari work was stopped at the user's request. Desktop Chrome remains the verified target. No deployment performed.

## Source trim units

* In and Out accept absolute frame offsets like `13f` from source start. Plain seconds and `0.5s` work too. Enter or blur applies the edit, Escape restores the value. Invalid input leaves the edit untouched.
* Frame offsets use the source's nominal rate, independently of the timeline rate and playback speed. For variable frame rate media the result is an estimate because the conversion uses a single rate. Use seconds if the source rate is unknown.
* Typecheck, lint, 162 unit tests, both builds and 20 Chrome suites passed. In a separate offline check with a 224-frame 24 fps source, `13f` and `0.541667` produced 211 identical decoded frames. The cut at source frame 112 moved to output frame 99 at 24 fps and 124 at 30 fps (zero-based).

### Next milestone

The user deploys on Vercel. Afterwards check quotes, subtitles and an export on the live address. Phase 8 cloud work needs an explicit request.

## Precision grading, palettes, velocity curves and effect packs

* Schema 13 adds exposure, shadows, midtones, highlights and tint to clip looks and color points. Older projects migrate with zeroes and keep their effects. The new fixture is `project-v12.json`. First save retains the previous record under `before-schema-13:<id>`.
* Color controls support typed values, keyboard steps and Shift-drag. Brightness and contrast step by 0.25 on the displayed scale and exposure by 0.05 EV. The renderer uses linear-light exposure, luma-weighted tonal ranges and half-float LUT textures. The source and output remain SDR.
* Added 12 filters and 12 palettes for 25 filters plus None and 21 built-in palettes. **Color → Create palette** samples the rendered preview or starts from the current palette. Five editable colors can be reversed and saved in the project. Applied colors survive removing the swatch set.
* The velocity graph supports 2–24 points, 0.25×–4× speed multipliers, numeric edits, dragging, keyboard control, smooth or linear interpolation, duration estimates and editing a saved curve. Rendering uses the existing local copy workflow. Reopening a complete ramp uses its original asset. A partial trim starts a new curve on the trimmed media. This can re-encode video, repeat frames and shorten adjacent transitions.
* Added local data-only [effect packs](docs/EFFECT_PACKS.md) with a downloadable starter pack, import, thumbnails, amount, uninstall and shareable files. The installed library stays in browser storage. Applied effects remain embedded in projects. Native Adobe plugins are unsupported.
* Typecheck, lint, all 183 unit tests and both builds passed. Added `e2e/precision.mjs`. The 22 Playwright suites could not start here because the sandbox aborted Chrome processes and refused localhost listeners. Rerun them in an environment that permits these operations.
* An isolated Safari test of the portable build exercised decimal inputs, undo/redo, exposure, palette sampling and editing, mix, filter and pack operations, velocity keys, point insertion/deletion, curve application and re-edit, save, reload, pack and palette removal, and MP4 export. Safari sometimes displayed a black first frame until stepping forward and back. Chrome remains the target.
* FFmpeg decoded two 320×180 H.264/AAC exports. A 2-second 24 fps source ramped linearly from 1× to 0.5× and back produced 67 frames. The decoded tones remained at 500 and 1000 Hz. Source indices estimated from gray levels were within one frame of the integrated curve. The custom 25% gradient mix differed from the reference calculation by a mean 0.91 RGB levels out of 255. These checks use synthetic material. No deployment was performed.

### Chrome pointer checks

* A fast diagonal drag could stop early when the release reached the graph outside the handle. The graph now tracks the initiating pointer and uses its release coordinates. A stationary click still selects without moving a point.
* In a separate Chrome test project, the rebuilt portable editor moved the middle point from 50% at 1× to 64.88% at 0.5×, then to 34.96% at 1.98× and back. A fresh single-drag test checked all three points at release, after rendering a smooth ramp and after saving and reloading. All matched, with the endpoints at 0% and 100% at 1×. The 2.00 s source yielded a timeline duration of 2 s and 22 frames at 24 fps.
* Ordinary brightness and contrast drags changed values in Chrome. Three separate handler tests with simulated movement checked Shift increments, bounds and release for brightness, contrast and exposure. A full native Shift-drag remains unverified. Extended `e2e/precision.mjs` to check fine dragging and both axes of graph movement. Type checking, lint, 183 unit tests and both builds passed. Playwright still could not launch Chrome or bind localhost in the sandbox.

## 4K UHD export

* The first video now follows the existing 3840-pixel project limit. The old 1920-pixel limit was applied when adding a clip to an empty video timeline. Added **4K Wide 16:9** and **4K Vertical 9:16** in the sequence inspector. Saved projects retain their dimensions.
* **Export → Resolution** defaults to the sequence size. An export can use a different size with the same proportions. The codec check, worker render and output validation all use the requested size. The probe also checks frame rate. The 4K UHD bitrate defaults to 45 Mbps through 30 fps and 60 Mbps above 30 fps. Manual choices reach 100 Mbps.
* Typecheck, lint, 200 unit tests and both builds passed. Chrome and Safari ran isolated portable editor checks with trimmed synthetic clips. Both produced H.264 at 3840 × 2160 (24 fps), repeated the export from an HD sequence without changing the saved size, and rendered vertical 2160 × 3840 (60 fps).
* FFmpeg independently decoded the three Safari outputs. The two 12-frame landscape videos had AAC audio and matched frame for frame. The vertical export had 14 frames. Alternating single-pixel stripes retained at least 195 levels of contrast out of 255 in every frame. An HD round trip reduced the test pattern's contrast to zero.
* Added `e2e/uhd.mjs` to the 23-suite Playwright run. This sandbox aborted Chrome subprocesses and denied localhost listeners. The historical MP4 and WebM fixtures are missing from this checkout, so their checks ran on the Phase 1 backup and matched all 84 frames each. Next, rerun Playwright where it can launch Chrome and profile longer 4K timelines. No deployment performed.

## Imported sound effects

* **SFX → Import SFX** and file drops accept multiple local audio files. **Imported** searches the project's existing audio files, including files added through Media. **Built-in** keeps the eight offline effects. Both tabs support preview, stop and **+** at the playhead. A missing imported sound can be relinked in place. Project schema 13 is unchanged.
* Typecheck, lint, 202 unit tests and both builds passed. An isolated Safari check of the standalone build exercised MP3 and WAV import, rejection of video and subtitles, duplicate detection, search, preview, overlapping clips, undo/redo, reload, waveforms and relinking from a JSON backup.
* The test decoded the exported H.264/AAC MP4 in Safari. Both clips started at 0.5 seconds in the saved project. The output was silent before the cut, contained the imported 850 Hz test signal followed by the built-in whoosh and excluded the 600 Hz preview signal.
* Added `e2e/sfx.mjs`. The sandbox aborted Chrome launches and denied localhost listeners in the 24-suite Playwright run. Rerun `npm run test:e2e` where both are permitted. Browser codec support still determines which files can be imported. No deployment performed.

## Browser favicon

* Adapted the toolbar mark for browser tabs with an SVG and a 32 × 32 PNG fallback. The web build caches both offline and the portable editor embeds both in `FrameForge.html`.
* Checked the design at 16 and 32 pixels on light and dark backgrounds. Verified both builds against the source icons and checked the service worker cache list. Typecheck, lint and all 202 unit tests passed. The sandbox blocked Chrome launches and localhost listeners. Rerun `npm run test:e2e` and check a live browser tab where supported.
