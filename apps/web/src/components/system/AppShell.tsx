import { useEffect, useState, type ReactNode } from "react";
import { GroupedNav } from "./GroupedNav";
import { Topbar } from "./Topbar";
import { Classbar } from "./Classbar";
import { Statusbar } from "./Statusbar";
import { Boot } from "./Boot";
import { TweaksProvider, TweaksPanel, useTweaks } from "./tweaks";
import { CommandPalette } from "./CommandPalette";
import { CommandPaletteProvider, useCommandPalette } from "./command-palette-context";

function ShellInner({ children }: { children: ReactNode }) {
  const { open, setOpen } = useCommandPalette();
  const { tweaks } = useTweaks();
  const [booting, setBooting] = useState(() => !/[?&]noboot/.test(location.search) && !sessionStorage.getItem("mtn.booted"));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return (
    <div className={`app mtn${tweaks.scanlines ? " scanlines" : ""}`}>
      {booting && <Boot onDone={() => { sessionStorage.setItem("mtn.booted", "1"); setBooting(false); }} />}
      <Classbar />
      <Topbar />
      <GroupedNav />
      <div className="main">{children}</div>
      <Statusbar />
      <CommandPalette open={open} onClose={() => setOpen(false)} />
      <TweaksPanel />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <TweaksProvider>
      <CommandPaletteProvider>
        <ShellInner>{children}</ShellInner>
      </CommandPaletteProvider>
    </TweaksProvider>
  );
}
