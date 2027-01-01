# FrameForge user guide

**Start by clicking a clip on the timeline.** The right-hand **Inspector** changes with your selection. The vertical line on the timeline is the **playhead**. It marks the frame you see in Preview and the time where FrameForge adds a point, title or sound.

## Find a tool

| I want to… | Select first | Where to go |
| --- | --- | --- |
| [Add a clip or set up a vertical video](#start-a-project) | A video in your files | Left **Media → Import**, then **Inspector → Sequence** |
| [Trim, split or rearrange](#edit-the-timeline) | A timeline clip | Drag an edge, press `S` or open **Inspector → Trim source** for video |
| [Stack clips or mix tracks](#tracks-and-layers) | A track | Buttons beside and above the track names |
| [Resize, crop or make picture-in-picture](#resize-and-frame-a-shot) | The layer to move | **Preview → Resize** or **Inspector → Transform** for video |
| [Animate a zoom or move a title](#keyframes-and-movement) | A video, title or graphic | **Inspector → Movement → Keyframes** |
| [Edit a motion curve](#edit-the-graph) | A layer with keyframes | **Movement → Graph** below **Speed to next** |
| [Pick a palette or recolor text](#color-palettes) | A video, title or shape | Left **Color** tab next to **Media** |
| [Adjust color or change it over time](#filters-and-color-points) | A video | **Inspector → Color** or left **Effects → Filters** |
| [Apply an effect or join two shots](#effects-and-transitions) | One video at a cut for transitions, or any video for an effect | Left **Effects → Video** or **Transitions** |
| [Install effects](#install-an-effect-pack) | A video | **Effects → Plugins** |
| [Edit slow motion](#edit-a-velocity-curve) | A video or audio clip | **Inspector → Speed and volume → Velocity graph** |
| [Mask an area or blend layers](#masks-and-blending) | The upper video | **Inspector → Mask** or **Blend** |
| [Add text, quotes, stickers or a logo](#titles-and-graphics) | A time on the ruler | Toolbar above the timeline |
| [Import or generate captions](#subtitles) | A subtitle file or a track with speech | Timeline toolbar → **Subtitles** |
| [Change speed, freeze or remove a background](#speed-and-video-tools) | A timeline clip | **Inspector → Speed and volume** or **Video tools** |
| [Add SFX, fades or volume points](#audio-and-sound-effects) | A time for SFX, a clip for edits | Left **SFX** or **Inspector → Speed and volume** |
| [Clean up speech or lower music](#speech-and-music) | A voice track | Inspector or timeline toolbar |
| [Save, back up or reopen](#save-and-restore) | Your project | Top toolbar → save, file download or folder icon |
| [Download a finished video](#export-a-video) | A populated timeline | Top right → **Export** |

[Editor layout](#editor-layout) · [Keyboard shortcuts](#keyboard-shortcuts) · [Troubleshooting](#troubleshooting)

## Editor layout

- **Top toolbar** — Create, open, save and back up projects. Click the project name to rename it. Hover over icon buttons to see their names. The two panel icons near the search button toggle **Show media library** and **Show inspector**.
- **Left library** — Switch between **Media**, **Color**, **Effects** and **SFX**. Clicking a video thumbnail in Media adds another copy to the timeline. Click an existing timeline clip to edit it.
- **Center Preview** — Inspect the current frame, play, step, loop or go fullscreen. Click **Safe areas** to check text margins. The guides stay out of the video.
- **Right Inspector** — Scroll inside this panel for more controls. Click **Sequence** at the top of the Inspector to leave clip editing and see the canvas and track settings. If the Inspector already shows **Video shape**, you are there.
- **Bottom Timeline** — The ruler shows time. Each horizontal row is a track. Drag the divider above the timeline to give it more room. On a portrait tablet, look for the library and Inspector below Preview. Swipe to scroll, tap a clip to select it, then drag it or its edges.

## Start a project

1. Open the website or the portable **FrameForge.html** in desktop Chrome. Click **New project** in the top toolbar, enter a name and click **Create project**.
2. Choose **Media → Import**. Click the imported thumbnail to append it, or drag it onto a specific track. Dropping a file straight onto **Video 1** imports and places it in one step.
3. Press `Space` to play or pause. Click the ruler to jump, or use `←` and `→` to step one sequence frame. The time display shows hours, minutes, seconds and frames.
4. Select the clip, move the playhead into its middle and press `S`. Select the unwanted half and press `Delete`. Use **Undo** to reverse the cut or deletion, one step at a time.
5. [Save the project](#save-and-restore) to keep editing. [Export a video](#export-a-video) to get a file you can play or share.

**Finding files.** Use **Search media** to filter filenames and switch between **Grid view** and **List view**. Common imports include MP4, MOV, WebM, MP3, WAV, PNG, JPG and WebP. Playback depends on the codecs inside each file. The library also accepts [subtitle files](#subtitles) and [3D color tables](#filters-and-color-points).

### Set the shape and frame rate

After adding the first video, open **Inspector → Sequence**. By default, the first video sets the dimensions, up to 3840 pixels on the long side, and the frame rate, rounded to a whole number up to 60 fps. Choose **Video shape** and **Frame rate** here before timing your edits.

| Video shape | Output size | Typical use |
| --- | --- | --- |
| Wide 16:9 | 1920 × 1080 | Landscape video |
| 4K Wide 16:9 | 3840 × 2160 | Landscape 4K UHD |
| Vertical 9:16 | 1080 × 1920 | Shorts and Reels |
| 4K Vertical 9:16 | 2160 × 3840 | Vertical 4K UHD |
| Square 1:1 | 1080 × 1080 | Square posts |
| Portrait 4:5 | 1080 × 1350 | Portrait posts |

**Try a vertical edit.** Choose **Vertical 9:16** or **4K Vertical 9:16**. Click the video on the timeline, scroll to **Transform → Framing** and choose **Fill**. Adjust **Position X** to keep the subject in view. Repeat for each shot, then check titles with **Preview → Safe areas**.

## Edit the timeline

| Task | How to do it |
| --- | --- |
| Trim | Drag a clip’s left edge to change its start or the right edge to change its end. Select a video for precise **In** and **Out** fields. |
| Split | Place the playhead strictly inside the selected clip. Press `S` or click the scissors. The two pieces can now be edited separately. |
| Delete | `Delete` or `Backspace` closes the gap on that video track. Hold `Shift` to leave a gap. Deleting a title or standalone audio clip leaves other clips in place. |
| Duplicate or reorder | Select a clip. Choose **Duplicate clip**, **Move clip earlier** or **Move clip later** above the ruler. |
| Move | Drag the body of a clip to a new time or a track of the same type. FrameForge finds the nearest free space. Use a second track to overlap two clips. |
| Snap | Use the magnet menu for **Off**, **Weak**, **Normal** or **Strong**. Hold `Alt` (Option on Mac) while moving a clip to ignore snapping. |
| See finer detail | Use `+`, `−` or the timeline zoom slider. **Fit sequence** shows the entire edit. |

Video trims shift later shots on that track. Check any music, captions and overlays on other tracks after changing the timing.

### Trim by seconds or source frames

Select a video and open **Inspector → Trim source**. **In** is the first frame to keep. **Out** is the first frame to leave out. Both count from the beginning of the source file.

- Enter `0.5` for half a second. If the hint below the fields mentions frames, you can also enter `0.5s` and whole frame offsets such as `13f`. Press `Enter` or click away to apply. Press `Esc` to cancel a text edit. Invalid input restores the previous value.
- On a 24 fps source, `13f` displays as `0.541667` seconds even in a 30 fps sequence. Set **Out** to `60f` to keep source frames 13 through 59. The frame count in the export depends on the sequence rate and clip speed.
- Frame offsets use the source’s nominal rate. They are approximate for variable-rate footage. Use seconds when the rate is unknown or a portable build has number-only fields.
- The arrows beside a field step by one **sequence** frame adjusted for clip speed. Use **Reset source range** to restore the full video.

## Tracks and layers

The buttons **above the track names** add a video track, title track or audio track. The **T** here adds a row. The **Title** button above the ruler inserts text.

- **Video** — Higher visible tracks cover lower ones. Put a background on Video 1 and a second shot on Video 2.
- **Titles** — Text, captions, shapes, stickers and still pictures sit above video. Add another title track to show two overlays at once.
- **Audio** — Put music, narration and sound effects on separate rows to adjust them independently.

Beside each track name, the **eye** hides the picture, the **speaker** mutes sound, the **headphones** solo sound and the **lock** protects clips from edits. A hidden video can still be heard. Mute takes priority over solo. The **×** removes the track and its clips where available.

A gap reveals lower layers. Empty picture and sound become black and silence. The last clip on any track sets the end of the project, even when hidden or muted.

## Resize and frame a shot

| Control | What changes |
| --- | --- |
| **Preview → Fit** or **25–400%** | Your view of the canvas. Scroll to pan and choose **Fit** to see the whole frame again. |
| **Preview → Resize** | The size and position of the selected layer in the finished video. |
| **Inspector → Transform → Framing** | How a video fits the canvas. **Fit** keeps the whole image. **Fill** covers the frame and crops the excess. |
| **Inspector → Movement → Keyframes** | The way a layer moves, rotates, fades or zooms over time. |

**Make picture-in-picture**

1. Put the main video on **Video 1**. Add **Video 2** above it and drag a second video there so the two shots overlap in time.
2. Pause where both are visible. Select the upper clip and click **Resize** beside the Preview zoom menu.
3. Drag a corner inward, then drag inside the outline to move the smaller shot. Use the slider if the corners are off screen. Click the check mark to finish.
4. For precise placement, scroll to **Inspector → Transform**. Try **Scale** at 30% and adjust **Position X** and **Position Y**. Mute the upper track if you only want the main video’s sound.

**Rotation** turns the picture around **Anchor X/Y**. **Opacity** lets lower layers show through. **Crop** hides a percentage of each edge without enlarging the remaining picture. **Reset transform** restores the base framing.

## Keyframes and movement

**Select a timeline video, title, shape, sticker or picture → right Inspector → scroll to Movement → open the Movement dropdown → Keyframes.** For video, look below **Color**. For titles and graphics, look below **Follow an object**. Audio uses [volume points](#audio-and-sound-effects).

A keyframe saves how a layer looks at one moment. Two different keyframes tell FrameForge how to move between those moments.

### Make a two-second zoom

1. Choose a video longer than two seconds. Pause at its first frame. Start with **Movement → None** on a fresh clip.
2. Choose **Keyframes**. FrameForge places the first diamond automatically. Leave **Key zoom** at 100%. **Add keyframe** is dimmed when a point already exists there.
3. Click the ruler two seconds later, still inside the clip. Set **Key zoom** to `125` and press `Enter`. Changing a key value creates a second diamond.
4. Click the **first diamond** on the clip. Set **Speed to next → Smooth**. Start playback from there. The shot should enlarge gradually and then hold at 125%.
5. To center a subject, visit the second diamond and adjust **Key offset X** or **Key offset Y** in pixels. **Key rotation** turns the layer in degrees. **Key opacity** controls visibility. For a fade-in, use 0% at the first point and 100% at the second.

**Adjust the timing.** Use **Previous keyframe**, **Next keyframe** or a timeline diamond to land on an existing point. Change its fields to edit it. At a new time, **Add keyframe** captures the current values. To hold a position before a move, add two equal keys and change a later one.

**Speed to next** affects the interval starting at the selected key. **Steady** moves at constant speed. **Smooth** eases at both ends. **Speed up** starts slowly, **Slow down** finishes slowly and **Jump** holds the current pose until the next key.

**Remove motion.** Visit a diamond and click **Delete keyframe** to remove one point. Choosing **Movement → None** clears the whole movement. Use **Undo** if you meant to change just one point.

**For a simple move**, try **Zoom in** or **Zoom out** on any visual layer. Video also offers **Pan left**, **Pan right** and **Pan up**. Titles and graphics offer **Drift up**, **Drift left** and **Drift right**. Adjust the **Start** and **End** zoom and offsets. Switching a preset to **Keyframes** keeps its endpoints. Choosing a preset over custom keys replaces the custom movement.

### Edit the graph

Scroll below **Speed to next**. Use **Graph** to choose **Zoom**, **Offset X**, **Offset Y**, **Rotation** or **Opacity**. Time runs left to right. Higher points mean larger values. Offset graphs use percentages of the canvas, while the key fields use pixels.

- Drag a point horizontally to retime that keyframe across all its properties. Drag vertically to change only the displayed property.
- Double-click empty graph space to add a point. Focus a point and use `←` or `→` to move it one frame, or `↑` and `↓` to adjust its value.
- Use **Speed to next** to change the curve between points. Volume has its own graph. [Color points](#filters-and-color-points) use the Inspector sliders.

## Color palettes

**Select a clip → left library → Color**. What you can click depends on the type of clip.

| Panel | Palettes |
| --- | --- |
| Warm | Ember, Sandstone, Rosewater |
| Cool | Lagoon, Arctic, Moss |
| Graphic | Neon dusk, Arcade, Ink |
| Film | Coastline, Print, Silver screen |
| Nature | Cedar, Terracotta, Tide pool |
| Pastel | Lilac, Sorbet, Sea glass |
| Duotone | Cobalt, Mulberry, Saffron |

**On video**, click an entire palette row. FrameForge maps the darkest areas of the shot to the leftmost color and highlights to the rightmost color. Try **Cool → Lagoon**, then set **Mix** to about 30% for a subtle tint. Raise it toward 100% for a stronger result. **Clear color style** removes the palette while keeping the filter adjustments.

**On a title**, choose **Text**, **Outline** or **Box** above the palettes, then click one square. For example, choose **Text** and the lightest Arctic swatch, then **Box** and the darkest one. Adjust **Inspector → Readability → Background box** to let the picture show through.

**On a shape**, choose **Fill** or **Outline** and click a swatch. Adjust the outline under **Inspector → Edges**. Imported pictures keep their original colors.

### Create a palette

Pause on a frame you like and choose **Color → Create palette → From preview**. FrameForge samples five colors from the displayed picture, including visible overlays. You can also start from the palette applied to your clip.

Click a swatch to change it or use **Reverse colors**. Name the set and click **Save palette**. Choose the new row under **Project** to apply it to video, or pick one of its swatches for a title or shape. Removing a set from the list leaves existing edits intact.

## Filters and color points

### Choose a filter or style

1. Select a video. Open **Effects → Filters** on the left to compare thumbnails, or **Inspector → Color → Filter** on the right to choose by name. Try **Honey** for warmth, **Noir** for high-contrast monochrome or **Dark for text** behind a title.
2. Under **Inspector → Color**, type a number and press Enter. Try **Brightness** at `0.25` and **Contrast** at `0.5`. Use arrow keys on a slider or hold Shift while dragging to make fine changes. Escape cancels a typed edit.
3. For a second layer of color, choose **Color style** and set **Style strength**. This is the same setting as **Mix** for a palette. A palette, included style and imported LUT share one slot. Selecting a new one replaces the previous style.

| Slider | What to watch in Preview |
| --- | --- |
| Brightness | Lighten or darken the whole picture. Check bright areas for lost detail. |
| Contrast | Increase the separation of dark and light areas, or soften it. |
| Exposure (EV) | Set exposure in 0.05-stop steps. +1 EV doubles linear light before clipping. |
| Shadows | Lift or lower dark areas without moving bright whites. |
| Midtones | Adjust middle brightness levels while keeping the endpoints fixed. |
| Highlights | Control the lightest areas. Detail clipped in the source cannot be recovered. |
| Tint | Move toward green or magenta to balance a color cast. |
| Saturation | Intensify colors or pull the slider down to remove color. |
| Warmth | Shift toward warmer or cooler tones. Check a neutral surface. |
| Fade | Lift dark areas for a washed-out look. |
| Vignette | Darken the edges to draw attention inward. |

**Filter choices.** Try Vivid, Warm or Cool for simple adjustments. Cinematic, Faded, Black & white and Noir change contrast or saturation. Honey, Glacier, Soft light, Sun bleach and Night drive combine tone and color changes. Dark for text dims the shot behind an overlay. Try Window light or High noon for difficult lighting, City lights or Deep sea for cool shadows, and Pearl mono for a softer black and white.

**Included styles.** The **Color style** menu includes all 21 built-in palettes plus Teal & orange, Golden hour, Moody, Old film, Night blue, Pastel and Silver. Choose **None** to clear the style.

**Import a LUT.** A lookup table maps input colors to new colors. Use **Media → Import** to select a 3D `.cube` file. Select the video and choose **Inspector → Color → Color style → Imported LUTs**. You can also click the table in Media with the video selected. FrameForge accepts sizes 2–65 with a standard 0–1 input range.

**Check the result.** Click the chart icon **Color scopes** above Preview. The three plots show red, green and blue levels. The circular plot shows color direction and strength. Watch how the dots move toward the center as you reduce saturation.

### Fade from color to black and white

1. On a fresh video, park the playhead where the fade should begin. Under **Inspector → Color**, click **Add color point** below **Vignette**.
2. Move a second later within the shot. Set **Saturation** to −100. This creates the next point. Play from before the first point to see the gradual change.
3. Use the arrows beside **Add color point** to revisit a point and the trash icon to delete it. To restore the color later, move forward and return **Saturation** to 0.

Once a clip has color points, slider and filter changes apply at the playhead. FrameForge blends all eleven values evenly between points. **Color style** and its strength apply to the entire clip.

**Before copying or resetting**, check what you want to keep. **Filter → None** returns the eleven adjustments to neutral at the current edit. **Reset color** clears the clip’s adjustments, style and color points. **Use on all video clips** copies the current look to other videos on unlocked tracks and clears their color points. The source clip keeps its points.

## Effects and transitions

### Apply a video effect

Select a video and open **Effects → Video** in the left library. Click **Pixelate**, **RGB split**, **Film grain**, **Mirror** or **Soft focus**. Adjust **Amount** above the thumbnails. Use **Remove video effect** to clear it. Each clip can combine one video effect with a filter and a color style.

### Install an effect pack

Open **Effects → Plugins**. Choose **Free starter pack**, then **Import pack** and select the downloaded `.ffpack.json` file. Select a video and click **Crisp detail**, **Paper relief**, **Infrared** or **Negative**. Adjust **Amount** to blend the effect into the shot.

You can download and share a pack from its header. Packs are stored in this browser. Each applied effect travels with your project even if you uninstall the pack. FrameForge supports its own data-only packs. Native Premiere Pro and After Effects plugins cannot run here. For a 3D `.cube` LUT, use **Media → Import**.

### Add a transition at a cut

1. Put two videos edge to edge on the same track. Select one and open **Effects → Transitions**.
2. Use **Cut → Before clip** or **After clip** to pick the join. If only one side touches another shot, only that side is available.
3. Click a thumbnail. **Cross-dissolve** blends the shots and their audio. **Fade through black** and **Flash through white** pass through a solid color. Other choices are **Wipe**, **Push**, **Zoom**, **Circle reveal**, **Blinds**, **Center split** and **Diagonal wipe**.
4. Select the **second** clip at the cut. Open **Inspector → Transition in** to change **Transition** or **Transition length** in seconds. Set the length to `0` or use **Remove transition** in the library for a plain cut.

The overlapping circles above the timeline add a cross-dissolve directly. New transitions last up to one second. If there is too little spare footage, FrameForge can shorten the shots to make room. Check the timing against music and captions afterward.

## Masks and blending

Place two videos on different tracks at the same time and select the upper one.

- **Inspector → Mask → Mask shape** reveals part of the upper shot. Choose **Rectangle**, **Circle or oval**, **Heart**, **Star** or **Diamond**. Use **Mask X/Y** to center it, then adjust width, height and **Soft edge**. **Hide the inside instead** cuts a hole. Choose **None** to remove the mask.
- **Inspector → Blend → Blend mode** mixes the upper picture with lower tracks. Try **Screen** or **Lighten** over dark footage, **Multiply** or **Darken** to deepen shadows, **Overlay** or **Soft light** for contrast, or **Difference** to compare layers. Return to **Normal** for ordinary layering.

## Titles and graphics

### Write and animate a title

1. Move the playhead where the title should start. Press `T` or click **Title** above the timeline. If the row is occupied, add another title track or move the new title to a free space.
2. In the right **Inspector**, replace the text. Press `Enter` for another line. Set **Start** and **Duration** in seconds or drag the title’s edges.
3. Under **Style**, set **Font**, **Size**, **Color**, alignment and position. For consistent results across computers use a font under **Same on every computer**. Choose **Hind Siliguri** for Bengali.
4. Under **Readability**, add **Shadow**, **Outline** or a **Background box**. Increase the outline or box amount to reveal its color control.
5. Under **Animation**, choose an **Entrance** and **Exit** and set their lengths. Try **Fade**, **Slide up**, **Zoom** or **Word by word**. For a custom path through the shot, use [Movement](#keyframes-and-movement).

### Add a quote, shape, sticker or picture

- **Timeline toolbar → Add a quote** (quotation marks) opens the online quote picker. Search by word or author, filter by **Topic** and click a quote to turn it into an editable title.
- **Timeline toolbar → Shapes and stickers** opens shapes and emoji. Choose Rectangle, Circle, Heart, Star, Diamond, Triangle, Line or Arrow, or click an emoji to insert a sticker. Adjust **Shape width**, **Shape height** and position in **Inspector → Style**. Use [Color](#color-palettes) for its fill.
- For a logo, choose **Add your own picture or logo** in the same dialog, or import a still image via **Media** and click it. Pictures keep their proportions. Use **Preview → Resize** to place it, then extend its timeline edges for as long as it should appear.

### Follow an object

Place a title, shape, sticker or logo above visible video. Set its start and duration first. Select the overlay and click **Inspector → Follow an object**. Preview jumps to the overlay’s first frame. Click a distinct feature on the moving subject. If the picker has keyboard focus, `Esc` cancels picking.

Tracking replaces the overlay’s movement with position keyframes. It follows position only. If tracking loses the subject, the overlay stays at the last tracked position. Correct the later [keyframes](#keyframes-and-movement) or use **Undo** and try a clearer feature.

## Subtitles

Open **Subtitles** (the captions icon above the timeline). Choose one of the following ways to make editable titles.

### Import an SRT or WebVTT file

Click **Import subtitle file** and choose an `.srt` or `.vtt` file. You can also use **Media → Import** or drop the file on the timeline. This works offline, even with silent video.

- Times count from the start of the sequence, regardless of the playhead. Cues snap to the nearest frame. Overlapping captions use additional title tracks.
- Keep the file within 5 MB and use UTF-8 or UTF-16 with a byte order mark. Text and line breaks carry over. FrameForge supplies the initial style and placement.
- **Undo** removes the whole import in one step. After saving, the project contains the caption text and timings.

### Generate subtitles from speech

1. Add a clip with speech. Under **Automatic subtitles**, set **Spoken language** to **English** or **বাংলা (Bengali)**.
2. Under **Listen to**, choose the track containing the voice to avoid background music, or use **Everything you can hear**. Click **Create subtitles**.
3. The first run downloads about 110 MB for English or 1.1 GB for Bengali. Bengali requires WebGPU. Recognition runs locally. **Cancel subtitles** stops a run. **Delete downloaded models** frees space when the models are stored.
4. Check names, numbers and timing. Click a caption to edit its text, **Start** and **Duration**. Drag either edge for small timing corrections.

**Restyle a caption track.** Select one caption and edit its [style and readability](#write-and-animate-a-title). Click **Use this style on the whole track** in the Inspector. This also copies placement and entrance/exit settings, so keep unrelated graphics on a different track. Repeat for any additional caption tracks. Visible captions are burned into the video. Hide their tracks to export a clean version.

## Speed and video tools

Select a video or audio clip. Near the top of the Inspector, open **Speed and volume** (**Speed** for silent video).

- **Speed** changes the clip in the finished edit. Use a preset or enter 25–800%. At 50% a two-second shot lasts four seconds. FrameForge preserves audio pitch. A longer video shifts later clips on its track. For standalone audio, move the next clip out of the way first.
- **Gradual speed** varies between half and double speed. Choose **Slow to fast**, **Fast to slow**, **Slow in the middle** or **Fast in the middle**, then **Start**. Check the new length and any neighboring transitions.
- **Play backwards** reverses both the picture and its sound. Click **Start** to make the reversed copy.
- The **Preview speed** menu below the monitor plays the edit at 0.25× to 2× for review. The **Loop preview** button repeats playback. Both leave the export speed unchanged.

### Edit a velocity curve

Open **Velocity graph** below **Gradual speed**. Drag the middle point down to **0.5×** to slow the middle of a shot while keeping both ends at normal speed. The horizontal axis follows the source from start to finish. The vertical axis multiplies the clip’s current speed by 0.25× to 4×.

Click empty space to add a point. Select a point and type **Source position** or **Point speed**, drag it, or use arrow keys. The two end points stay at the edges. Choose **Smooth** for gentle changes or **Linear** for a constant rate of change in speed across the source.

Check the estimated duration, then click **Apply velocity → Start**. FrameForge renders a local copy and stretches the sound with it. Slow motion repeats source frames. Check transitions and neighboring clips after a duration change.

The applied graph is saved with the copy. **Update velocity** uses the original source while the whole rendered range is selected. After trimming or splitting, a new graph applies to that portion of the rendered copy. Apply your changes before leaving the clip.

### Video tools in the Inspector

Select a video and scroll past **Mask** to **Video tools**. Choose a tool and confirm with **Start**.

| Button | How to use it |
| --- | --- |
| Remove background | Put another video on a lower track. Run this on the upper shot to keep people and reveal the background below. The first use downloads about 50 MB. |
| Steady the shot | Use on a shaky shot. Check the edges afterward, since the tool enlarges the image by 12% to hide moving borders. |
| Freeze this frame | Pause inside the clip on the frame to hold. The editor inserts a two-second silent still. Drag its edge to extend it up to ten seconds. Check the timing of other tracks. |
| Make a light copy | Use for a large video that stutters. Preview uses the smaller file and export uses the original. Choose **Delete light copy** when finished. |

Background removal, stabilization, freeze, gradual speed, reverse and noise reduction create new media. **Undo** restores the previous timeline edit. Keep originals and check processed clips before closing the project.

## Audio and sound effects

### Place sound at a cut

1. Click the ruler at the cut. Open **SFX** at the top of the left library.
2. Choose **Built-in** for eight offline effects, including **Air whoosh**, **Low impact** and **Camera shutter**. To use your own sounds, click **Import SFX** or drop one or more audio files onto the SFX panel. FrameForge accepts MP3, WAV, M4A, AAC, OGG and FLAC when your browser can decode them.
3. Under **Imported**, search by file name. Audio files already in **Media** appear here too. Click the triangle beside any sound to preview it and the square to stop. Importing or previewing a sound leaves the timeline unchanged.
4. Click **+** beside the sound to insert it at the playhead. FrameForge uses a free, unlocked, unmuted audio track or creates another if needed. You can layer sounds at the same cut.
5. Play across the cut. Drag the sound slightly earlier if you want its loudest moment to land on the cut.

Keep the original audio files with your project JSON. If an imported sound shows **Missing file**, click its link icon and choose the original file.

For your own music or narration, use **Media → Import**. Click the audio thumbnail to place it near the playhead or drag it to an audio track. Drag its edges to trim, or edit **Start** and **Duration** in the Inspector.

### Set levels and fades

| Scope | Where to change it |
| --- | --- |
| All sound | **Inspector → Sequence → Sequence audio → Include sound** or the speaker below Preview. These switches change track mutes and affect export. |
| One track | **Inspector → Sequence → Sequence audio**. Set the named track’s gain from 0 to 200%. |
| One clip | Select a clip with sound. Set **Speed and volume → Clip volume** from 0 to 200%. |
| Start or end of an audio clip | Select a standalone audio clip. Under **Fades**, enter **Fade in** and **Fade out** lengths in seconds. |
| Part of a clip | Use **Volume at playhead** and the point controls in **Speed and volume**. |

**Make a short volume dip.** On a fresh clip, click **Add volume point** at 100% just before a line of dialogue. Move forward and set **Volume at playhead** to 30%. At the end of the line click **Add volume point** to hold 30%, then move forward and restore 100%. Play through all four points. Drag points in the volume graph to fine-tune the fades. Use the arrows and trash icon to delete one point, or **Remove volume changes** to clear them all.

## Speech and music

### Improve a voice recording

Select the clip with the voice and open **Inspector → Speed and volume**. Try **Clearer voice** to reduce rumble and emphasize speech. **Set a good volume** measures the clip and adjusts its level. For a steady fan, hiss or hum, choose **Remove noise → Start**. It works best when there are short pauses to sample.

### Cut silent parts

In the timeline toolbar, click **Cut silent parts**. Choose **Voice** and a minimum pause of 0.5, 0.8 or 1.5 seconds. Click **Find silent parts**, review the count and total time, then click the button showing how many parts will be cut.

Selecting a specific voice track keeps separate audio tracks such as music continuous. **Everything you can hear** cuts across the mix. Video and titles move with the cuts. Unlock affected tracks first. Play back the joins and use **Undo** if needed.

### Lower music under speech

Put music on an unlocked audio track and speech on a separate video or audio track. Click **Lower music under speech** above the timeline. Choose **Music**, **Voice** and how quiet the music should get. Click **Lower the music**. This replaces volume points on the music track. Run it again if you move the voice or music.

## Save and restore

| Goal | Steps |
| --- | --- |
| Keep editing in this browser | Changes autosave. Press `Cmd/Ctrl + S` to save immediately and look for **Saved locally** beside the name. |
| Reopen a project | Click the **Open project** folder and choose a name under **Saved in this browser**. |
| Back up the edit | Click **Download project JSON** in the top toolbar. Keep the `.frameforge.json` file with your source videos, audio, images and imported color tables. |
| Restore a backup | Choose **Open project → Open project JSON**. In **Media**, click each missing item marked **Relink** and choose the corresponding file. |
| Remove a saved project | Open another project first. In **Open project**, click the trash icon beside the old one. Confirm **Delete project & unused media** only after checking your backup. |

**Relinking a file.** Use the same file you imported. FrameForge checks file size, type, duration and video dimensions. For video or audio, scroll to **Source details** at the bottom of the Inspector to check the clip’s file size.

**What the backup contains.** JSON stores the edit decisions, title text and timing. Media files are separate. Built-in SFX can regenerate. A processed copy created inside the editor can be difficult to replace elsewhere. Before clearing storage, check that the restored project plays and keep a finished video export too.

Browser storage can be cleared or evicted. Different profiles, the local HTML file and a hosted site can have separate libraries. Avoid editing one project in two tabs. Older projects convert when saved. Keep a backup before moving to a newer editor.

## Export a video

**Export an older HD project in 4K.** With the original 4K clips linked, choose **Export → Resolution → 4K UHD**. Check for **3840 × 2160** (wide) or **2160 × 3840** (vertical). FrameForge renders from the source files. Enlarging a previously exported HD file cannot recover lost detail. Square and other shapes keep their proportions and show their pixel dimensions.

1. Review the sequence from the beginning. Check the last frame, title visibility and the mute and solo buttons. Use **Inspector → Sequence** to adjust dimensions or frame rate before exporting.
2. Click **Export** at the top right. Enter a **File name** and check **Resolution**. The default matches your sequence. Changing it here affects only this export.
3. Choose **Format**. Try **MP4 · H.264** with AAC audio for a general-purpose video. **WebM · VP9** or **WebM · VP8** use Opus with audio. The menu lists formats your browser can encode for these settings.
4. Keep the recommended **Video bitrate** or choose a target between 2 and 100 Mbps. For 4K UHD, FrameForge starts at 45 Mbps up to 30 fps and 60 Mbps above 30 fps. Higher rates usually produce larger files. Check **Include audio** if you want sound.
5. Click **Start export**. Keep the tab open through encoding and validation. **Cancel export** stops the job without changing your edits.
6. At **Export ready**, click **Download video** before **Done**. Open the downloaded file and check the picture, sound and captions.

## Keyboard shortcuts

Use `Cmd` on Mac or `Ctrl` on Windows and Linux. Click outside any text or number field before using a shortcut.

| Action | Default keys |
| --- | --- |
| Play or pause | `Space` |
| Step one frame | `←` or `→` |
| Beginning or end | `Home` or `End` |
| Split or add a title | `S` or `T` |
| Duplicate | `Cmd/Ctrl + D` |
| Delete or leave a gap | `Delete` or `Backspace`. Hold `Shift` to leave a gap on video. |
| Undo or redo | `Cmd/Ctrl + Z` or `Cmd/Ctrl + Shift + Z` |
| Save locally | `Cmd/Ctrl + S` |
| Zoom the timeline | `+` or `=` to zoom in, `-` to zoom out |
| Find a command | `Cmd/Ctrl + K` |
| Keyboard shortcuts and browser support | `?` |

**Find a command.** Click the magnifying glass or press `Cmd/Ctrl + K`. Type a word such as `subtitles` or `silence`, use the arrow keys and press `Enter`. For settings inside a selected clip, such as **Keyframes**, use the [tool finder](#find-a-tool).

**Change a shortcut.** Click the keyboard icon, click a shortcut and press the new keys. Press `Esc` to cancel, or use the reset arrow to restore a default. Each combination can belong to one command.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| No Color or Effects tab | Use **Show media library** on the top toolbar. Look above **Files**. On a portrait tablet, look below Preview. |
| Inspector only shows the sequence | Click the actual clip on a track. Use **Show inspector** if the panel is hidden. Scroll inside it for **Movement** and **Transform**. |
| No keyframe controls | Select a visual layer, unlock the track and set **Movement → Keyframes**. Move the playhead inside the layer, before its end. |
| Resize handles are missing | Show and unlock the visual track. Pause away from a transition and click **Resize**. Try the slider or return Preview to **Fit**. |
| Only Transitions appears under Effects | Video effects and grading require WebGL 2. Open the keyboard icon → **Browser capabilities** and check graphics support in desktop Chrome. SFX needs WebCodecs. |
| Transition buttons are dimmed | Move the two video clips together on one unlocked track. Pick the join from **Cut**. |
| Sound is missing | Check the speaker below Preview, track mute and solo, track gain, clip volume, volume points and **Include audio** in Export. |
| Export is disabled or no format appears | Add a clip to the timeline. Check the file name, reconnect missing media and let the codec check finish. Try a different bitrate or desktop Chrome. For silent video, turn off **Include audio**. |
| A project seems to have disappeared | Return to the same browser profile and site or portable file. Use **Open project** and check the local list before restoring JSON. |

**Offline use.** The portable HTML works locally. On the hosted editor, use **Install as an app** when Chrome offers it. The quote picker needs a connection, and speech recognition and background removal need initial downloads. Processing stays on your device. Desktop Chrome is the primary target. Phones are unsupported.

[Back to the tool finder](#find-a-tool)
