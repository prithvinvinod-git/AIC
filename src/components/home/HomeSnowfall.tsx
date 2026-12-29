import type { CSSProperties } from "react";
import { Snowflake } from "lucide-react";

const FLAKES = Array.from({ length: 30 }, (_, index) => ({
  left: `${(index * 47 + 9) % 100}%`,
  size: `${11 + ((index * 11) % 8)}px`,
  duration: `${12 + ((index * 7) % 9)}s`,
  delay: `${-((index * 13) % 21)}s`,
  drift: `${((index * 17) % 61) - 30}px`,
}));

export default function HomeSnowfall() {
  return (
    <div className="home-snowfall" aria-hidden="true">
      {FLAKES.map((flake, index) => (
        <Snowflake
          key={index}
          className="home-snowfall__flake"
          strokeWidth={1.8}
          style={
            {
              left: flake.left,
              width: flake.size,
              height: flake.size,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
              "--home-snowfall-drift": flake.drift,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
