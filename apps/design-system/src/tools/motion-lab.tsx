import { cubicBezier, spring } from "motion";
import { useReducedMotion } from "motion/react";
import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { duration as durations, easing, spring as springs } from "@/lib/motion";

import { springToCss, type SpringPhysics } from "../../scripts/spring-css.mjs";
import { Slider } from "../components/slider";
import { Code, Panel } from "./ui";

type Mode = "mola" | "tempo";
type Movement = "deslizar" | "crescer" | "aparecer";
type Curve = keyof typeof easing;

const SPRINGS = { gentle: "Suave (gentle)", snappy: "Firme (snappy)", pill: "Indicador (pill)" } as const;
const CURVES: Record<Curve, string> = { easeOut: "Entrar (ease-out)", easeInOut: "Ir e voltar (ease-in-out)" };
const cssCurve = { easeOut: "ease-out", easeInOut: "ease-in-out" } as const;

const FRAMES: Record<Movement, Keyframe[]> = {
  deslizar: [{ transform: "translateX(0)" }, { transform: "translateX(var(--travel))" }],
  crescer: [{ transform: "scale(0.6)" }, { transform: "scale(1)" }],
  aparecer: [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }],
};

const physicsOf = (name: keyof typeof SPRINGS): Required<SpringPhysics> => ({ mass: 1, ...springs[name] });

/** 61 points of the curve, from 0 to 1 in time; a spring may pass 1. */
function sample(mode: Mode, physics: SpringPhysics, curve: Curve, time: number): number[] {
  const points = Array.from({ length: 61 }, (_, index) => index / 60);
  if (mode === "tempo") {
    const [x1, y1, x2, y2] = easing[curve];
    return points.map(cubicBezier(x1, y1, x2, y2));
  }
  const generator = spring({ keyframes: [0, 1], ...physics });
  return points.map((point) => generator.next(point * time).value);
}

