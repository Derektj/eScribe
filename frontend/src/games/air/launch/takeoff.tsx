// AIR — the takeoff: from the runway into Level 1, in one shot.
// -----------------------------------------------------------------
// A chase camera sits just behind Jovic's jet on runway 27 of Sali
// International. Everything is projected in 3D every frame, so the
// runway, its lights and the buildings move the way a real camera
// would see them, and nothing ever cuts:
//
//   parked   morning light, terminal on the left, tower on the right,
//            the city on the horizon. Tower reads the clearance.
//   spool    "Push throttle to full": the player slides THR up, the
//            exhaust heats up, brakes release.
//   roll     the jet accelerates; centreline, touchdown bars, edge
//            lights and grass rush past; the camera shakes a little
//            more with every knot.
//   rotate   at 140 kt: "Pull back on the stick". The nose comes up
//            (forgiving: it rotates by itself after a few seconds).
//   climb    liftoff, gear folds away, the airport shrinks below.
//   clouds   the jet punches through a cloud deck and breaks out
//            above a sea of cloud, the same sky Level 1 flies in.
//   handoff  this layer dissolves over the flight scene, which has
//            the same sky, horizon and jet position: no cut.
//
// The console owns the HUD (stick, throttle, readouts, Skip) and
// draws it above this layer. Input comes from ../hud/bus.

import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import JovicJet, { JET_VB_H, JET_VB_W } from "../art/jovic-jet";
import {
  airEvent,
  jetWidth,
  publishAir,
  readAirInput,
  setAirLive,
  setSkyTravel,
  setThrottle,
} from "../hud/bus";
import { SKY, cloudSea, skyBanks } from "../scenery";

// ---------------------------------------------------------------- tuning
const VR = 140; // rotation speed, kt
const CLEARANCE_S = 3.4;
const ASSIST_THROTTLE_S = 12; // no throttle by then: it goes up by itself
const ASSIST_ROTATE_S = 5;
const CLIMB_S = 5.4;
const CLOUDS_S = 2.6;
const HANDOFF_S = 1.1;
const WORLD = 2.4; // metres travelled per metre "real" (cinematic pace)

const RW = 24; // runway half width, m
const CAM_GROUND = 5.5; // camera height on the ground, m

type Stage =
  | "parked"
  | "spool"
  | "roll"
  | "rotate"
  | "climb"
  | "clouds"
  | "handoff"
  | "done";

type Sim = {
  stage: Stage;
  t: number; // seconds in this stage
  total: number;
  kt: number;
  s: number; // metres down the runway
  alt: number; // camera height above the runway, m
  vs: number; // climb rate, m/s
  pitch: number; // radians, nose up
  gear: number; // 1 down
  thrust: number;
  above: boolean; // broke out above the clouds
  white: number; // cloud white-out 0..1
  shake: number;
  fade: number; // 1 visible -> 0 gone
  heldThrottle: number;
  travel: number; // cloud deck roll (shared with the flight)
  readout: number; // seconds to the next instrument update
};

const fresh = (): Sim => ({
  stage: "parked",
  t: 0,
  total: 0,
  kt: 0,
  s: 0,
  alt: CAM_GROUND,
  vs: 0,
  pitch: 0,
  gear: 1,
  thrust: 0.18,
  above: false,
  white: 0,
  shake: 0,
  fade: 1,
  heldThrottle: 0,
  travel: 0,
  readout: 0,
});

// Seeded so the scene is the same every time.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
const R = rng(2707);
const PUFFS = Array.from({ length: 26 }, (_, i) => ({
  ang: R() * Math.PI * 2,
  rad: 0.15 + R() * 0.9,
  phase: i / 26,
  size: 0.5 + R() * 0.9,
}));
// City skyline: block heights, seeded.
const SKYLINE = Array.from({ length: 34 }, () => ({
  w: 0.008 + R() * 0.016,
  h: 0.25 + R() * 0.75,
  spire: R() > 0.85,
}));

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

