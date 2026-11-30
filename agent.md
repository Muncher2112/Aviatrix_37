# Project guide for agents

## Scope and running

Aviatrix 37 is a lightweight unofficial browser adaptation of the Aviatrix board game. Select an aircraft, cross thirteen hex maps, manage fuel/damage/fatigue, and complete the expedition. Finishing below 360 time gives the ahead-of-clock ending; finishing at or above 360 is still a win. README.md documents this adaptation's rules and links the original game.

Open index.html directly, or run `python -m http.server 8000` from the repository root. There is no backend, build pipeline, package installation, external font, or downloaded art. Modern browser features include native dialog, ResizeObserver, CSS :has(), and SVG use symbols.

## Source map

| File | Responsibility |
| --- | --- |
| index.html | Instruments, map, cockpit, services, log, setup/risk/manual/report dialogs, inline SVG symbol library. |
| planes.js | AviatrixData: three aircraft, OUTCOMES, inclusive action tables, rollFromTable. Browser/CommonJS data. |
| engine.js | AviatrixEngine: Game, seeded randomness, curated maps, legal actions, services, fatigue, progression, reports. Browser/CommonJS module. |
| game.js | Browser interface: rendering, action lock, animation, keyboard controls, tutorial, local records and preferences. |
| style.css | Parchment/navy/brass theme, hex geometry, responsive panels, focus and reduced-motion support. |
| tests/engine.test.js | Node built-in test runner scenarios; no dependencies. |

Classic scripts load in this order: planes.js, engine.js, game.js. Data and engine expose namespaced APIs; interface state is private to an IIFE. Do not restore the earlier cross-file mutable globals or mix UI decisions into the engine.

## Rules engine

`new Game({ seed, mode, planeId })` creates a fresh run. Aircraft IDs: dc2, boeing, buffalo. Modes: standard and practice. Unknown IDs fall back to defaults. Seeds are trimmed and bounded to 48 characters.

Core state: leg, row, col, board, profile, fuel, moves, damage, time, grounded, phase, lastRoll, flights, sinceRest, sleepChecks, stats, events, log, path, pending, result. Phases are ready, moving, choice, over. A new instance resets all state and binds the selected plane immediately.

Actions: beginFlight(), chooseRisk(boolean), move(row,col), endMovement(), repair(), refuel(), rest(). Invalid actions return an empty event array without changing state. Valid actions return ordered UI events. Getters canRoll, canService, atAirport, condition, nextSleepCheck, unsafeMin, and legalMoves() drive the interface. endRun() centralizes terminal state; summary() returns report data.

The engine is synchronous; the browser holds a busy lock while playing events. Guard buttons and map input throughout animation. A pending risk choice blocks other actions. Rolling cannot discard movement: endMovement() is explicit. Services require grounded state, an airport tile, ready phase, and zero movement.

Damage blocks movement but has no separate destruction rule. Both ordinary and landing damage checks count preceding sixes plus one for a final 4-5. Keep separate checks distinct for Practice protection and double-damage landings.

The active flight condition selects one table: grounded uses takeoff; rows 4-5 use low flight; rows 0-3 use cruising. Low flight does not additionally apply cruising. Consecutive flight rolls of 3 or 4 trigger turbulence. The single active flight table is a deliberate clarity change from the original.

Standard fatigue counts flight rolls since rest, not cosmetic dice or service/damage rolls. First check: flight 12 since rest; then every 6. Unsafe threshold starts at 6 and falls by one after each passed check, minimum 1. Rest resets the threshold and counter. Practice disables fatigue and reduces each damage check by one, minimum zero.

## Maps and determinism

Maps have six rows and twelve columns, zero-indexed. isAdjacent() uses parity-dependent neighbors: even rows are shifted right. CSS .hex-row:nth-child(odd) corresponds to zero-based even rows. Geometry is 62px wide hexes, 2px horizontal gaps, and a 32px alternating-row offset. Keep logical and visual geometry aligned.

Upper four rows contain sky/wind; bottom two contain terrain. Airports are on the bottom row. makeBoard() cycles coastal, inland, high-wind, and dusk profiles with seeded terrain, repair costs, and wind variation. Maximum airport gaps: four columns in Standard, three in Practice, with airports at each ground boundary. Bounded spacing does not guarantee survival under unlucky rolls.

Wind is collectible once per tile per leg, caps fuel at plane.fuelDice, and ends movement. Revisiting spent wind has no recovery effect. Landing ends movement and uses emergency outcomes at zero fuel. Right-edge arrival preserves the row; an airport arrival carries its identity and repair base to the next map. Airborne transitions preserve unused movement.

