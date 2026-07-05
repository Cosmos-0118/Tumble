interface SandboxHelpProps {
  showHelp: boolean;
}

export function SandboxHelp({ showHelp }: SandboxHelpProps) {
  if (!showHelp) return null;

  return (
    <div className="absolute inset-x-0 top-16 z-10 flex justify-center px-4">
      <div className="max-w-md rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-center text-sm text-white/80 backdrop-blur-2xl">
        Tap or drag on the canvas to interact, then use the toolbar to switch tools.
      </div>
    </div>
  );
}
