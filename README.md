# Magma Bolometer

[G1002] Strategy | Medium. Aim-driven basalt-crust bolometer game.

Navigate volcanic lava tubes, aim a radiant sensor at hidden bolometer assemblies and map every heat source before the turns run out. Only a rotating spotlight cone lights the dark chambers, and basalt vents crust over and block your sensor.

## Run

No build. Open `index.html` in a browser, or serve the folder:

```
python -m http.server 8000
```

## Controls

| Input          | Action                                 |
| -------------- | -------------------------------------- |
| WASD / arrows  | Move (1 AP)                            |
| Mouse          | Aim sensor                             |
| Click          | Scan along bearing (1 AP)              |
| Space          | End turn                               |
| R              | Restart chamber                        |
| H / M          | How to play / mute sound               |
| Enter or click | Start, then "Next Chamber" after a win |

**Phone / tablet:** drag on the map to aim, press 📡 Scan to scan, use the on-screen arrow pad to move.

## Rules

- 2 action points per turn; spotlight rotates 40 deg each turn.
- A scan shows heat 0-100% on that bearing. Lock a source by aiming within 5 deg, range 9, clear line of sight.
- Glowing vents are decoy heat and burn the probe when adjacent (hull 3). Crusted vents are solid and block rays. Vent timers show only when lit; remembered state can go stale.
- Score: 100 per source, 10 per turn left, 50 per hull left.
