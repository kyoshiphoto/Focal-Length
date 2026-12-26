# Focal length match

A browser app for real estate and interior photographs. It corrects lens distortion, then reframes a photo to match a common 35mm focal length or the view of a medium or large format camera. Photos are processed in the browser and are not uploaded.

## Run it

```
python3 -m http.server 8000
```

Open http://localhost:8000 in a current version of Chrome, Edge, Safari or Firefox. There is nothing to install or build.

## What it does

- **Focal length:** 14 to 50 mm presets on 35mm, plus a slider. Focal length is read from the photo's EXIF data when it is there.
- **Formats:** 44 × 33 digital, 6 × 4.5, 6 × 6, 6 × 7, 6 × 9, 4 × 5, 5 × 7 and 8 × 10, each with its own common lenses.
- **Distortion:** barrel, pincushion and moustache curves, leaning walls, level, and stretched wide-angle edges.
- **Tracing:** click along a bent edge, or along two walls, and the correction is worked out.
- **Saving:** JPEG or PNG, one photo or all of them as a zip.

## Limits

- A longer focal length is a crop, so it has fewer pixels. The app shows how many are left.
- A photo holds nothing beyond its own edges. Going wider fills with white, black or mirrored edges.
- The camera position can't change, so near and far objects keep their relative sizes.
- RAW and TIFF files are not supported. Saved files do not keep camera metadata.

## Files

| File | Purpose |
| --- | --- |
| `lens.js` | Formats, lens geometry, tracing and EXIF reading. No page code. |
| `render.js` | Draws the corrected photo with WebGL 2. Repeats the geometry in `lens.js` as a shader. |
| `index.html` | Interface and saving |
| `room.jpg` | Computer-made sample room, 17 mm with known distortion |
| `test/` | Geometry tests, run with `node --test` |
| `tools/sample-room.c` | Program that rendered the sample room |

`lens.js` is separate so a standalone app or Photoshop plugin can reuse it. Change the geometry in `render.js` at the same time.
