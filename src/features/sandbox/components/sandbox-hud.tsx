interface SandboxHudProps {
  ballCount: number;
  partsCount: number;
}

export function SandboxHud({ ballCount, partsCount }: SandboxHudProps) {
  return (
    <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/80 backdrop-blur-2xl shadow-[0_8px_40px_rgba(0,0,0,0.35)]">
      <span>Balls {ballCount}</span>
      <span className="text-white/30">•</span>
      <span>Parts {partsCount}</span>
    </div>
  );
}
