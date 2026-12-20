import Game from "@/components/Game";

const controls = [
  { what: "Move", keys: "Arrow keys or A / D", touch: "Left and right buttons" },
  { what: "Jump", keys: "Space, Z or Up (hold to jump higher)", touch: "Jump button" },
  { what: "Pause", keys: "P or Esc", touch: "Pause" },
  { what: "Sound", keys: "M", touch: "Sound on / off" },
];

const hazards = [
  { name: "Slow climbers", note: "Jump over them, or squeeze past at half speed. Firefighters in full gear are slower." },
  { name: "Climbers taking a break", note: "They sit right on the steps. Jump them or get bounced back." },
  { name: "Water bottles", note: "From floor 33 (floor 12 on the quick climb), someone up top starts dropping them. Each hit costs a heart." },
  { name: "Puddles", note: "Step in one and you slide back down. Hop over." },
  { name: "Stairwell doors", note: "From floor 62 up (floor 16 on the quick climb), some swing open on a timer. The little window lights up first." },
];

const pickups = [
  { name: "Pledge tokens", note: "$25 each toward your fundraising total.", color: "var(--gold)" },
  { name: "Water cups", note: "Floors 5, 15, 25 and up. Restores a heart.", color: "var(--lake-hi)" },
  { name: "Volunteer high-fives", note: "Floors 7, 17, 27 and up. Five seconds of speed.", color: "var(--teal)" },
  { name: "Spare sneakers", note: "Rare, and placed just out of easy reach. An extra life.", color: "var(--coral)" },
];

export default function Home() {
  return (
    <main>
      <header className="band top">
        <div className="wrap">
          <h1>Hustle up the Hancock</h1>
          <p className="lede">
            A 16-bit climb up 94 floors of switchback stairs. Run the flights, jump what gets in your way,
            grab water when you can, and beat your best time to the top.
          </p>
        </div>
      </header>

      <section className="band cabinet" aria-label="Game">
        <Game />
      </section>

      <section className="band how">
        <div className="wrap grid">
          <div>
            <h2>Controls</h2>
            <dl className="controls">
              {controls.map((c) => (
                <div key={c.what}>
                  <dt>{c.what}</dt>
                  <dd>
                    <span className="key">{c.keys}</span>
                    <span className="touch">{c.touch}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="note">A gamepad works too: d-pad or stick to move, A to jump, Start to pause.</p>
          </div>
          <div>
            <h2>In your way</h2>
            <ul className="list">
              {hazards.map((h) => (
                <li key={h.name}>
                  <strong>{h.name}</strong> {h.note}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2>Worth grabbing</h2>
            <ul className="list">
              {pickups.map((p) => (
                <li key={p.name} style={{ "--dot": p.color } as React.CSSProperties}>
                  <strong>{p.name}</strong> {p.note}
                </li>
              ))}
            </ul>
            <p className="note">
              Three hearts, three lives. Tap out and you restart at the last checkpoint, one every ten floors.
              Quick climb stops at floor 20.
            </p>
          </div>
        </div>
      </section>

      <footer className="band foot">
        <div className="wrap">
          <p>
            Unofficial fan game. Not affiliated with or endorsed by Respiratory Health Association or Hustle
            Chicago®, the real stair climb at 875 N. Michigan Ave. To climb it for real or donate, visit{" "}
            <a href="https://resphealth.org" rel="noopener noreferrer">
              resphealth.org
            </a>
            .
          </p>
          <p>
            Best times and floors are saved in this browser only. The top-ten boards are shared and keep just three
            letters, the floor, the time and the date.
          </p>
        </div>
      </footer>
    </main>
  );
}
