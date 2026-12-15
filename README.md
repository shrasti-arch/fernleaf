# Fernleaf

A personal notebook app for journals, notes and documents. It runs in the browser, installs on Android, iPhone and Windows, and works offline.

- Plain HTML, CSS and JavaScript: there is nothing to build. Host the folder as it is, for example on GitHub Pages.
- Notebooks are stored on the device, in the browser's IndexedDB. They are never part of this code.
- Sync (`js/sync.js`) is optional and uses a private app folder in the owner's own Google Drive. `js/config.js` holds the public client ID. No client secret is used, and none should ever be added.
- `sw.js` lists every file and carries a version name. After changing any file, change the name in `sw.js` so that devices pick up the update.
- `js/editor.js` is the writing page, `js/draw.js` the pens, `js/sound.js` the pen sounds, `js/pdf.js` import and export, `js/app.js` the shelf and menus, `js/db.js` storage.

Libraries in `vendor`: perfect-freehand (MIT), pdf-lib (MIT), PDF.js (Apache 2.0). Fonts are under the SIL Open Font License, except Homemade Apple and Special Elite (Apache 2.0).
