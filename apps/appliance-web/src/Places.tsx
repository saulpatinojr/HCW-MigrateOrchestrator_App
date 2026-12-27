import { useEffect, useState } from "react";

/** The parts of the page, in order: the id of each, what the bar calls it, and its icon. */
export const PLACES = [
  { id: "assess", label: "Assess", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" },
  { id: "assessments", label: "History", icon: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" },
  { id: "resources", label: "Resources", icon: "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z" },
  { id: "waves", label: "Waves", icon: "M3 6h11M3 12h15M3 18h18" },
  { id: "execution", label: "Execute", icon: "M4 12h15M13 6l6 6-6 6" },
];

/** The app's bar of places: at the side, and along the foot of a phone. The last three show once an assessment is open. */
export function Places({ assessmentOpen }: { assessmentOpen: boolean }) {
  const [here, setHere] = useState(PLACES[0].id);
  const places = assessmentOpen ? PLACES : PLACES.slice(0, 2);
  useEffect(() => {
    // The part nearest above the upper third of the window; the last one at the end of the page.
    const mark = () => {
      const page = document.documentElement;
      const end = window.scrollY > 0 && window.innerHeight + window.scrollY >= page.scrollHeight - 2;
      const passed = places.filter((p) => end || (document.getElementById(p.id)?.getBoundingClientRect().top ?? Infinity) <= window.innerHeight / 3);
      setHere((passed.at(-1) ?? places[0]).id);
    };
    window.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    mark();
    return () => { window.removeEventListener("scroll", mark); window.removeEventListener("resize", mark); };
  }, [assessmentOpen]);
  return (
    <nav className="places" aria-label="Places">
      <img className="home" src="/logo.svg" alt="" width={64} height={64} />
      <ul>
        {places.map(({ id, label, icon }) => (
          <li key={id}>
            <a href={`#${id}`} aria-current={id === here ? "true" : undefined}>
              <span className="mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg></span>{label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