Dice and map generation use separate deterministic random streams. Cosmetic dice never consume gameplay randomness. Same seed/mode/aircraft/actions reproduce a run; different choices may consume different dice. Changes to random call order, templates, rules, or seed namespaces affect replay compatibility. There is no promised cross-version replay format.

Each action table covers rolls 1-6 exactly once. Displayed charts and gameplay share rollFromTable(). DC-2 crash landing uses damage on 2-4 and double checks on 5-6, resolving the previous roll-5 overlap. Always use plane.fuelDice for fuel capacity.

## Interface and storage

Preserve DOM IDs or update HTML/CSS/JS together. Use textContent or the escape helper for seed/user text. Inline SVGs use the i-* symbols; dice use SVG pips. Aircraft have distinct i-plane-dc2, i-plane-boeing, and i-plane-buffalo plan views, shared between cards and the map. The generic i-plane remains a branding icon. Do not substitute scaled generic shapes for the distinct aircraft.

Native dialogs trap focus. Risk decisions cannot be dismissed without choosing. Initial setup cannot be canceled before a run exists. Starting creates a new Game; canceling later setup preserves the current run. Reports support same-seed replay and new setup.

The log keeps the latest 150 messages. render() synchronizes instruments, controls, map/reference, and log. Hex descriptions expose costs and consequences. Arrow keys move chart focus; Enter/Space activate a legal move. ResizeObserver and resize handling reposition the plane from DOM rectangles.

Normal rollAcrossBoard() uses Web Animations for a translating/bouncing 2D die sprite with one visible SVG face. It only rotates in the screen plane and settles upright on the engine's face, with an explicit numeric result. Do not reintroduce perspective, cube faces, or X/Y-axis rotation. The cosmetic face timer is always cleared. Fast roll retains the compact cockpit animation; reduced motion skips motion. The setup/cockpit toggles stay synchronized. The fastRoll storage preference migrates the previous quick key. Cosmetic animations never consume the engine random stream.

Damage events carry source, actual amount, prevented damage, total damage, map coordinates, part, and flavor. Landing and flight damage use distinct incident lists. service-delay events carry service, triggering roll, extra time, current total/minimum cost, detail, ongoing, a specific title, and flavor. flavorFor() hashes existing run context without consuming gameplay RNG. Part names and delay stories are cosmetic; there is no component-specific damage model. Both notifications and the persistent flight log include flavor.

Delay events are ordered immediately after the triggering roll. They do not change costs or consume dice; costs are applied once by the service action. Non-modal pop-ups live in #boardStage, outside the map's horizontal scroller, centered over the visible chart. Never reparent them to document.body or move them to a screen corner. When the map is offscreen, notifications scroll the board into view. Repeated service delays coalesce and notices are capped at three. Timers pause during actions, open dialogs, hover, or focus. StartGame clears notices and timers.

Hover charts are limited to aircraft cards in the plane-selection dialog. Cards contain sibling .plane-chart-preview panels shown on hover or focus-within; narrow screens show them in flow. The board aircraft is not interactive and must not show a hover chart. During gameplay the cockpit's expandable Aircraft roll reference provides the chart. Both reference views use tableHTML() and the engine's rollFromTable(), never duplicate roll data.

Local storage keys use aviatrix37.*.v1. Records are separate by mode and plane; best times count completed runs. Per-seed bests are capped at 100 entries per aircraft/mode. Storage failure cannot prevent play. There is no mid-flight save. URL parameters seed/mode/plane populate setup and update when starting a run where supported.

## Editing and validation

Inspect git status and preserve user changes. Keep the buildless setup. Files use UTF-8. Update README and this guide for architecture/rule changes.

Run `node --check planes.js`, `node --check engine.js`, `node --check game.js`, and `node --test tests/engine.test.js`. Scenarios cover tables, map spacing/repeatability, adjacency, capacities, costs/guards, choices, low flight, turbulence, wind reuse, landing, fuel loss, fatigue, progression, replay/reset, full thirteen-leg runs for all aircraft/mode combinations, and exact damage/service-delay feedback payloads.

Full-run tests use fixed safe rolls to isolate progression; they are not a balance simulation. Browser checks should focus on changed interactions, repeated inputs, modal focus, layout, and console errors. Do not claim visual QA from Node tests. During this implementation, preview connections timed out and Computer Use was blocked by unsupported URL-policy enforcement for the available Windows browser. The user requested brief testing; browser visual verification remains outstanding.
