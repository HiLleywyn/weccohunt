# Wecco Hunt

A modern duck-shooting gallery for the browser. Ducks burst out of the reeds, you get a few shells, and you need to hit enough of them to reach the next wave.

No build step and no dependencies: open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Modes

- **Classic**: 12 ducks per wave, released in flights of 2 (3 from wave 5). Each flight gives you one more shell than there are ducks. Hit the wave's quota (7 rising to 10) or it's game over. Clearing all 12 earns a perfect-wave bonus.
- **Time Attack**: 60 seconds, a six-round magazine and endless ducks. Reload with `R`, right-click or the on-screen button. Golden ducks add 3 seconds.

## Scoring

| Duck    | Points | Notes                         |
| ------- | -----: | ----------------------------- |
| Mallard |    500 | Steady flyer                  |
| Teal    |  1,000 | Faster (from wave 2)          |
| Redhead |  1,500 | Fast and erratic (from wave 4)|
| Golden  |  3,000 | Rare, very fast, glows        |

- **Streaks**: every 3 consecutive hits raises the multiplier (up to x5). A miss resets it.
- **Double / triple**: drop more than one duck with one shot for +1,000 per extra duck.
- Best scores per mode are saved in your browser.

## Controls

| Action        | Input                          |
| ------------- | ------------------------------ |
| Shoot         | Click / tap                    |
| Reload        | `R`, right-click, reload button (Time Attack) |
| Pause         | `P` or `Esc`                   |
| Sound on/off  | `M`                            |

## What's in it

- `index.html`: page shell and menus
- `style.css`: menu and overlay styling
- `game.js`: the whole game (canvas renderer, duck AI, modes, HUD and synthesised sound effects via Web Audio, so there are no asset files)

The sky shifts from morning to golden hour, sunset and twilight as you progress.
