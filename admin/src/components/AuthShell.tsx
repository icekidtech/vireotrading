import Image from "next/image";
import { SceneMotion } from "@/components/SceneMotion";

// Heights and timing of each candle are in the stylesheet, so the row looks like a market and not a pattern.
const CANDLES = Array.from({ length: 16 }, (_, i) => i);
const FACES = ["front", "back", "right", "left", "top", "bottom"];

/** A turning cube with the Vireo mark, a price line drawing itself, candles and a moving grid: the trading platform's back office, in motion. */
function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="glow" />
      <div className="floor" />
      <svg className="line" viewBox="0 0 1000 200" preserveAspectRatio="none">
        <path pathLength="1" d="M0 160 C60 150 90 120 140 130 S230 175 290 140 S380 60 440 85 S540 150 600 110 S700 30 770 60 S880 120 940 40 L1000 20" />
      </svg>
      <div className="candles">
        {CANDLES.map((i) => (
          <span key={i} className="candle" />
        ))}
      </div>
      <div className="stage">
        <div className="ring one" />
        <div className="ring two" />
        <div className="orbit">
          <i />
        </div>
        <div className="cube">
          {FACES.map((face) => (
            <div key={face} className={`face ${face}`}>
              <Image src="/vireo-mark.png" alt="" width={90} height={80} />
            </div>
          ))}
        </div>
        <div className="shadow" />
      </div>
    </div>
  );
}

/** The frame around every page you can open without signing in: the scene on one side, the form on the other. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <SceneMotion />
      <section className="auth-visual">
        <Scene />
        <div className="auth-brand">
          <Image src="/vireo-mark.png" alt="" width={30} height={27} />
          Vireo admin
        </div>
        <div className="auth-copy">
          <h2>Everything behind the charts, in one place.</h2>
          <p>Accounts, support and the numbers that matter. Only the people the super admin invites get in.</p>
        </div>
      </section>
      <section className="auth-panel">{children}</section>
    </main>
  );
}
