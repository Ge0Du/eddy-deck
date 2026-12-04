# Eddy current deck (web presentation)

Static site. No build step.

## Run locally
    python3 -m http.server 8000     # then open http://localhost:8000
(Opening index.html directly from disk will not load the 3D models; it needs a local server.)

## Publish on GitHub Pages
1. Create a repo (for example `eddy-deck`) and push the contents of this folder to `main`.
2. Repo → Settings → Pages → Source: "Deploy from a branch", Branch: `main` / `(root)`.
3. The deck appears at `https://<username>.github.io/eddy-deck/` after a minute.

## Presenting
- → / space / click: next. ← / click left edge: back.
- N: speaker notes. F: fullscreen. C: hide the yellow placeholder styling.
- `#5.2` in the URL jumps to slide 5, step 2.

## Things to edit
- `js/config.js`: inverter names, dates, colours, **positions in the car (currently placeholders)**, frequency presets.
- `index.html`: slide text. Yellow dashed fields (`class="tbd"`) are test data to fill in.
- `models/`: GLB files. Convert new STEP files with the script in the reply, or export glTF/GLB from SolidWorks/Fusion.