export const AirTakeoff = memo(
  AirTakeoffInner,
  (a, b) => a.paused === b.paused && a.skipRequested === b.skipRequested,
);

function AirTakeoffInner({
  paused,
  skipRequested,
  onDone,
}: {
  paused: boolean;
  /** Increments when the player taps Skip. */
  skipRequested: number;
  onDone: () => void;
}) {
  const { width: W, height: H } = useWindowDimensions();
  // The simulation is one mutable object, stepped by the frame loop.
  const [m] = useState<Sim>(fresh);
  const [, setFrame] = useState(0);
  const pausedRef = useRef(paused);
  const doneRef = useRef(onDone);
  useEffect(() => {
    pausedRef.current = paused;
    doneRef.current = onDone;
  }, [paused, onDone]);

  // Skip: straight to the hand-off.
  useEffect(() => {
    if (!skipRequested) return;
    skipToHandoff(m);
  }, [skipRequested, m]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let dtAvg = 1 / 60;
    const loop = (now: number) => {
      // Smoothed frame time: one late frame doesn't jerk the world
      // forward, and a slow phone still keeps real-time pace.
      const raw = Math.min(0.07, last ? (now - last) / 1000 : 0.016);
      last = now;
      dtAvg = dtAvg + (raw - dtAvg) * 0.25;
      const dt = dtAvg;
      if (!pausedRef.current) step(m, dt);
      if (m.stage === "done") {
        doneRef.current();
        return;
      }
      setFrame((f) => (f + 1) % 1_000_000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [m]);

  if (m.stage === "done") return null;
  return <Scene m={m} W={W} H={H} />;
}

// ---------------------------------------------------------------- simulation
function skipToHandoff(m: Sim) {
  if (m.stage === "handoff" || m.stage === "done") return;
  m.stage = "handoff";
  m.t = 0;
  m.above = true;
  m.alt = 1030;
  m.kt = 255;
  m.gear = 0;
  m.white = 1;
  setThrottle(Math.max(0.8, readAirInput().throttle), "game");
}

function go(m: Sim, s: Stage) {
  m.stage = s;
  m.t = 0;
}

function step(m: Sim, dt: number) {
  m.t += dt;
  m.total += dt;
  // Same pace the flight uses at its starting airspeed (0.7).
  m.travel += dt * 0.32 * 1.2;
  setSkyTravel(m.travel);
  const inp = readAirInput();
  const thr = inp.throttle;

  switch (m.stage) {
    case "parked": {
      if (m.t < 0.05) airEvent("clearance");
      publishAir({
        speaker: "TOWER",
        line: "Alpha-One, runway two-seven, wind calm, cleared for takeoff",
        hint: "",
        cue: "",
      });
      m.thrust = lerp(m.thrust, 0.18 + thr * 0.5, dt * 3);
      if (m.t > CLEARANCE_S) go(m, "spool");
      break;
    }
    case "spool": {
      publishAir({
        speaker: "TOWER",
        line: "Cleared for takeoff",
        hint: thr > 0.5 ? "All the way up" : "Push throttle to full",
        cue: "throttle",
      });
      m.thrust = lerp(m.thrust, 0.15 + thr * 0.85, dt * 2.5);
      if (m.t > ASSIST_THROTTLE_S && thr < 0.85) setThrottle(1, "game");
      m.heldThrottle = thr >= 0.85 ? m.heldThrottle + dt : 0;
      if (m.heldThrottle > 0.35) {
        airEvent("brakes");
        go(m, "roll");
      }
      break;
    }
    case "roll":
    case "rotate": {
      const t = Math.max(0.35, thr);
      m.thrust = lerp(m.thrust, 0.15 + t * 0.85, dt * 2.5);
      // ~6.5 s from brakes off to VR at full power.
      const accel = 23 * m.thrust - m.kt * 0.02;
      m.kt = Math.min(172, m.kt + accel * dt);
      m.s += m.kt * 0.514 * WORLD * dt;
      m.shake = clamp01(m.kt / 150);
      if (m.stage === "roll") {
        publishAir({
          speaker: m.kt > 80 ? "" : "TOWER",
          line:
            m.kt > 80
              ? `${Math.round(m.kt / 10) * 10} knots`
              : "Cleared for takeoff",
          hint: m.kt > 80 ? "Hold her straight" : "Rolling",
          cue: "",
        });
        if (m.kt >= VR) {
          airEvent("rotate");
          go(m, "rotate");
        }
      } else {
        publishAir({
          speaker: "",
          line: "Rotate",
          hint: "Pull back on the stick",
          cue: "rotate",
        });
        // Pull back (stick down) lifts the nose; it also comes up by
        // itself after a few seconds, so nobody runs out of runway.
        const pull = Math.max(0, inp.pitch);
        m.pitch = lerp(m.pitch, 0.05 * pull, dt * 4);
        if (pull > 0.35 || m.t > ASSIST_ROTATE_S) {
          airEvent("liftoff");
          go(m, "climb");
        }
      }
      break;
    }
    case "climb": {
      const u = m.t / CLIMB_S;
      m.thrust = lerp(m.thrust, 0.15 + Math.max(0.6, thr) * 0.85, dt * 2);
      m.kt = Math.min(250, m.kt + 14 * dt);
      m.s += m.kt * 0.514 * WORLD * dt;
      // Nose comes up over a second and a half, then eases off.
      const pull = Math.max(0, inp.pitch);
      // A real jet rotates at a few degrees a second: the horizon
      // sinks steadily, it never drops away in one go.
      const target = m.t < 2.2 ? 0.15 : 0.11 + 0.03 * pull;
      m.pitch = lerp(m.pitch, target, dt * 1.1);
      m.vs = lerp(m.vs, 95, dt * 0.7);
      m.alt += m.vs * dt;
      m.shake = Math.max(0, m.shake - dt * 1.2);
      if (m.t > 1.2 && m.gear === 1) airEvent("gear");
      if (m.t > 1.2) m.gear = Math.max(0, m.gear - dt / 1.3);
      publishAir({
        speaker: m.t < 2.6 ? "" : "DEPARTURE",
        line:
          m.t < 1.4
            ? "Positive rate"
            : m.t < 2.6
              ? "Gear up"
              : "Alpha-One, climb and maintain flight level eight-zero",
        hint: "",
        cue: "",
      });
      if (u >= 1) {
        airEvent("clouds");
        go(m, "clouds");
      }
      break;
    }
    case "clouds": {
      const u = m.t / CLOUDS_S;
      m.kt = Math.min(260, m.kt + 6 * dt);
      m.s += m.kt * 0.514 * WORLD * dt;
      m.pitch = lerp(m.pitch, 0.02, dt * 1.2);
      m.alt += m.vs * dt * 2.2;
      m.gear = Math.max(0, m.gear - dt);
      // White-out rises, peaks, and we break out above the deck.
      // Thickens, a brief peak (the scene swaps under it), thins out.
      m.white = Math.pow(Math.sin(Math.PI * clamp01(u)), 1.6);
      m.shake = u > 0.2 && u < 0.7 ? 0.35 : Math.max(0, m.shake - dt);
      if (u >= 0.5) m.above = true;
      if (u >= 1) {
        m.white = 0;
        go(m, "handoff");
      }
      break;
    }
    case "handoff": {
      m.pitch = lerp(m.pitch, 0, dt * 3);
      m.white = Math.max(0, m.white - dt * 2.2);
      m.shake = 0;
      m.gear = 0;
      if (m.t < 0.05) {
        airEvent("handoff");
        publishAir({ speaker: "", line: "", hint: "", cue: "" });
      }
      m.fade = 1 - ease(clamp01(m.t / HANDOFF_S));
      if (m.t >= HANDOFF_S) m.stage = "done";
      break;
    }
  }

  // Ends on 5,100 ft, where Level 1's altimeter starts.
  const ft =
    m.stage === "handoff" ? 5100 : Math.min(5100, (m.alt - CAM_GROUND) * 5);
  // Readouts tick about ten times a second, like real instruments;
  // publishing every frame redrew the whole console with the scene.
  m.readout -= dt;
  if (m.readout <= 0 || m.stage === "handoff") {
    m.readout = 0.1;
    publishAir({
      kt: Math.round(m.kt),
      ft: Math.max(0, Math.round(ft / 10) * 10),
      hdg: 270,
    });
  }
  setAirLive(
    m.thrust,
    m.kt / 260,
    m.stage === "parked" ||
      m.stage === "spool" ||
      m.stage === "roll" ||
      m.stage === "rotate",
    m.above ? 0 : 1 - clamp01((m.alt - CAM_GROUND) / 260),
  );
}

// ---------------------------------------------------------------- picture
function Scene({ m, W, H }: { m: Sim; W: number; H: number }) {
  const F = W * 0.85; // focal length, px
  const cx = W / 2;
  // Horizon: low-ish on the runway, at mid screen once flying, so
  // the last frame matches the flight scene exactly.
  const air = clamp01((m.alt - CAM_GROUND) / 140);
  const baseHorizon = lerp(H * 0.44, H * 0.5, m.above ? 1 : air);
  const horizon = baseHorizon + m.pitch * F;
  const camH = m.alt;

  // Shake: a little more with every knot, more over the rumble strips.
  const tt = m.total;
  // Low, rolling frequencies only: a fast jitter reads as a stutter
  // on a phone, a slow judder reads as concrete under the wheels.
  const shk = m.shake * (W > 900 ? 1.4 : 1.0);
  const sx = shk * (Math.sin(tt * 13) * 0.5 + Math.sin(tt * 7.3) * 0.5);
  const sy = shk * (Math.sin(tt * 17 + 1) * 0.6 + Math.sin(tt * 9.1) * 0.4);

  // Projection of a ground point (x across, y up, z ahead) to screen.
  const near = 2.5;
  const P = (x: number, y: number, z: number) => {
    const zz = Math.max(near, z - m.s);
    return [cx + (x * F) / zz, horizon + ((camH - y) * F) / zz] as const;
  };
  const vis = (z: number) => z - m.s > near && z - m.s < 4200;

  // Jet: low on the runway, settles to mid screen in the air.
  const jw = jetWidth(W, H);
  const jh = (jw * JET_VB_H) / JET_VB_W;
  const jetCY = lerp(
    H * 0.66,
    H * 0.5,
    m.above ? 1 : ease(clamp01((m.alt - CAM_GROUND) / 260)),
  );

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: m.fade }]}
    >
      <Svg width={W} height={H}>
        <TakeoffDefs />

        <G transform={`translate(${sx} ${sy})`}>
          {/* Sky, oversized so the shake never shows an edge */}
          <Rect
            x={-20}
            y={-20}
            width={W + 40}
            height={Math.max(0, horizon + 22)}
            fill="url(#toSky)"
          />
          <Circle
            cx={W * 0.8}
            cy={Math.min(H * 0.2, horizon - H * 0.2)}
            r={H * 0.42}
            fill="url(#toSun)"
          />
          {skyBanks(W, H, horizon, m.travel, m.above ? 1 : air)}

          {m.above ? (
            cloudSea(W, H, horizon, m.travel)
          ) : (
            <G>
              {/* Far hills + the city on the horizon */}
              <Path
                d={`M-20 ${horizon} Q ${W * 0.15} ${horizon - H * 0.05} ${W * 0.32} ${horizon - H * 0.015} T ${W * 0.7} ${horizon - H * 0.02} T ${W + 20} ${horizon - H * 0.03} V ${horizon + 2} H -20 Z`}
                fill="#AFC3CF"
              />
              <Skyline
                x={W * 0.04}
                y={Math.round(horizon * 2) / 2}
                w={W * 0.46}
                h={Math.round(H * 0.11 * (1 - air * 0.4) * 2) / 2}
              />
              <Rect
                x={-20}
                y={horizon}
                width={W + 40}
                height={H - horizon + 40}
                fill="url(#toGround)"
              />
              <Rect
                x={-20}
                y={horizon - H * 0.03}
                width={W + 40}
                height={H * 0.06}
                fill="url(#toHaze)"
              />

              {/* Mown grass bands across the field */}
              {grassBands(m, P, vis)}

              {/* Taxiway parallel on the left */}
              {quad(P, -120, -100, m.s + near, m.s + 4000, "#59606A", 0.9)}
              {/* Runway */}
              {quad(P, -RW, RW, m.s + near, m.s + 4000, "url(#toRunway)")}
              {/* Edge lines */}
              {quad(
                P,
                -RW + 0.6,
                -RW + 1.6,
                m.s + near,
                m.s + 4000,
                "#F3F4F6",
                0.9,
              )}
              {quad(
                P,
                RW - 1.6,
                RW - 0.6,
                m.s + near,
                m.s + 4000,
                "#F3F4F6",
                0.9,
              )}
              {markings(m, P, vis)}
              {lights(m, P, vis, F)}
              {buildings(m, P, vis, F)}
            </G>
          )}
        </G>

        {/* Climbing through the cloud deck */}
        {m.stage === "clouds" || (m.stage === "climb" && m.t > CLIMB_S - 1)
          ? PUFFS.map((p, i) => {
              const k =
                ((m.stage === "clouds" ? m.t / CLOUDS_S : 0) * 2.2 + p.phase) %
                1;
              const r = Math.pow(k, 2.2);
              const x = cx + Math.cos(p.ang) * p.rad * W * 1.1 * r;
              const y =
                horizon - H * 0.05 + Math.sin(p.ang) * p.rad * H * 1.1 * r;
              const size = (20 + 520 * r) * p.size * (W / 900);
              const o =
                m.stage === "clouds" ? Math.min(1, k * 3) * (1 - r * 0.6) : 0.4;
              return (
                <Circle
                  key={i}
                  cx={x}
                  cy={y}
                  r={size}
                  fill="url(#toPuff)"
                  opacity={o}
                />
              );
            })
          : null}
        {m.white > 0.01 ? (
          <Rect
            x={0}
            y={0}
            width={W}
            height={H}
            fill="#F4F8FC"
            opacity={m.white}
          />
        ) : null}
      </Svg>

      {/* Jovic's jet */}
      <View
        style={{
          position: "absolute",
          left: cx - jw / 2 + sx * 0.4,
          top: jetCY - jh / 2 + sy * 0.4,
          width: jw,
          transform: [{ translateY: m.stage === "rotate" ? -m.pitch * 60 : 0 }],
        }}
      >
        {m.gear > 0.02 && !m.above ? (
          <Svg
            width={jw}
            height={jh * 0.5}
            style={{ position: "absolute", top: jh * 0.95 + (1 - m.gear) * 0 }}
          >
            <Ellipse
              cx={jw / 2}
              cy={jh * 0.1 + clamp01((m.alt - CAM_GROUND) / 30) * jh * 0.25}
              rx={(jw * 0.42) / (1 + (m.alt - CAM_GROUND) * 0.06)}
              ry={(jh * 0.08) / (1 + (m.alt - CAM_GROUND) * 0.06)}
              fill="#111827"
              opacity={0.28 * (1 - clamp01((m.alt - CAM_GROUND) / 40))}
            />
          </Svg>
        ) : null}
        <JovicJet width={jw} gear={Math.round(m.gear * 40) / 40} thrust={Math.round(m.thrust * 40) / 40} />
      </View>
    </View>
  );
}

