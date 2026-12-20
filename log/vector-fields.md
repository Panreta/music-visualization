# Vector fields

**Scene:** Vector field

## What it is

A vector field gives a direction at every point on the screen, like a weather map of wind. Here the field is made of a few gentle waves that slowly change over time. Swirling **vortices** (little whirlpools) can be dropped into it.

About 1,600 particles float along the field like leaves on a stream. Their fading trails draw the flow lines, and a grid of small arrows shows which way the field points.

## Equations chosen

The direction at each point comes from an angle built by adding three slow waves:

  angle = 1.8·sin(kx + 0.11t) + 1.6·cos(1.3ky − 0.09t) + 1.2·sin(0.7k(x + y) + 0.05t + bass)

Each vortex adds a swirl that is strongest near its centre and fades with distance. Each vortex also fades away over about three and a half seconds.

## How it responds to music

- **Loudness** makes everything flow faster, and the arrows grow longer and brighter.
- **Bass** bends the whole field, so the streams shift direction with the bass line.
- **The spectrum** sets the colours. The particles are in six colour groups, each linked to one part of the spectrum. A group flows faster and glows brighter when its part of the music is louder.
- **Beats** drop a whirlpool at a random spot, spinning one way or the other, and make the arrows flash.

## What clicking the screen means

- **Click:** drops a strong whirlpool right where you click. The particles swirl around it, and the arrows flash.
- **Drag:** leaves small ripples along your path.
