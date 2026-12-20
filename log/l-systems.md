# L-systems

**Scene:** L-system garden

## What it is

An L-system (Lindenmayer system) grows a picture from a short word and a few rewriting rules. The botanist Aristid Lindenmayer invented it in 1968 to describe how plants grow.

It works in two steps:

1. **Rewriting.** Start with a short word called the **axiom**. In each round, replace every letter by its rule all at once. For example, with the rule F → F[+F]F, the word F becomes F[+F]F, then F[+F]F[+F[+F]F]F[+F]F, and so on. Each round adds another level of detail.
2. **Drawing.** A "turtle" reads the final word letter by letter and draws:

| Symbol | What the turtle does |
| ------ | -------------------- |
| F or G | Draws one step forward |
| f | Moves one step forward without drawing |
| + | Turns left by the angle δ |
| − | Turns right by the angle δ |
| [ | Remembers where it is: a branch starts here |
| ] | Goes back to where it was: the branch ends |
| \| | Turns round |
| Any other letter (X, Y, A, B) | Draws nothing; it only steers the rewriting |

When one letter has several rules, each with a probability, the system is **stochastic**: every branch makes its own random choice, so no two plants grow the same.

## Systems chosen

Each time the scene appears, one of eight systems is picked at random. The refresh button in the top-left corner (or the M key) picks a different one. The label there shows the rules and the live values.

| System | Start and rules | δ | Rounds | What it looks like |
| ------ | --------------- | - | ------ | ------------------ |
| **Fractal plant** | axiom: X<br>X → F+[[X]−X]−F[−FX]+X<br>F → FF | 25° | 5 | Lindenmayer's classic leaning, leafy plant |
| **Bushy tree** | axiom: F<br>F → FF+[+F−F−F]−[−F+F+F] | 22.5° | 4 | A dense, rounded bush |
| **Stochastic weed** | axiom: F<br>F → F[+F]F[−F]F (0.34)<br>F → F[+F]F (0.33)<br>F → F[−F]F (0.33) | 25.7° | 5 | A wild weed that is different every time |
| **Swaying grass** | axiom: X<br>X → F[+X]F[−X]+X<br>F → FF | 20° | 6 | Tall, thin stems with side shoots |
| **Koch snowflake** | axiom: F−−F−−F<br>F → F+F−−F+F | 60° | 4 | A snowflake with an ever more crinkled edge |
| **Dragon curve** | axiom: FX<br>X → X+YF+<br>Y → −FX−Y | 90° | 12 | A folded, dragon-shaped curve |
| **Sierpiński arrowhead** | axiom: XF<br>X → YF+XF+Y<br>Y → XF−YF−X | 60° | 7 | One line that traces Sierpiński's triangle |
| **Hilbert curve** | axiom: A<br>A → +BF−AFA−FB+<br>B → −AF+BFB+FA− | 90° | 5 | A maze-like line that fills a square |

The first four are **plants**. They grow outward from a glowing **root disc** in the centre of the screen: 3 or 4 copies, evenly spaced around it, like a flower or a ball spreading out. The whole ring turns slowly. The last four are **curves**: they sit in the centre of the screen at a random rotation.

## How it grows

- The drawing grows by **distance from the root**: the trunk first, then all the branches together, the way a real plant grows. A curve is drawn from one end to the other, like a pen.
- When it is fully grown it sways for 18 to 28 seconds, then fades out and the whole ring grows again together. Stochastic plants come back different each time.

## When branches touch

Plants compete for space. While a plant grows, every growing twig checks whether it has reached another branch:

- **A branch of another plant** (a neighbour in the ring, or a seed you planted) counts as a touch.
- **A branch of the same plant** counts only if it is a real crossing: the two branches must meet at an angle, and they must not be close relatives (a branch and its own parent, or two branches from the same fork, always meet where they join). The classic rules also draw some branches exactly on top of others; those overlaps are not touches.

When a twig touches, **it stops growing there for good** and a **glowing knot** marks the spot. Thick limbs, which would carry a lot more growth, push past instead. This gives the plants natural gaps and borders, the way real plants avoid each other's shade.

The knots pulse with the bass and flash on beats. The rule only applies to plants: a curve such as the dragon curve touches itself by design.

How much of each plant ends up drawn (measured with 4 plants in the ring):

| Plant | Branches drawn | Why |
| ----- | -------------- | --- |
| Stochastic weed | about 98% | Few crossings |
| Swaying grass | about 85% | Side shoots cross now and then |
| Fractal plant | about 75% | Leafy clusters cross each other |
| Bushy tree | about 43% | Very dense: its branches cross everywhere, so it is trimmed the most |
- Very large drawings are capped at 14,000 steps. If more rounds would pass that, the panel says how many rounds were actually drawn.

## Editing the parameters

Press the **Tune** button next to the refresh button (or the P key) to open the panel.

| Parameter | What it does | Moved by the music |
| --------- | ------------ | ------------------ |
| δ | The turning angle, in degrees | Yes: the mid frequencies open and close it |
| n | Rewriting rounds: more rounds, more detail | No |
| k | How many plants grow round the centre (1–6; plants only) | No |
| J | Randomness of each turn: 0 is perfectly regular | No |
| w | Wind strength | Yes: the bass blows the wind |
| s | Size | No |

- Each slider starts at a random value near the system's usual setting. **Music** checkboxes work as in the other scenes: off means the value stays exactly where you set it.
- **The rules box.** Type your own L-system: a start line, then one rule per line, and press **Grow** (or Ctrl/Cmd + Enter). Add a probability in brackets after a rule to make it stochastic. For example:

  ```
  axiom: F
  F -> F[+F]F[-F]F (0.5)
  F -> F[+F]F (0.5)
  ```

  If a line cannot be read, a message under the box says why. The label changes to "Your L-system".
- **Randomize** picks new random values for δ, J and the wind, and grows the plant again.

## How it responds to music

- **Loudness** sets the growth speed. Quiet music grows the plant slowly; loud music makes it shoot up.
- **Bass** is the wind. Around the centre every branch bends the same way round, so the plants swirl like a pinwheel, twigs more than trunks. On a curve, the bass sends slow waves along the line.
- **Loudness** also turns the whole ring faster.
- **Mid frequencies** bend the turning angle δ by up to a quarter either way, so a plant opens and closes. Fractal curves warp and twist out of shape, then fold back.
- **Treble** makes the blossoms at the branch tips twinkle and swell.
- **The spectrum** sets the colours. On a plant each branch depth follows one part of the spectrum: the trunk follows the bass and the finest twigs the treble. On a curve each stretch of the line follows one part.
- **Beats** give a growth spurt and shake petals loose from the blossoms. The petals drift off with the wind and fall.

## What clicking the screen means

- **Click:** plants a seed where you click. A smaller copy (one round fewer) grows from there, pointing away from the centre. Its branches compete with the ring's branches for space. At most four seeds grow at once; a fifth replaces the oldest.
- **Drag:** blows a gust of wind: dragging right swirls one way, dragging left the other. Dragging makes no ripples in this scene.