type Proj = (x: number, y: number, z: number) => readonly [number, number];

function quad(
  P: Proj,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  fill: string,
  opacity = 1,
  key?: string,
) {
  const y = 0;
  const a = P(x0, y, z0);
  const b = P(x1, y, z0);
  const c = P(x1, y, z1);
  const d = P(x0, y, z1);
  return (
    <Polygon
      key={key}
      points={`${a[0]},${a[1]} ${b[0]},${b[1]} ${c[0]},${c[1]} ${d[0]},${d[1]}`}
      fill={fill}
      opacity={opacity}
    />
  );
}

function grassBands(m: Sim, P: Proj, vis: (z: number) => boolean) {
  const out = [];
  const step = 45;
  const first = Math.floor(m.s / step) * step;
  for (let i = 0; i < 26; i++) {
    const z = first + i * step;
    if (!vis(z + step) || ((z / step) | 0) % 2) continue;
    out.push(quad(P, -900, -130, z, z + step, "#ffffff", 0.05, `gl${z}`));
    out.push(quad(P, RW + 30, 900, z, z + step, "#ffffff", 0.05, `gr${z}`));
  }
  return out;
}

function markings(m: Sim, P: Proj, vis: (z: number) => boolean) {
  const out = [];
  // Threshold "piano keys" just ahead of the parked jet.
  for (let k = 0; k < 8; k++) {
    const x = -RW + 3 + k * 2.6 + (k >= 4 ? 6.5 : 0);
    if (vis(42))
      out.push(quad(P, x, x + 1.6, 12, 42, "#F3F4F6", 0.92, `pk${k}`));
  }
  // Centreline: 30 m dashes, 20 m gaps.
  const first = Math.floor(m.s / 50) * 50;
  for (let i = 0; i < 70; i++) {
    const z = first + i * 50;
    if (z < 60 || !vis(z + 30)) continue;
    out.push(quad(P, -0.45, 0.45, z, z + 30, "#F9FAFB", 0.95, `cl${z}`));
  }
  // Touchdown zone bars + aiming point blocks.
  [150, 300, 450].forEach((z) => {
    if (!vis(z + 22)) return;
    [-1, 1].forEach((sgn) =>
      [0, 1, 2].forEach((b) => {
        const x0 = sgn * (4 + b * 2.2);
        out.push(
          quad(
            P,
            Math.min(x0, x0 + sgn * 1.4),
            Math.max(x0, x0 + sgn * 1.4),
            z,
            z + 22,
            "#F3F4F6",
            0.9,
            `tz${z}${sgn}${b}`,
          ),
        );
      }),
    );
  });
  if (vis(400 + 45)) {
    out.push(quad(P, -10, -6, 400, 445, "#F3F4F6", 0.92, "ap1"));
    out.push(quad(P, 6, 10, 400, 445, "#F3F4F6", 0.92, "ap2"));
  }
  return out;
}

