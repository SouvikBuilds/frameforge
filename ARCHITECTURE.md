# FrameForge architecture

## Delivery plan

1. Establish the schema, deterministic evaluation contract, browser capability checks, project structure and tests.
2. Build one continuous picture track with linked source audio, a media bin, storage and a reversible trim, split, reorder and delete workflow.
3. Connect the preview clock and an independent offline encoder to identical edit decisions. Verify a real file through the UI and inspect the encoded result before expanding scope.
4. Follow the staged roadmap in PROGRESS.md. Multi-track work starts after the single-track workflow passes.

## Data flow

React editor → Zustand project and Immer history → timeline compiler → evaluation at an integer microsecond → source timestamp and composition → preview or offline export.

Schema 13 stores ordered tracks of type `audio`, `video` or `title`. Each clip has an explicit integer start. Audio and video clips have a separate source range and a title has a duration. Source out is exclusive. A transition is stored on the incoming clip. The compiler derives how far each clip reaches past the cut (`from`, `to`, `lead`, `tail`), limited by unused source, and preview, export and sound all use those values. Clip end and total duration are derived. The compiler indexes assets and builds one sorted span list per track, and binary search resolves each track at any time. A frame boundary is calculated from its absolute index, never by adding rounded deltas. Each decoder converts to seconds only at its API boundary. Trim coordinates are relative to the source video's first displayed timestamp.

### Track rules

* Audio tracks come first in the list, then picture layers from bottom to top. The timeline shows the reverse, so titles are at the top and audio at the bottom.
* Clips on one track never overlap. A moved or dropped clip takes the nearest free gap that fits. Nothing is overwritten or pushed.
* Trim, duplicate and ripple delete shift later clips on the same track only. Moving a clip and Shift+Delete leave a gap.
* Gaps are black and silent. The sequence ends at the latest clip end, including hidden and muted tracks.
* Hiding affects picture only. Mute and solo affect sound only. Mute wins over solo.
* A lock blocks every clip edit, moves in either direction and track removal. Track switches and undo still work.
* Titles stay on title tracks, which are created above all video tracks. Title and audio edits never shift other clips. Splitting a title removes the animations at the cut. With nothing selected, a split acts on video.
* Position is a fraction of the canvas. Crop is a fraction of the source and masks without rescaling. Scale and rotation turn around the anchor.

A project owns metadata and references only. Files, poster URLs and decoded samples have separate lifetimes. IndexedDB stores snapshots, with browser-local media in OPFS and a Blob fallback. An exported JSON project can be moved separately and relinked. File origin storage and a hosted origin are separate. A bounded patch history records edits. Playback position, selection, zoom and transient dragging stay outside serialized data.

## Rendering boundary

`compose` in `src/engine/renderer/compose.ts` is the only code that places layers. Preview and export pass it images and the same `visual` data. It uses Canvas 2D on black. Clips with video effects or color adjustments first pass through one WebGL 2 shader in `grade.ts`. It samples the effect before color correction. Built-in palettes and imported LUTs use float data uploaded to RGBA16F textures. Custom gradients carry the five hex stops in the clip’s style ID and interpolate by luma in the shader. The optional project palette list keeps the named sets for reuse. Exposure operates in linear light using the sRGB transfer function. The other sliders operate on display values. Shadow, midtone and highlight adjustments use overlapping luma masks before contrast. Effect and filter thumbnails use the same shader. `poseAt` in the timeline gives the movement of a clip at any time. Titles are drawn by `title.ts` from the clip and the time inside it, with no stored state. Text wraps at 90 percent of the canvas width, and size and offsets are fractions of the canvas. Bundled fonts load before the first title is drawn, and the export worker gets the same bytes. Other fonts come from the system.

Preview keeps two media elements per video or audio track. One plays while the other loads the next clip, and both play during a cross-dissolve. The lowest playing video layer is the clock, else the first playing audio clip, and gaps run on wall time. A seek waits for every layer before drawing. During playback, other layers are held to the clock by small speed changes, or a seek above 0.3 s of drift.

Offline export samples the timeline on an independent frame grid through Mediabunny and WebCodecs. A dedicated worker owns the output canvas, encoders and muxer. Neither export nor preview records the screen. The main thread owns worker cancellation and file delivery. Codec checks apply to the selected dimensions and audio topology. Use SDR sources. No HDR or calibrated Rec.709 guarantee yet.

The intended later pipeline replaces the preview decoder with bounded WebCodecs queues, then adds GPU composition with WebGL2 fallback. Extend the evaluator to keyframes before adding effects. Keep the render contract shared. Add worker, AI, plugin and backend modules only as behavior is implemented.

### Effect packs

[FrameForge effect packs](docs/EFFECT_PACKS.md) are strict JSON documents. Their numeric 3×3 kernels and 3×4 color matrices use fixed shader code. Packs are stored under `effect-packs` in IndexedDB settings. A clip stores the selected operation directly, so uninstalling a pack has no effect on preview or export.

### Monitor and sound library

