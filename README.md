# Focal length match

A browser app for real estate and interior photographs. It corrects lens distortion, then changes the focal length by moving the camera virtually, matching common 35mm, medium format and large format lenses. Photos are processed in the browser and are not uploaded.

## Run it

```
python3 -m http.server 8000
```

Open http://localhost:8000 in a current version of Chrome, Edge, Safari or Firefox. There is nothing to install or build.

The first camera move downloads about 47 MB (the depth model and its runtime), which the browser can then keep.

## What it does

- **Focal length with a camera move:** the camera moves virtually so the subject keeps its size while the perspective changes, as when you step back and zoom in. "Stay put" crops instead.
- **Generated areas:** floors, walls and ceilings are extended in correct perspective from the same photo. Smaller gaps are filled with matching pieces. "Show generated" marks them, and a black and white mask can be saved for retouching, for example with Photoshop's Generative Fill.
- **Other angles:** add other photos of the same room, one by one or from a folder gallery. The app works out where each was taken from and fills hidden areas with their real pixels before generating anything. Up to 8 can be added; the best 3 are used.
- **AI fill (preview):** a model list and token prices with sample values. Only Built-in works. The others need a server, planned for the web app; the list is `ENGINES` in `index.html`.
- **Room plan:** draw an arrow for where a photo was taken and what it faces (left/right or north/south) to help when a photo isn't matched by itself.
- **Formats:** 35mm, 44 x 33 digital, 6 x 4.5, 6 x 6, 6 x 7, 6 x 9, 4 x 5, 5 x 7 and 8 x 10, each with its own common lenses.
- **Shift:** up to 10% up, down or sideways.
- **Distortion:** barrel, pincushion and moustache curves, leaning walls, level, and stretched wide-angle edges.
- **Focal length detection:** read from EXIF, or worked out from the corners of the room when missing.
- **Reset** on every control and section.
- **Saving:** JPEG or PNG, one photo or all of them as a zip.

## Limits

- Thin objects such as stool legs and taps can bend or break up in larger moves. Small steps look best.
- Generated areas are plausible, not real. Check them before using a photo to represent a property.
- Outlines are worked out on a map 1400 px wide, so they are softer than the rest of a very large export.
- Other angles need plenty of the same objects in view. Photos from the opposite side of a room usually won't match, and their lens curve isn't corrected.
- RAW and TIFF files are not supported. Saved files do not keep camera metadata.

## Files

| File | Purpose |
| --- | --- |
| `lens.js` | Formats, lens geometry, shift, tracing and EXIF reading. No page code. |
| `move.js` | Surfaces, room calibration, camera move and fill. No page code. |
| `match.js` | Finds shared points between two photos and works out the second camera's position. No page code. |
| `engine.js` | Background worker that runs the depth model and `move.js` |
| `render.js` | Draws the result with WebGL 2. Repeats the geometry in `lens.js` as a shader. |
| `index.html` | Interface and saving |
| `model/` | Depth Anything V2 Small, 8-bit, in two parts (Apache 2.0), and ONNX Runtime Web 1.22.0 (MIT) |
| `room.jpg` | Computer-made sample room, 17 mm with known distortion |
| `test/` | Geometry tests, run with `node --test` |
| `tools/sample-room.c` | Program that rendered the sample room |

`lens.js`, `move.js` and `match.js` are separate so a standalone app or Photoshop plugin can reuse them. Change the lens geometry in `render.js` at the same time.