function lights(m: Sim, P: Proj, vis: (z: number) => boolean, F: number) {
  const out = [];
  const first = Math.floor(m.s / 60) * 60;
  // Near lights get a glow; far ones are just points (a glow there is
  // under a pixel and only costs frame time).
  for (let i = 0; i < 26; i++) {
    const z = first + i * 60;
    if (z < 30 || !vis(z)) continue;
    const zz = z - m.s;
    const r = Math.max(0.8, (0.9 * F) / zz);
    for (const x of [-RW - 1.5, RW + 1.5]) {
      const [px, py] = P(x, 0.4, z);
      if (zz < 420)
        out.push(
          <Circle
            key={`l${x}${z}`}
            cx={px}
            cy={py}
            r={r * 3.2}
            fill="url(#toLight)"
            opacity={0.75}
          />,
        );
      out.push(
        <Circle key={`c${x}${z}`} cx={px} cy={py} r={r} fill="#FFF7D6" />,
      );
    }
  }
  // Runway end: a red bar on the far horizon.
  if (vis(3400)) {
    const [ax, ay] = P(-RW, 0.4, 3400);
    const [bx] = P(RW, 0.4, 3400);
    out.push(
      <Rect
        key="end"
        x={ax}
        y={ay - 1}
        width={Math.max(2, bx - ax)}
        height={2}
        fill="#EF4444"
        opacity={0.85}
      />,
    );
  }
  return out;
}

