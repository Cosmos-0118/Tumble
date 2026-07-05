import { useEffect, useRef, useState } from "react";
import type { BallType, Tool } from "../types";
import { AudioEngine } from "../audio/audio-engine";
import { PhysicsEngine } from "../physics/physics-engine";

export function useSandbox() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const physicsEngineRef = useRef<PhysicsEngine | null>(null);
  const audioEngineRef = useRef<AudioEngine | null>(null);

  const [tool, setTool] = useState<Tool>("ball");
  const [ballType, setBallType] = useState<BallType>("normal");
  const [dupSize, setDupSize] = useState(140);
  const [ballCount, setBallCount] = useState(0);
  const [partsCount, setPartsCount] = useState(0);
  const [showHelp, setShowHelp] = useState(true);

  useEffect(() => {
    if (!canvasRef.current || !wrapperRef.current) return;
    const audio = new AudioEngine();
    audioEngineRef.current = audio;

    const physics = new PhysicsEngine(canvasRef.current, wrapperRef.current, {
      onCountsChange: (balls, parts) => {
        setBallCount(balls);
        setPartsCount(parts);
      },
      playTone: (freq, vol, type) => audio.playTone(freq, vol, type),
      playBlast: (freq, intensity) => audio.playBlast(freq, intensity),
      onPointerDown: () => setShowHelp(false),
    });

    physicsEngineRef.current = physics;
    physics.setTool(tool);
    physics.setBallType(ballType);
    physics.setDupSize(dupSize);

    return () => {
      physics.destroy();
      audio.destroy();
      physicsEngineRef.current = null;
      audioEngineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    physicsEngineRef.current?.setTool(tool);
  }, [tool]);
  useEffect(() => {
    physicsEngineRef.current?.setBallType(ballType);
  }, [ballType]);
  useEffect(() => {
    physicsEngineRef.current?.setDupSize(dupSize);
  }, [dupSize]);

  return {
    canvasRef,
    wrapperRef,
    tool,
    setTool,
    ballType,
    setBallType,
    dupSize,
    setDupSize,
    ballCount,
    partsCount,
    showHelp,
    rainBalls: () => physicsEngineRef.current?.rainBalls(),
    clearBalls: () => physicsEngineRef.current?.clearBalls(),
    clearAll: () => physicsEngineRef.current?.clearAll(),
  };
}
export type UseSandboxReturn = ReturnType<typeof useSandbox>;
