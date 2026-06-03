import { createContext, useContext, useState, type ReactNode } from "react";

interface Ctx {
  open: boolean;
  setOpen: (b: boolean) => void;
}

// Default is a safe no-op so components (e.g. Header) render fine outside a provider.
const CommandPaletteContext = createContext<Ctx>({ open: false, setOpen: () => {} });

export function useCommandPalette() {
  return useContext(CommandPaletteContext);
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <CommandPaletteContext.Provider value={{ open, setOpen }}>{children}</CommandPaletteContext.Provider>;
}