/** A box seen from the runway: face toward the runway + front face. */
function block(
  key: string,
  P: Proj,
  x: number,
  z0: number,
  z1: number,
  h: number,
  depth: number,
  side: "left" | "right",
  color: string,
  front: string,
) {
  const xIn = x;
  const xOut = side === "left" ? x - depth : x + depth;
  const a = P(xIn, 0, z0);
  const b = P(xIn, 0, z1);
  const c = P(xIn, h, z1);
  const d = P(xIn, h, z0);
  const e = P(xOut, 0, z0);
  const f = P(xOut, h, z0);
  return (
    <G key={key}>
      <Polygon
        points={`${e[0]},${e[1]} ${a[0]},${a[1]} ${d[0]},${d[1]} ${f[0]},${f[1]}`}
        fill={front}
      />
      <Polygon
        points={`${a[0]},${a[1]} ${b[0]},${b[1]} ${c[0]},${c[1]} ${d[0]},${d[1]}`}
        fill={color}
      />
    </G>
  );
}

function buildings(m: Sim, P: Proj, vis: (z: number) => boolean, F: number) {
  const out = [];
  // Hangars on the right, near.
  if (vis(330))
    out.push(
      block("hg1", P, 95, 180, 330, 16, 60, "right", "#CBD5E1", "#94A3B8"),
    );
  if (vis(520))
    out.push(
      block("hg2", P, 95, 380, 520, 14, 60, "right", "#D6DEE8", "#9AA8B9"),
    );

  // Terminal on the left: long glass building with a roof edge.
  if (vis(900)) {
    out.push(
      block("tm", P, -150, 260, 900, 20, 80, "left", "#E5E9F0", "#B8C2CF"),
    );
    // Glass band along the runway-facing face.
    const a = P(-149.5, 6, 270);
    const b = P(-149.5, 6, 890);
    const c = P(-149.5, 16, 890);
    const d = P(-149.5, 16, 270);
    out.push(
      <Polygon
        key="glass"
        points={`${a[0]},${a[1]} ${b[0]},${b[1]} ${c[0]},${c[1]} ${d[0]},${d[1]}`}
        fill="url(#toGlass)"
      />,
    );
    // Mullions, every 30 m.
    for (let z = 300; z < 890; z += 30) {
      if (!vis(z)) continue;
      const p0 = P(-149.4, 6, z);
      const p1 = P(-149.4, 16, z);
      out.push(
        <Path
          key={`mu${z}`}
          d={`M${p0[0]} ${p0[1]} L${p1[0]} ${p1[1]}`}
          stroke="#E5E9F0"
          strokeWidth={1}
          opacity={0.7}
        />,
      );
    }
    // Roof overhang.
    const r0 = P(-146, 21, 255);
    const r1 = P(-146, 21, 905);
    const r2 = P(-146, 23.5, 905);
    const r3 = P(-146, 23.5, 255);
    out.push(
      <Polygon
        key="roof"
        points={`${r0[0]},${r0[1]} ${r1[0]},${r1[1]} ${r2[0]},${r2[1]} ${r3[0]},${r3[1]}`}
        fill="#64748B"
      />,
    );
  }

  // Control tower on the right, further down.
  const TZ = 760;
  if (vis(TZ)) {
    const zz = TZ - m.s;
    const k = F / zz;
    const [bx, by] = P(150, 0, TZ);
    const shaftW = 7 * k;
    const shaftH = 46 * k;
    const cabW = 18 * k;
    const cabH = 8 * k;
    out.push(
      <G key="tower">
        <Rect
          x={bx - shaftW / 2}
          y={by - shaftH}
          width={shaftW}
          height={shaftH}
          fill="#E2E8F0"
        />
        <Rect
          x={bx - shaftW / 2}
          y={by - shaftH}
          width={shaftW * 0.35}
          height={shaftH}
          fill="#CBD5E1"
        />
        <Rect
          x={bx - cabW / 2}
          y={by - shaftH - cabH}
          width={cabW}
          height={cabH}
          rx={2 * k}
          fill="#2E5D86"
        />
        <Rect
          x={bx - cabW / 2}
          y={by - shaftH - cabH - 2.2 * k}
          width={cabW}
          height={2.2 * k}
          fill="#F1F5F9"
        />
        <Rect
          x={bx - cabW / 2 + 1 * k}
          y={by - shaftH - cabH + 1.2 * k}
          width={cabW - 2 * k}
          height={cabH * 0.45}
          fill="#8FC3EA"
          opacity={0.75}
        />
        <Rect
          x={bx - 0.4 * k}
          y={by - shaftH - cabH - 8 * k}
          width={0.8 * k}
          height={6 * k}
          fill="#94A3B8"
        />
        <Circle
          cx={bx}
          cy={by - shaftH - cabH - 8 * k}
          r={Math.max(1.2, 0.9 * k)}
          fill="#EF4444"
        />
      </G>,
    );
  }

  return out;
}

