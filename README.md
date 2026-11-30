# Aviatrix 37

An unofficial browser adaptation inspired by the Aviatrix board game. Choose one of three aircraft, cross thirteen hex-map legs, and balance fuel, damage, fatigue, and time.

The original version was vibe coded using GPT4.0 as a test of its capabilities.

[Play the original board game](https://plaay.com/shop/plaay-now/aviatrix-37).

## Play

Open `index.html` in a modern browser. No installation, build step, account, or network connection is required. Alternatively, run `python -m http.server 8000` in this folder and open `http://localhost:8000`.

Choose your aircraft, mode, and seed, then select **Begin expedition**. The optional first-flight briefing explains the controls. **Flight manual** stays available throughout the game.

- Roll for takeoff or flight. Every flight roll costs one fuel die and one time unit.
- Click highlighted adjacent hexes to spend movement. Use **End movement** to discard remaining movement before rolling again.
- Reach the rightmost column to advance. Complete all thirteen legs; finish in fewer than 360 time units for the ahead-of-clock ending. Finishing after the target is still a win.
- Land at runway hexes to repair, refuel, and rest. Landing ends movement. Arriving with zero fuel uses the emergency-landing table.
- Wind currents restore one fuel, up to your aircraft's tank capacity, and end movement. Each current can be collected once per leg.
- Damage blocks flight rolls at or below its value. Review the aircraft reference for takeoff, low flight, cruising, and landing outcomes.

## Modes and rules

**Standard** uses full damage and fatigue. After twelve flight rolls without rest, check fatigue; repeat every six flight rolls. The first check is unsafe on 6, and the unsafe range expands after every passed check. Rest at an airport to reset it.

**Practice** adds airports, uses cheaper repair bases, disables fatigue, and reduces each damage check by one, to a minimum of zero. Records are separate for each aircraft and mode.

On a risky flight roll, choose the rolled movement with a damage check or two moves without that additional check. Low-flight rolls of 5 or 6 instead check damage and grant no movement. Consecutive flight rolls of 3 or 4 cause turbulence. Each preceding 6 in a damage check adds one damage and another roll; a terminal 4 or 5 adds one more damage.

Airport services spend time:

- **Repair:** remove one damage for the airport's repair base multiplied by a d6.
- **Refuel:** fill the selected aircraft's tank. A terminal roll of 1-4 costs one time; 5 costs two. Each preceding 6 doubles the cost.
- **Rest:** clear fatigue for two time plus two for each preceding 6.

These are this adaptation's rules, not a claim of exact official board-game fidelity. The DC-2 emergency table now assigns double damage checks to rolls 5-6, resolving an overlapping range. Low flight uses its own displayed table rather than applying an additional hidden cruising-table check.

## Replay and accessibility

Seeds reproduce maps and gameplay dice. The same seed, mode, aircraft, and decisions reproduce a flight; maps within a mode do not depend on the aircraft. Replay from the expedition report, or enter a seed during setup. The address also contains the seed, mode, and aircraft for reuse. Different choices can consume different rolls and change the result.

Personal bests and briefing/fast-roll preferences use browser-local storage when available. Reports compare completion times for the selected aircraft and mode, including the current seed's best completion. There is no mid-flight save. Browser storage restrictions do not prevent play.

Controls support Tab, Enter, and Space. Arrow keys move focus around the chart. Focus or hover a tile to inspect it. Narrow screens scroll the map horizontally; aircraft positioning updates on resize.

Normal dice rolls use a single 2D sprite that travels, bounces, and spins across the board. It settles upright on the actual face, with the numeric result also shown beside it. Enable **Fast roll** in setup or the cockpit to retain the compact cockpit-die animation. Reduced-motion preferences skip rolling motion. Cosmetic animation never consumes gameplay randomness; the roll preference is saved between visits and migrates the earlier Quick rolls preference.

Pop-ups appear over the game board. Damage reports name the affected part and describe the incident, alongside damage gained, total damage, and the flight rolls now blocked. Landing incidents can damage the landing gear, flaps, tailwheel, wingtip, or wheel brake; flight incidents can affect the rudder, aileron, elevator, engine mount, wing root, or cowling. These descriptions are flavor: all damage still uses the same total and rules.

Poor service rolls describe setbacks such as seized bolts, late parts, jammed fuel pumps, clogged filters, noisy engines, and bunkhouse mosquitoes, alongside the exact extra time and current cost. Flavor is deterministic and does not consume gameplay dice. Notifications are non-modal and dismissible, pause dismissal during an action, open dialog, hover, or keyboard focus, and retain the details in the flight log. If the board is offscreen when a notification arrives, it scrolls into view.

Hover or keyboard-focus an aircraft card in the plane-selection screen to preview its complete roll chart. On touch screens, selecting a card exposes the chart. During gameplay, open **Aircraft roll reference** in the cockpit to consult the selected plane's chart. The board aircraft has no hover chart. All charts use the same action tables as gameplay.

Aircraft cards and the map use distinct original SVG plan views. These are stylized, historically informed illustrations rather than technical drawings or exact replicas of a specific aircraft's paint scheme. Reference collections: [Douglas DC-2, Museum of Flight](https://www.museumofflight.org/exhibits-and-events/aircraft/douglas-dc-2), [Boeing 247-D, Smithsonian](https://airandspace.si.edu/collection-objects/boeing-247-d/nasm_A19540069000), and [F2A Buffalo, Naval History and Heritage Command](https://www.history.navy.mil/content/history/museums/nmusn/explore/photography/aircraft-us/aircraft-usn-f/f2a-buffalo.html).

## Development

The project is buildless plain HTML, CSS, and JavaScript:

- `planes.js`: aircraft and outcome data shared by browser and tests.
- `engine.js`: DOM-free deterministic rules and curated map generation.
- `game.js`: rendering, interaction locking, animation, dialogs, and local records.
- `index.html` / `style.css`: screen structure, SVG symbols, and responsive styling.
- `tests/engine.test.js`: rule, map, replay, and complete-expedition scenarios.
- `agent.md`: implementation guidance for future agents.

With a recent Node.js version, run:

```sh
node --check planes.js
node --check engine.js
node --check game.js
node --test tests/engine.test.js
```

No npm dependencies are required. Browser checks should cover selection, both risk choices, services, repeated clicks, level transitions, replay, narrow layouts, and keyboard focus. Full-expedition tests use fixed safe rolls to isolate progression correctness; they do not establish balance or win rates.
## License

This project is licensed under the **Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)** license.

**You are free to:**

- **Use** the code for personal and educational projects.
- **Modify** the code to suit your needs.
- **Distribute** the code, provided you follow the attribution requirement.

**You are not allowed to:**

- Use the code for **commercial purposes**, including selling, monetizing, or incorporating it into a paid product or service.

**Attribution requirement:**
Any use or derivative of this project must give clear credit to **PLAAY Games** and link back to their [website](https://plaay.com/) and [product page](https://plaay.com/shop/p/aviatrix-37).

Clear credit should also be given to **Muncher2112**, and include a link to [this repository](https://github.com/Muncher2112/Aviatrix_37/).

For the full legal text, visit [Creative Commons BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
