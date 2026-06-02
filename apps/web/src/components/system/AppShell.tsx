import { useEffect, type ReactNode } from "react";
import { RailNav } from "./RailNav";
import { CommandPalette } from "./CommandPalette";
import { CommandPaletteProvider, useCommandPalette } from "./command-palette-context";

function ShellInner({ children }: { children: ReactNode }) {
  const { open, setOpen } = useCommandPalette();
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return (
    <div className="flex min-h-dvh">
      <RailNav />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      <CommandPalette open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <CommandPaletteProvider>
      <ShellInner>{children}</ShellInner>
    </CommandPaletteProvider>
  );
}