export function MotionLab() {
  const reduce = useReducedMotion() ?? false;
  const [mode, setMode] = useState<Mode>("mola");
  const [physics, setPhysics] = useState(physicsOf("gentle"));
  const [curve, setCurve] = useState<Curve>("easeOut");
  const [milliseconds, setMilliseconds] = useState(durations.base * 1000);
  const [movement, setMovement] = useState<Movement>("deslizar");
  const piece = useRef<HTMLDivElement>(null);

  const preset = (Object.keys(SPRINGS) as (keyof typeof SPRINGS)[]).find((name) => {
    const known = physicsOf(name);
    return known.stiffness === physics.stiffness && known.damping === physics.damping && known.mass === physics.mass;
  });
  const css = mode === "mola" ? springToCss(physics) : { duration: `${milliseconds}ms`, curve: `cubic-bezier(${easing[curve].join(", ")})` };
  const time = Number.parseInt(css.duration);
  const points = sample(mode, physics, curve, time);
  const overshoot = Math.max(0, Math.max(...points) - 1);

  function play() {
    if (reduce || !piece.current) return;
    for (const animation of piece.current.getAnimations()) animation.cancel();
    piece.current.animate(FRAMES[movement], { duration: time, easing: css.curve, fill: "both" });
  }
  // Shows each change right away, once the slider rests.
  useEffect(() => {
    const timer = setTimeout(play, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `play` is new on every render
  }, [css.curve, css.duration, movement, reduce]);

  const verdict =
    mode === "tempo" && milliseconds > 350
      ? "Passa de 350 ms, o limite do TryJobs. Quem usa a tela o dia todo vai esperar por ela."
      : mode === "mola" && overshoot > 0.05
        ? `Passa ${Math.round(overshoot * 100)}% do ponto e volta. Esse balanço chama atenção: aumente o amortecimento.`
        : mode === "mola" && time > 700
          ? "Demora a assentar. Aumente a rigidez."
          : "Dentro das regras do TryJobs.";
  const good = verdict.startsWith("Dentro");

  const token = mode === "mola" ? preset && `var(--spring-${preset}-duration)\n      var(--spring-${preset})` : (Object.keys(durations) as (keyof typeof durations)[]).filter((name) => durations[name] * 1000 === milliseconds).map((name) => `var(--motion-${name}) var(--${cssCurve[curve]})`)[0];
  const timing = token ?? `${css.duration}\n      ${css.curve}`;
  const properties = { deslizar: ["translate"], crescer: ["scale"], aparecer: ["opacity", "translate"] }[movement];
  const motionCode =
    mode === "mola"
      ? preset
        ? `import { spring, useMotionSafe } from "@/lib/motion";\n\nconst { transition } = useMotionSafe();\n\n<motion.div transition={transition(spring.${preset})} />`
        : `<motion.div\n  transition={{\n    type: "spring",\n    stiffness: ${physics.stiffness},\n    damping: ${physics.damping},\n    mass: ${physics.mass},\n  }}\n/>`
      : `<motion.div\n  transition={{\n    duration: ${milliseconds / 1000},\n    ease: [${easing[curve].join(", ")}],\n  }}\n/>`;

  return (
    <Panel className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-5">
        <SegmentedControl<Mode> aria-label="Tipo de movimento" value={mode} onValueChange={setMode} options={[{ value: "mola", label: "Mola" }, { value: "tempo", label: "Tempo e curva" }]} />
        {mode === "mola" ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="lab-mola">Começar de</Label>
              <Select value={preset ?? ""} onValueChange={(name) => setPhysics(physicsOf(name as keyof typeof SPRINGS))}>
                <SelectTrigger id="lab-mola" className="w-full"><SelectValue placeholder="Mola própria" /></SelectTrigger>
                <SelectContent>{Object.entries(SPRINGS).map(([name, label]) => <SelectItem key={name} value={name}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Slider label="Rigidez" min={80} max={800} step={10} value={physics.stiffness} onValueChange={(stiffness) => setPhysics({ ...physics, stiffness })} />
            <Slider label="Amortecimento" min={8} max={60} value={physics.damping} onValueChange={(damping) => setPhysics({ ...physics, damping })} />
            <Slider label="Peso" min={0.4} max={2} step={0.1} value={physics.mass} onValueChange={(mass) => setPhysics({ ...physics, mass })} format={(mass) => mass.toLocaleString("pt-BR")} />
          </>
        ) : (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="lab-curva">Curva</Label>
              <Select value={curve} onValueChange={(name) => setCurve(name as Curve)}>
                <SelectTrigger id="lab-curva" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(CURVES).map(([name, label]) => <SelectItem key={name} value={name}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Slider label="Duração" min={50} max={800} step={10} value={milliseconds} onValueChange={setMilliseconds} format={(value) => `${value} ms`} />
          </>
        )}
        <SegmentedControl<Movement>
          aria-label="O que a peça faz"
          value={movement}
          onValueChange={setMovement}
          options={[{ value: "deslizar", label: "Deslizar" }, { value: "crescer", label: "Crescer" }, { value: "aparecer", label: "Aparecer" }]}
        />
      </div>

      <div className="grid min-w-0 content-start gap-4">
        <div className="@container flex h-28 items-center overflow-hidden rounded-[var(--radius-inner)] bg-card-inset px-5">
          <div ref={piece} data-testid="lab-piece" className="size-14 rounded-[var(--radius-inner)] bg-near-ink [--travel:calc(100cqw-56px)]" />
        </div>
        <Drawing points={points} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-small text-soft-ink">
            Assenta em <strong className="font-medium text-near-ink tabular-nums">{time} ms</strong>
          </p>
          <Button size="sm" disabled={reduce} onClick={play}><Play /> Repetir</Button>
        </div>
        <p role="status" className={good ? "text-small text-success-olive" : "text-small text-warning-ink"}>
          {reduce ? "Seu aparelho pede menos movimento, então a peça fica parada. A curva e o código continuam valendo." : verdict}
        </p>
      </div>

      <div className="grid min-w-0 gap-3 lg:col-span-2 lg:grid-cols-2">
        <Code title="React, com Motion" code={motionCode} />
        <Code title="CSS, em qualquer tecnologia" code={`.peca {\n  transition:\n    ${properties.map((property) => `${property} ${timing}`).join(",\n    ")};\n}`} />
      </div>
    </Panel>
  );
}

/** The curve: time runs to the right, the way gone runs up. The dashed line is the destination. */
function Drawing({ points }: { points: number[] }) {
  const x = (index: number) => 8 + (index / (points.length - 1)) * 304;
  const y = (value: number) => 92 - value * 68;
  return (
    <svg viewBox="0 0 320 104" role="img" aria-label="Curva do movimento" className="w-full rounded-[var(--radius-inner)] border border-hairline">
      <line x1="8" x2="312" y1={y(1)} y2={y(1)} className="stroke-mist-border" strokeDasharray="4 4" />
      <line x1="8" x2="312" y1={y(0)} y2={y(0)} className="stroke-mist-border" />
      <polyline points={points.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ")} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="stroke-near-ink" />
    </svg>
  );
}
