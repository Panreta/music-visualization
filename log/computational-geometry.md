# Computational geometry

**Scene:** Stained glass

## What it is

This scene is built from two geometric shapes, layered like a stained-glass window with silk threads across it.

- **Voronoi diagram (the glass):** about 280 points are scattered over the screen. The screen is then split into panes, each covering every spot that is closer to one point than to any other. Dark "lead lines" run along the borders, like the lead in a real stained-glass window. The points drift slowly, so the panes keep changing shape.
- **Bézier curves (the silk):** four ribbons cross the screen, each made of 40 smooth curved threads. The two ends of each thread are swapped across the ribbon, so the threads cross over each other like string art and twist as they move.

## Shapes chosen

- **Voronoi pane:** all the points on the screen that are closer to this pane's seed than to any other seed.
- **Cubic Bézier curve:** a smooth curve from a start point to an end point, bent by two control points in between. Moving the control points makes the threads sway and twist.
- Neighbouring panes get similar colours, so colour sweeps across the glass in soft waves.

## How it responds to music

- **The spectrum** lights the glass. Panes near the centre follow the bass and panes near the edges follow the treble; louder music makes them brighter and richer.
- **Each ribbon** follows its own part of the spectrum, from low to high. Louder music makes it brighter, bend wider and twist more.
- **Lead lines** light up at random and fade, more often when the music is louder. Small pulses of light run along the silk threads.
- **Loudness** makes the points drift further, so the panes move more.
- **Beats** flash a handful of lead lines, send a wave of light across the glass from a random spot, and start pulses along the silk.

## What clicking the screen means

- **Click:** pushes the nearby points away from your click, so the panes bend around it and then slowly settle back. The ripple lights up the glass and lead lines it passes over.
- **Drag:** leaves small ripples that light the glass along your path.
