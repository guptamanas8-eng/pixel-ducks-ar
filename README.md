# Pixel Ducks AR

A retro duck hunt in your own room, played in the phone's browser. The back camera fills the screen, the phone's
motion sensors track where it points, and pixel ducks fly around you at fixed places in the room. Turn the phone to
find them, put the crosshair on one and tap to shoot.

## How it plays
- Hold the phone sideways. Allow the camera and motion when asked.
- Each round releases 10 ducks, two or three at a time. Hit enough of them to clear the round; they get faster.
- Arrows on the screen edge point to ducks you can't see.
- 20 bullets per magazine. Tap **RELOAD**, or it reloads when empty.
- Golden ducks are faster and worth 5x. Three hits in a row doubles points, five triples them.
- Your best score is saved on the phone. **Challenge a friend** shares your score with a link.

Without a camera it plays over a pixel sky; without motion sensors you drag the screen to look around
(on a computer, the arrow keys look and the space bar shoots).

## Running it
It's a static site with no build step. The camera and motion sensors only work over **https**, so host it on any
static host (Vercel, Netlify, GitHub Pages) or test locally on `http://localhost`:

```
python3 -m http.server 8000
```

## Files
- `index.html`: screens and styles
- `js/game.js`: orientation tracking, ducks, shooting, smoke, HUD
- `js/gun.js`: the pistol and muzzle flash
- `js/sfx.js`: sounds, generated with Web Audio (no audio files)
- `sw.js`, `manifest.webmanifest`, `icon.svg`: offline play and "add to home screen"
- `fonts/`: Press Start 2P (SIL Open Font License, see `press-start-2p-OFL.txt`)
