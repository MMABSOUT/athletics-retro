# ATHLETICS '84

A crisp 1984 retro pixel-art Track & Field arcade game built with zero dependencies using pure HTML5 Canvas, ES Modules, and Web Audio chiptune synthesis.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MMABSOUT/athletics-retro)

## Overview

Step onto the sunlit tartan track and chase Olympic glory across four classic events—either individually in **Quick Event** mode or back-to-back in **Decathlon Mode** for a medal and a spot on the local arcade leaderboard.

- **640×360 pixel-art stadium** with animated cheering spectators, dynamic wind, photo-finish flashes, dust bursts, and parallax grandstands.
- **Vintage scoreboard cabinet UI** with emerald/amber LED readouts, crisp arcade scaling, and tactile touch/mouse buttons for mobile and desktop.
- **Procedural Web Audio sound engine** featuring starter pistols, footsteps, hurdle clanks, sand landings, crowd cheers, and record fanfares.
- **Persistent local records** tracking Personal Bests, World Records, and top Decathlon leaderboard initials via `localStorage`.

## Events & Controls

| Event | Controls | Attempts | World Record |
| --- | --- | --- | --- |
| **100M Dash** | Alternate `A` / `D` (or `◄` / `►`) to sprint · `SPACE` to start | 1 (up to 2 false starts) | `9.58s` |
| **Long Jump** | Alternate `A` / `D` (or `◄` / `►`) to run · Hold & release `SPACE` to set angle & leap | 3 (best mark counts) | `8.95m` |
| **110M Hurdles** | Alternate `A` / `D` (or `◄` / `►`) to sprint · `SPACE` / `▲` / `W` to jump hurdles | 1 (up to 2 false starts) | `12.80s` |
| **Javelin Throw** | Alternate `A` / `D` (or `◄` / `►`) to build speed · Hold & release `SPACE` to aim & throw | 3 (best mark counts) | `98.48m` |

> **Tip:** Alternate Left (`A`, `Z`, `◄`) and Right (`D`, `X`, `►`) rhythmically for maximum sprint power. On mobile or mouse, use the tactile arcade push-buttons below the screen.

## Scoring & Medals

Each event awards up to **1200 points** on a classic decathlon-inspired curve (World Record ≈ 1100–1200 pts, qualifying mark ≈ 700 pts, foul = 0 pts).

In **Decathlon Mode**, your total across all four events determines your medal:
- **GOLD**: 3200+ pts
- **SILVER**: 2600+ pts
- **BRONZE**: 2000+ pts
- **FINALIST**: Under 2000 pts

## Local Development

Because the game uses native ES Modules, serve the folder over HTTP:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser. No install or build step required.

## Project Structure

```text
├── index.html          # Arcade cabinet shell, scoreboard HUD & overlays
├── styles.css          # Vintage 1984 Olympic scoreboard & cabinet styling
├── vercel.json         # Static deployment config
└── src/
    ├── constants.js    # Events, palette, scoring curves & formatting
    ├── state.js        # LocalStorage records & leaderboard state
    ├── audio.js        # Web Audio API retro SFX synthesizer
    ├── input.js        # Keyboard & tactile touch input handler
    ├── sprites.js      # Pixel-art stadium, athlete & HUD canvas renderers
    ├── hud.js          # Safe DOM scoreboard & overlay renderers
    ├── main.js         # Game loop, attract mode & screen state controller
    └── events/
        ├── dash100.js
        ├── longjump.js
        ├── hurdles110.js
        └── javelin.js
```

## License

MIT
