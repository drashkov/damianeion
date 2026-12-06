# Damianeion

*Δαμιανεῖον*, "the place of Damian". The ending *-εῖον* names a place given to someone, as in *Mouseion* (the house of the Muses) and *Theseion* (the temple of Theseus). The name *Damian* comes from *δαμάζω*: to tame, to overcome.

A collection of toys, puzzles and games for a 5-year-old. Each one is a plain HTML page with no build step.

## Layout

| Folder | What it is |
|---|---|
| `index.html` | Home page. Lists every toy. |
| `gears/` | Gear Workshop: connect the motor to the toys with gears. Five worlds (Build It, Fix It, Which Way?, Machines, Stacked), 46 boards, and free play. |
| `clock/` | Clock Explorer: turn the clock hands and see the gears inside. |

## Add a new toy

1. Make a folder, for example `blocks/`, with an `index.html` in it.
2. Add a Home button in the toy that links to `../index.html`.
3. Add one entry to the `TOYS` array in the root `index.html`.

## Run it

Open `index.html` in a browser. No server is needed.
