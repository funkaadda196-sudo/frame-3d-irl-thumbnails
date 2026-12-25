# FRAME 3D — Spatial Gallery of IRL Thumbnails

A zero-build, deploy-ready interactive 3D photography gallery built with **Three.js**, **HTML5**, **Vanilla CSS**, and **ES Modules**.

## Features
- **Physical 3D Lightbox Frames**: Anodized metallic housings, chamfered brass trims, glossy emissive prints, ambient color-matched halos, and faded floor reflections.
- **4 Spatial Layouts**: Smooth spring-animated transitions between `Ring`, `Arc`, `Helix`, and `Corridor`.
- **3 Lighting Moods**: `Darkroom`, `Atrium` (daylight), and `Dusk` twilight.
- **Creator Inspector & Hook Overlay**: Click any frame to fly straight to it, view camera/exposure/grade notes, save the frame, or press `H` to toggle YouTube/IRL title-hook overlays.
- **Upload Your Own Frame**: Click **Add Frame** to drop any 16:9 image locally into the 3D gallery with auto-sampled ambient halo lighting (no backend required).
- **Keyboard & Touch Ready**: Drag to orbit, scroll/pinch to zoom, `←` / `→` to step through frames, `Space` to toggle auto-orbit, `H` for hook overlays, `Esc` to close focus mode.

## Deploy Anywhere (Zero Build Step)

### 1. Local Preview
```bash
cd irl-thumbnails-3d
python3 -m http.server 4173
```
Open `http://localhost:4173`.

### 2. GitHub Pages
1. Push this folder to a GitHub repository.
2. In **Settings → Pages**, select **Deploy from a branch** (`main` / `/ (root)`).
3. `.nojekyll` is included so all ES modules and assets serve cleanly.

### 3. Vercel / Netlify / Cloudflare Pages
Drag-and-drop this folder (or connect the GitHub repo) with **no build command** and output directory `.`.

## Customizing Thumbnails
Add your images to `./assets/` and update [`data/thumbnails.js`](./data/thumbnails.js).