// Gradients never change: drawn once, skipped by every later frame.
const TakeoffDefs = memo(function TakeoffDefs() {
  return (
    <Defs>
      <LinearGradient id="toSky" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={SKY.top} />
        <Stop offset="0.6" stopColor={SKY.mid} />
        <Stop offset="1" stopColor={SKY.low} />
      </LinearGradient>
      <LinearGradient id="toGround" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#A9BFA6" />
        <Stop offset="0.12" stopColor="#7FA07A" />
        <Stop offset="1" stopColor="#4F7A4C" />
      </LinearGradient>
      <LinearGradient id="toHaze" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#E8F1F8" stopOpacity={0} />
        <Stop offset="0.5" stopColor="#E8F1F8" stopOpacity={0.85} />
        <Stop offset="1" stopColor="#E8F1F8" stopOpacity={0} />
      </LinearGradient>
      <LinearGradient id="toRunway" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#6B7280" />
        <Stop offset="1" stopColor="#2F343C" />
      </LinearGradient>
      <RadialGradient id="toSun" cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor="#FFFBEA" stopOpacity={1} />
        <Stop offset="0.18" stopColor="#FFF3C4" stopOpacity={0.9} />
        <Stop offset="0.5" stopColor="#FFE7A3" stopOpacity={0.25} />
        <Stop offset="1" stopColor="#FFE7A3" stopOpacity={0} />
      </RadialGradient>
      <RadialGradient id="toLight" cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor="#FFF7D6" stopOpacity={1} />
        <Stop offset="0.35" stopColor="#FFD166" stopOpacity={0.7} />
        <Stop offset="1" stopColor="#FFB020" stopOpacity={0} />
      </RadialGradient>
      <RadialGradient id="toPuff" cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
        <Stop offset="0.6" stopColor="#F1F6FB" stopOpacity={0.6} />
        <Stop offset="1" stopColor="#E6EEF6" stopOpacity={0} />
      </RadialGradient>
      <LinearGradient id="toGlass" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#9CC3E6" />
        <Stop offset="1" stopColor="#3E6E9C" />
      </LinearGradient>
    </Defs>
  );
});

const SKYLINE_TOTAL = SKYLINE.reduce((a, b) => a + b.w, 0);
const SKYLINE_AT = SKYLINE.map((_, i) =>
  SKYLINE.slice(0, i).reduce((a, b) => a + b.w, 0),
);
const Skyline = memo(function Skyline({
  x,
  y,
  w,
  h,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  const sc = w / SKYLINE_TOTAL;
  return (
    <G opacity={0.85}>
      {SKYLINE.map((b, i) => {
        const bw = b.w * sc;
        const bh = b.h * h;
        const cur = x + SKYLINE_AT[i] * sc;
        return (
          <G key={i}>
            <Rect
              x={cur}
              y={y - bh}
              width={bw - 1}
              height={bh}
              fill={i % 3 ? "#9DB2C6" : "#8FA6BC"}
            />
            {b.spire ? (
              <Rect
                x={cur + bw / 2 - 0.6}
                y={y - bh - h * 0.25}
                width={1.2}
                height={h * 0.25}
                fill="#8FA6BC"
              />
            ) : null}
          </G>
        );
      })}
    </G>
  );
});
