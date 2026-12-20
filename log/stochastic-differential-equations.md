# Stochastic differential equations

**Scene:** Brownian motion

## What it is

A stochastic differential equation describes something that moves partly by a rule and partly by chance. Think of a speck of dust in water: it drifts with the current, but it is also knocked about at random by water molecules.

The screen holds about 1,200 particles. Every frame, each one takes a small step: a little in the direction the rule says, plus a small random jolt. Each particle leaves a fading trail, so you see the shape of the random paths.

## Equations chosen

Each time the scene appears, one of five equations is picked at random. The refresh button in the top-left corner (or the M key) picks a different one.

| Equation | In plain words | What you see |
| -------- | -------------- | ------------ |
| **Wiener process**<br>dX = σ dW | Pure random walk: no rule at all, only chance | Wandering lines that fill the screen |
| **Ornstein–Uhlenbeck**<br>dX = θ(μ − X) dt + σ dW | Each particle is pulled back toward a centre, like a ball on a spring, while being jostled | Four soft clouds gathered round four slowly moving centres |
| **Geometric Brownian motion**<br>dR = μR dt + σR dW | Distance from the centre grows by random percentages, like a stock price | A starburst spreading out from the middle |
| **Langevin double well**<br>dV = −γV dt − ∇U(X) dt + σ dW | Particles roll in a landscape with two valleys, and random kicks can push them over the hill between | Two clusters, with particles hopping across when the music is loud |
| **Rotating Ornstein–Uhlenbeck**<br>dX = (−θX + ωJX) dt + σ dW | Pulled toward the centre and spun round it at the same time | A swirling vortex |

In every equation, **σ dW** is the random part, and σ says how strong the randomness is.

## Editing the parameters

Press the **Tune** button next to the refresh button (or the P key) to open the parameter panel. Every number in the current equation has a slider and a box for typing an exact value. Each starts at a random value near its usual setting.

| Equation | Parameters you can set | Moved by the music |
| -------- | ---------------------- | ------------------ |
| Wiener process | σ: noise strength | σ (loudness) |
| Ornstein–Uhlenbeck | θ: pull toward the centres; σ: noise strength | σ (loudness) |
| Geometric Brownian motion | μ: growth rate (negative shrinks); σ: volatility | μ (bass), σ (loudness) |
| Langevin double well | γ: friction; k: height of the hill between the wells; σ: noise strength | σ (loudness) |
| Rotating Ornstein–Uhlenbeck | θ: pull toward the centre; ω: spin speed (negative spins the other way); σ: noise strength | ω (mid frequencies), σ (loudness) |

- The slider sets the **resting value**. The **now** value beside it is the live value after the music has moved it.
- Parameters the music can move have a **Music** checkbox. Turn it off and the parameter stays exactly where you set it.
- **Randomize** picks new random values without changing the equation.

## How it responds to music

- **Loudness** acts like temperature. Louder music makes the random jolts stronger, so the particles shake more and spread wider.
- **Beats** give a sudden burst of heat: the particles jump, then calm down within about a second.
- **Bass** makes the starburst (geometric Brownian motion) grow faster.
- **Mid frequencies** make the vortex (rotating Ornstein–Uhlenbeck) spin faster.
- **The whole spectrum** sets the colours. The particles are split into six colour groups, each linked to one part of the spectrum, from low to high. A group glows brighter when its part of the music is louder.

## What clicking the screen means

- **Click:** about 120 particles jump to the spot you clicked and then spread out from there, like a drop of ink in water. How they spread depends on the equation: they wander freely, get pulled toward a centre, swirl, or fly outward.
- **Drag:** leaves small ripples along your path.
