# Dynamical systems (strange attractors)

**Scene:** Strange attractors

## What it is

A dynamical system is a set of equations that says how a point moves through space over time. The ones used here are **chaotic**. They follow exact rules, yet two points that start almost in the same place soon end up far apart. This is the "butterfly effect".

Even so, the points never fly away. They keep circling inside a beautiful 3-D shape called a **strange attractor**. The screen holds about 1,500 particles moving on one of these shapes. Their fading trails draw it, and it slowly turns in 3-D so you see it from all sides.

A small amount of randomness is also added to every step, so strictly speaking each system is also a stochastic differential equation. This keeps the picture alive and stops it from ever looking exactly the same.

## Equations chosen

Each time the scene appears, one of six systems is picked at random. The refresh button in the top-left corner (or the M key) picks a different one. The label there shows the equations and the current parameter values, which change as you watch.

| System | Equations | What it looks like |
| ------ | --------- | ------------------ |
| **Lorenz** | ẋ = σ(y − x)<br>ẏ = x(ρ − z) − y<br>ż = xy − βz | The famous butterfly: two wings, with the path switching between them unpredictably |
| **Rössler** | ẋ = −y − z<br>ẏ = x + ay<br>ż = b + z(x − c) | A flat spiral disc that now and then shoots up into a tall loop and folds back |
| **Aizawa** | ẋ = (z − b)x − dy<br>ẏ = dx + (z − b)y<br>ż = c + az − z³/3 − (x² + y²)(1 + ez) + fzx³ | A ball wrapped in rings, with a tube running through its middle |
| **Thomas** | ẋ = sin(ky) − bx<br>ẏ = sin(kz) − by<br>ż = sin(kx) − bz | A symmetric tangle of loops, like a knot or a labyrinth |
| **Halvorsen** | ẋ = −ax − 4y − 4z − y²<br>(the same for y and z, in turn) | Three curling, petal-like lobes |
| **Chen** | ẋ = a(y − x)<br>ẏ = (c − a)x − xz + cy<br>ż = xy − bz | A relative of Lorenz with two tighter, twisted wings |

ẋ: the derivative on time.

## From calm to chaos

Each system has one main parameter that decides how wild the motion is. At one end the motion is **calm**: a simple loop, a smooth ring, or a spiral settling into a point. At the other end it is fully **chaotic**. In between the system passes through **bifurcations**, points where the motion suddenly changes kind (for example, one loop splitting into two, then four, then chaos).

| System | Main parameter | Calm end | Chaos end | Calm looks like |
| ------ | -------------- | -------- | --------- | --------------- |
| Lorenz | ρ | 19 | 40 | Particles spiral into two glowing "eyes"; past about 24 they burst into the butterfly |
| Rössler | c | 2.8 | 7 | One simple loop, which splits into more loops and then chaos |
| Aizawa | a | 0.7 | 0.97 | A smooth ring |
| Thomas | b | 0.26 | 0.185 | One small loop |
| Halvorsen | a | 2.3 | 1.6 | A near-regular orbit |
| Chen | c | 29.5 | 25 | One loop |

Most systems also have a second parameter that changes the shape a little without changing how chaotic it is (for example β in Lorenz).

## Editing the parameters

Press the **Tune** button next to the refresh button (or the P key) to open the parameter panel.

- Each parameter has a **slider** and a box for typing an exact number. The panel also shows the **now** value, the live value that the music is moving.
- The slider sets the **resting value**. The parameters start at random values each visit; the main parameter starts near the calm end so the music has room to push it.
- The **Music** checkbox: when it is on, the music (and a slow random drift) moves the parameter away from your resting value. When it is off, the parameter stays exactly where you set it, so you can explore one value at a time.
- **σ** (noise) has its own slider and Music checkbox.
- **Randomize** picks new random values without changing the system.
- The sliders only go as far as the ranges I tested, so the particles cannot fly off.

## What makes every visit different

- **Random starting parameters**, as described above.
- **Slow random drift.** With Music on, the parameters wander slowly by themselves, so the shape keeps changing even during quiet passages.
- **Random camera.** The spin direction and speed, the viewing angle and a gentle tilt are all random.
- **Random colouring.** Each visit picks one of three schemes: colour by part of the spectrum, by how fast each particle moves, or by its height on screen.

## How it responds to music

- **Loudness** moves the main parameter between calm and chaos. It is measured against the song's own quiet and loud parts, so every song uses the full range: quiet passages draw calm orbits and loud passages break into chaos. The bass adds extra punch on top, and also makes the picture gently zoom in and out.
- **Mid frequencies** bend the second parameter and make the shape turn faster.
- **Treble** controls the randomness. Bright, busy sounds (cymbals, hi-hats) make the trails fuzzier and the bright particle tips sparkle.
- **Loudness** also speeds up time: the particles race round the attractor in loud passages and drift slowly in quiet ones.
- **The whole spectrum** sets the colours. Six colour groups each follow one part of the spectrum and glow brighter when it is louder.
- **Beats** each do one of three things, chosen at random:
  - a **knot**: a small ball of particles appears, glows white and unravels along the attractor within seconds (the butterfly effect, made visible);
  - a **shock**: the whole cloud is knocked to one side, and the equations fold it back into shape;
  - a **jolt**: one parameter jumps for a moment, so the shape lurches, then settles.
- **Drops** (the music jumping from quiet to loud within about a second and a half), and now and then a very strong beat, **collapse** the whole cloud into one tiny point. You then watch the attractor rebuild itself from nothing.

## What clicking the screen means

- **Click:** places an invisible **whirlpool** in the equations at the part of the shape nearest your click. Every path passing nearby is bent around it, so the shape visibly dents and twists there. A faint ring shows where it is. The whirlpool stays at full strength while you hold the mouse button, then fades over about 3 seconds after you let go, and the shape heals. Up to four can exist at once. A small glowing knot also appears at the spot.
- **Drag:** turns the shape by hand. Left and right spin it; up and down tilt it. Dragging makes no ripples in this scene.
