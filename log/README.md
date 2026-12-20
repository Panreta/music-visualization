# How the visualizations are made

Each kind of mathematical system has its own file. Every file answers the same four questions:

1. **What it is:** the idea behind the system, in plain words.
2. **Equations or rules chosen:** which ones are used, and what each looks like on screen.
3. **How it responds to music:** which part of the sound changes which part of the picture.
4. **What clicking the screen means:** what a click and a drag do.

| Category | Scene | File |
| -------- | ----- | ---- |
| Stochastic differential equations | Brownian motion | [stochastic-differential-equations.md](stochastic-differential-equations.md) |
| Dynamical systems | Strange attractors | [dynamical-systems.md](dynamical-systems.md) |
| Cellular automata | Game of Life | [cellular-automata.md](cellular-automata.md) |
| Vector fields | Vector field | [vector-fields.md](vector-fields.md) |
| Particle systems | Fireflies and star dust | [particle-systems.md](particle-systems.md) |
| Computational geometry | Stained glass | [computational-geometry.md](computational-geometry.md) |
| L-systems | L-system garden | [l-systems.md](l-systems.md) |

## How the music is heard

Every scene listens to the music in the same way. Many times a second, the sound is split into frequencies, from deep bass to high treble, and turned into a few simple measures:

- **Bass:** the low notes (kick drum, bass guitar).
- **Mid frequencies:** voices, guitars, most instruments.
- **Treble:** the high, bright sounds (cymbals, hi-hats).
- **Loudness:** a mix of all three, weighted towards the bass.
- **The spectrum:** the full range from low to high, split into 48 bands. These are the bars at the bottom of the screen.
- **Beats:** a sudden jump in the bass above its recent average, such as a kick drum hit.

All of these are smoothed, so the picture flows rather than flickers.

## On top of every scene

- **Background colour:** the whole screen slowly shifts colour. Louder music makes it brighter and richer, and deep or bright sound tilts the colour one way or the other.
- **Floating specks:** faint dots rise slowly and twinkle with the treble.
- **Bars:** soft bars mirrored from the centre of the screen, with the bass in the middle. Press **Bars** (or B) to hide them.
- **Ripples:** clicking sends out rings and sparks, and dragging leaves a trail of small rings. Three scenes change this: in the Game of Life a click lights a cell, in Strange attractors dragging turns the shape, and in the L-system garden a click plants a seed and dragging blows the wind.

## Switching scenes

A scene is picked at random each time the page loads and each time a new song starts. Press **Scene** (or S) for the next one. In the Brownian motion, Strange attractors, Game of Life and L-system scenes, the refresh button in the top-left corner (or M) picks a different equation, system or rule.