Preview zoom and scrolling only affect the view. Monitor handles use the same placement, title metrics and movement evaluation as the renderer. A gesture edits base transforms, font size or graphic dimensions in one history entry. The player sets the output canvas dimensions before drawing. The handles and scale bar are separate DOM controls.

The eight built-in sound cues are generated as 48 kHz mono WAVs from stable IDs. An audio asset with an `sfx` field regenerates its file on restore, including after JSON import. The Imported tab lists project audio assets without that field, so Media and SFX share files, waveforms, storage and relinking. SFX imports check for audio-only content before storage and never place clips automatically. Both tabs use `addSound` to keep the cue at the playhead on a free unlocked, unmuted track or a new one. Audition playback owns a separate, temporary object URL.

## API references

[Mediabunny sinks](https://mediabunny.dev/guide/media-sinks), [sources](https://mediabunny.dev/guide/media-sources), [outputs](https://mediabunny.dev/guide/writing-media-files), [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder), [OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system) and [shadcn/ui Button](https://ui.shadcn.com/docs/components/button).

## Implementation map

| Boundary | Code | Responsibility |
| --- | --- | --- |
| Editor shell | src/app, src/components, src/hooks | React panels, native dialogs and keyboard controls. The local button is a compact adaptation of the shadcn/ui button pattern. |
| Project and history | src/types/project.ts, src/stores/editor.ts, src/engine/history | Zod validation, schema migration, 80 transactions of Immer patches and Zustand command dispatch |
| Media | src/engine/media, src/engine/decoder, src/storage | Browser playback check, primary tracks, dimensions, first PTS, sampled packet rate, poster, OPFS streams and IndexedDB |
| Evaluation | src/engine/timeline | Per-track spans, layer queries, collision policy, snapping, frame grid and all clip and track edits |
| Playback and drawing | src/engine/playback, src/engine/renderer | One element per track, clock, drift correction, Web Audio gain, generation guards and shared Canvas 2D composition |
| Offline render | src/engine/export, src/engine/audio, src/workers | Independent worker, layer frames from sorted source timestamps, bounded audio mixing, muxing, validation and download |

Export takes a structured clone of project metadata and referenced File handles. The worker opens a video input when a clip becomes active and closes it at the clip's end, with a pool of two canvases each, and awaits each encoder write. Audio inputs open separately. Audio is trimmed against the same source offsets, resampled by linear interpolation to 48 kHz stereo, multiplied by track gain and clip fades, summed in fixed blocks and limited at full scale. Mono duplicates to left and right. Silent intervals receive zeros. No decoded audio or frames enter project history.

For estimated outputs over 8 MiB the worker attempts chunked OPFS storage. It uses a 192 MiB capped buffer for short exports and as a fallback where temporary file storage is unavailable. Reopening the muxed file checks stream codecs, canvas dimensions, duration and a decoded frame. Cancelling terminates the dedicated worker. A temporary output stays available until the export dialog is closed, with a grace period after download. An abrupt tab shutdown may leave temporary entries.

The hosted build preloads the decoder as a separate, statically imported module. The first local import can then run offline even before a service worker controls the page. Export and media tools still start their workers on demand. The portable build inlines dependencies and licensing notices. The static host requires no application server and contains no remote models, telemetry or account calls.

## Network

The editor makes no network requests except in three cases that the user starts. The quote picker downloads one public file (`src/engine/media/quotes.ts`). Automatic subtitles download a speech model and its runtime (`src/engine/speech/models.ts`). Background removal downloads the MODNet model and the same runtime (`src/engine/tools/background.ts`). None of them sends media or project data. The web build also has a service worker that stores the editor's own files, so an installed editor starts without a network.

## Tools

Long tasks run in `src/workers/media.worker.ts` and start with `runTool` in `src/engine/tools/client.ts`. The tasks are `words` (subtitles), `sound` (speech and loudness), `follow` (tracking) and `copy` (background, steady, light, reverse, freeze, ramp, denoise).

* A copy is a new media file. `replaceSource` puts it in place of the source of one clip, so preview and export need no special rules. Copies without a background are VP9 with alpha.
* A light copy is not part of the project. It is stored next to the original under `lightKey` and only `player.ts` reads it.
* Shapes and pictures are title clips with `title.graphic`. Lowered music is a list of volume points on the clip (`levels`). Color points (`colors`) replace the eleven color values of `look` over time, and `lookAt` evaluates them.
* Reverse, freeze, gradual speed and noise removal make a new file, so preview and export need no special rules. The time curves are in `src/engine/tools/retime.ts` and the noise filter is in `denoise.ts`. The velocity graph uses source fractions and speed multipliers, with smooth interpolation in log speed or linear interpolation in speed. The copy task integrates reciprocal speed for picture timestamps and inverts the same time map for the audio stretcher. The rendered asset records the curve, original source range and used output length. A whole-range update renders again from the original. A trim or split starts a new curve on the selected part.
* The background model must run with `preferredLayout: 'NCHW'` on the graphics card. The default layout of onnxruntime-web 1.31 gives wrong results for it.
