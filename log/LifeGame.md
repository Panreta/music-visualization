# Cellular automata

**Scene:** Game of Life

## What it is

A cellular automaton is a grid of cells, each alive or dead. At every step, each cell looks at its eight neighbours and follows a simple rule to decide whether it lives or dies. From these tiny rules come moving, growing, flickering patterns that look almost alive.

The grid fills the screen and wraps around the edges, so a pattern leaving on the right comes back on the left. It starts from a small, sparse cluster of cells in the centre and grows from there.

## Rules chosen

Each time the scene appears, one of eight rules is picked at random. The refresh button in the top-left corner (or the M key) picks a different rule and starts again.

A rule is written like **B3/S23**: a dead cell is **b**orn when it has exactly 3 live neighbours, and a live cell **s**urvives when it has 2 or 3. Every other cell dies or stays dead.

| Rule | Notation | Character |
| ---- | -------- | --------- |
| Conway's Game of Life | B3/S23 | The classic: gliders, blinkers and still shapes |
| HighLife | B36/S23 | Like Conway's, but some patterns copy themselves |
| DryLife | B37/S23 | Close to Conway's, with a few extra births |
| Pedestrian Life | B38/S23 | Close to Conway's, with slow-walking patterns |
| Day & Night | B3678/S34678 | Live and dead areas behave alike, forming blobs |
| Amoeba | B357/S1358 | Wobbly, amoeba-like shapes |
| Morley (Move) | B368/S245 | Many small moving shapes |
| 2×2 | B36/S125 | Patterns built from 2×2 blocks |

**Keeping it interesting:** before starting, a dozen random seeds are tried out of sight, and the one that keeps changing without dying out or flooding the screen is used. If everything dies, or the pattern covers too much of the screen, a fresh seed appears in the centre.

## How it responds to music

- **Loudness** sets the pace: about 2 generations per second when quiet, up to 6 when loud.
- **The spectrum** colours the grid like the bars. Columns near the centre follow the bass and columns near the edges follow the treble, glowing brighter when that part of the music is louder.
- **Beats** spark a few new cells next to living ones (at most once every 1.5 seconds). They flash white and nudge the pattern into new shapes. With no beats, this still happens every few seconds so the pattern never freezes.

## What clicking the screen means

- **Click:** lights the cell under the pointer, or turns it off if it is already lit.
- **Drag:** draws a line of lit cells.
- The grid pauses while the mouse button is held down, so you can draw a shape. When you let go, your cells join the pattern.
- A cell you light is kept alive for about 4 seconds whatever the rule says, so it has time to wake up its neighbours. It glows white and cools to the column's colour.
- Clicks in this scene make no ripple, so you can see the cell you lit.
