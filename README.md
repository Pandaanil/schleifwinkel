# Tilty

Status: 2026-12-28 · tested in desktop Chrome with a simulated sensor and a simulated Bluetooth link, **never with the real sensor**.
**Next:** connect the real board, then sharpen with it and check stroke count, change of side and sound.

- `core.js` measuring logic (angle, mounting, zero, sides, strokes, balance, report, frame parser, simulator), no DOM
- `measure.js` the Measure page: angle gauge, level and their calibration
- `sensor.js` Web Bluetooth link with reconnect; its UUIDs are our own and the firmware must match them
- `app.js`, `index.html`, `style.css` user interface (English) · `dial.js` protractor drawing · `sound.js` tones
- `sw.js`, `manifest.webmanifest` make it installable and usable offline. **Raise `CACHE` in `sw.js` with every release**, or phones keep the old files.
- Test: `node --test` · Run: serve this folder on `localhost` or HTTPS, not from `file://`

How it decides:
- **Side:** the arrow points to the tip, so the sign of the roll tells which face is on the stone. It counts after 0.5 s between 3 and 45 degrees.
- **Balance:** seconds on target per side. Strokes are only shown, because long blades are sharpened in sections. While sharpening it only speaks up on the side that has to catch up; the report draws it on the edge.
- **Angle:** whole degrees that hold still while sharpening (`steady`), tenths only in reports and the wedge. Each knife keeps the angle set last.
- **No stones on purpose:** only the angle last used for each knife matters.
- **Sound:** silent within the tolerance, then stronger up to 4 degrees beyond it; high is too steep, low too shallow. Four sounds and a volume to choose from. A short wobble stays silent.
- **Mounting:** the chip's direction in the housing is not documented, so a one-time setup finds it from two poses. A third pose separates the sensor's own error from the tilt of the table.
- **Tilted stone:** if the tip points the other way after the change of side, the tilt changes its sign. The setup asks for this habit.
- **Measure, angle:** the angle between two directions of up, so it does not matter which way the sensor tilts. Turning it about the vertical is invisible to gravity.
- **Measure, calibration:** zeroing does not remove the chip's zero error once the angle gets large, so half a turn on a table finds it once (`findBias`). The firmware learns the third axis.
- **Measure, level:** lying or hanging it shows both directions, standing it shows how far off plumb the face is. Tenths, calmed over 0.3 s.

`archivo.woff2` is Archivo, copyright the Archivo Project Authors, SIL Open Font License 1.1.
The motion frame layout follows the MIT-licensed AngleGenie SDK, copyright (c) 2026 Seattle Ultrasonics
(https://github.com/seattleultrasonics/AngleGenie-SDK).
