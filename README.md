# Hill Country Ride

A 3D bicycle game in the browser. Ride 1.7 km through Sri Lanka's hill country: tea estates, a factory, a village, a waterfall, a stone bridge, misty forest and a summit at dusk. A ride takes 3 to 5 minutes. There is nothing to download and no account.

All geometry, textures, characters, animation and sound are generated in code. There are no model, image or audio files. The only library is [Three.js](https://threejs.org) 0.186.1 (MIT), kept in `vendor/`.

## Play on your computer

You need [Node.js](https://nodejs.org) 20 or newer. The page must be served, so opening `index.html` directly will not work.

    npm start      # then open http://127.0.0.1:8080
    npm test

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Pedal | W or ↑ | Pedal |
| Sprint | Shift | Sprint |
| Steer | A, D or ←, → | Slide the pad |
| Rear brake | S or ↓ | Rear brake |
| Front brake | F | Front brake |
| Jump | Space | Jump |
| Bell | B | Bell |
| Pause | P or Esc | Pause button |

## Scoring

1 point a metre, king coconut 50, hidden flag 100, clean jump 25, dog escaped 150, finish 1,000, and 10 for each second under 5 minutes. A crash costs 200 and being caught by a dog costs 100. The score never goes below 0.

## Put it online with GitHub Pages

1. Create an empty repository on GitHub and push this folder to its `main` branch.
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions**, choose **Test and deploy to GitHub Pages** and press **Run workflow**. Later pushes to `main` deploy by themselves.

Paths are relative, so it works from any address. For a shared leaderboard, follow [`supabase/SETUP.md`](supabase/SETUP.md).

## Where things are

| Files in `js/` | What they do |
|---|---|
| `route`, `terrain`, `course` | The road's line, the land around it, and where obstacles and rewards sit |
| `physics`, `hazards`, `dogchase`, `score`, `sim` | The game rules at a fixed 60 steps a second. No graphics code, so tests run the same files |
| `textures`, `ground`, `water`, `sky`, `flora`, `props`, `post`, `gfx` | The scenery, weather, light and image effects |
| `sdf`, `rig`, `people`, `animals`, `bike`, `rider` | Characters built from blended volumes, their bones and movement |
| `main`, `ui`, `input`, `audio`, `quality`, `leaderboard`, `config` | Start-up, screens, controls, sound, quality levels and scores |

Add `?q=low`, `?q=medium` or `?q=high` to the address to force a quality level, or `?bot=1` to watch it ride itself.
