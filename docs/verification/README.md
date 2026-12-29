# Phase 1 verification

## Browser exercise

Chrome 159.0.8154.113 on arm64 macOS 27.2.1, local HTML origin, generated four-second 480 × 270 video at 24 fps with mono 44.1 kHz AAC test tone. FFmpeg 9.1 generated the signal and test pattern in e2e/fixture.mjs. All fixtures are separate from the editor library.

The isolated browser workflow drove the built editor UI. It created a project, imported and added the video, checked decoded canvas pixels, exercised muted play and pause, stepped a frame and trimmed 0.500 s from the start. It split at 1.000 s of timeline time, deleted the second segment, undid deletion, saved, reloaded, restored both clips, cancelled an export and ran the offline encoders. The final dual-format page reported PASS. Chrome exposed WebCodecs video and audio encoders/decoders, WebGPU, WebGL2, OffscreenCanvas, OPFS, File System Access and AudioWorklet. SharedArrayBuffer was unavailable on the file origin and is unused.

## Independent output checks

| Download | Picture | Sound | Container | Matched frames |
| --- | --- | --- | --- | --- |
| [trimmed.mp4](trimmed.mp4) | H.264, 480 × 270, 24 fps | AAC, stereo, 48 kHz | 3.540 s, 1,400,226 bytes | 84 / 84 |
| [trimmed.webm](trimmed.webm) | VP9, 480 × 270, 24 fps | Opus, stereo, 48 kHz | 3.520 s, 915,518 bytes | 84 / 84 |

The MP4 evidence was saved from the corrected streaming-output build. The final build revalidated MP4 internally and downloaded the WebM through the small-output buffer. FFprobe inspected the downloaded streams. FFmpeg decoded both files with errors treated as fatal. The PCM check confirmed non-silent audio. The picture is 3.500 s. Encoded audio padding increases the reported container durations by 40 ms and 20 ms respectively.

The frame comparison decodes only these tiny test artifacts to 96 × 54 grayscale. It checks each output frame against all 96 source frames by absolute pixel difference. Each closest source frame must be the output index plus 12. The first implementation failed 28 times because rounding some rational timestamps to microseconds selected the preceding packet. A one-microsecond lookup bias bounded by the source out point fixed all 28. The presentation timestamps remained unchanged.

## Observations

The last Chrome test observed 177 ms to the initial ready check and 93 ms on reload. The test measured approximately 407 ms from starting MP4 encoding to seeing the validated download control. These wall-clock samples include test polling and are specific to this tiny fixture. The test page includes an embedded fixture. No sustained frame rate, precision A/V sync, long-project memory or 4K claims follow.

The Playwright CLI could not launch Chrome in the restricted shell. Its workflow is checked in for unrestricted environments. The successful run used the isolated HTML test page in Chrome. Safari passed initial media, editing and restore checks but showed an I/O failure on the first export test. The follow-up Safari window was unavailable before the result could be read. Use Chrome until this is verified.

# Phase 2 verification · Layers

Chrome 159.0.8154.113 through Playwright, local HTML origin, 29 December 2026. Run `npm run build` and then `npm run test:e2e`. The original Phase 1 files above are unchanged.

The base is the Phase 1 fixture with a 500 Hz tone. The overlay is 320 × 240 at 30 fps, red for one second and then blue, with a 1200 Hz tone at 48 kHz. It was dragged to Video 2 at 1 s and scaled to 40 percent.

| File | Checks on the decoded file |
| --- | --- |
| [multitrack.mp4](multitrack.mp4) | 96 of 96 base frames in order. Overlay colour and all four box edges on every frame, visible only from frame 24 to 71. Tones at 0.125 each, so each source is included once. Overlay tone only inside its clip |
| [multitrack.webm](multitrack.webm) | Same picture checks. Overlay tone halved at 50 percent track gain |

Further exports in the same run covered a hidden track (picture gone, sound kept), solo (base tone absent) and 50 percent opacity (midpoint colour).

Preview was compared at eight frames, including both sides of each overlay edge, before and after a reload. The nearest exported frame was the same frame each time. The mean colour difference was 9.0 to 9.8 of 255, because Chrome's video element and WebCodecs convert colour differently. Four seconds of playback took 4.04 to 4.06 s in these runs, with the expected layer colour inside each interval.

The migration suite stored a schema 1 record, exported it with 84 of 84 matching frames, and confirmed the backup copy after two saves. The gap suite confirmed black picture and digital silence in a one-second gap.

These are short, small files. They do not show performance with large media, many layers or long projects.

# Phase 2 verification · Titles

Same browser, date and commands. The project has the Phase 1 fixture and three titles: Impact, centred, sliding in and fading out from 0.5 s to 2.5 s. Georgia, two lines, left aligned, from 2.5 s to 4 s with a zoom exit. Courier, right aligned, on a second title track from 1 s to 2.25 s.

[titles.mp4](titles.mp4) and [titles.webm](titles.webm) were decoded and compared with an export of the same project with its titles hidden. Every frame was checked for the presence or absence of the expected text, except frames where a title is fading or sliding. Alignment, the slide, the fade and the unchanged 500 Hz tone were also checked.

Preview text was compared with the MP4 at ten frames, before and after a reload. Its edges agreed within two pixels, and shifting it by one pixel in any direction made the match worse. The letters are not pixel-identical, because compression softens them in the file. Playback ran through a title that continued after the end of the video.

# Phase 2 verification · Audio tracks

Same browser, date and commands. A video with a 500 Hz tone, a stereo MP3 at 48 kHz (1500 Hz left, 2000 Hz right) with one-second fades at 50 percent track gain, and a mono 44.1 kHz WAV (800 Hz) from 1 s to 2.5 s on a second audio track.

[audio.mp4](audio.mp4) and [audio.webm](audio.webm) were decoded. Each tone had its expected level and channel, the fades were at half level at their midpoints, and the voice started and ended within 30 ms of its edges. A separate export with the voice soloed had no other sound.

The sound reaching the speakers was measured during preview playback. The voice was heard only inside its clip, at the level of the video sound, and the music was 12 dB lower. That is the expected value, because of its gain and because the meter averages both channels. Waveforms were present after a reload.

# Phase 2 verification · Cross-dissolve

Two three-second clips whose brightness changes by one level per frame, with 500 Hz and 1200 Hz tones, joined by a one-second dissolve.

[dissolve.mp4](dissolve.mp4) and [dissolve.webm](dissolve.webm) were decoded. All 120 frames were within 1.5 of 255 levels of the expected blend. At the middle of the dissolve each tone was at half level. The second tone was silent before the dissolve and the first after it.

Preview was within 6 levels at nine frames, including both edges and the middle, before and after a reload. During playback the longest time without a new frame was 51 ms, against 57 ms for a plain cut.
