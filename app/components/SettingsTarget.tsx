"use client";

import { createContext, useContext, useState } from "react";


const SettingsTarget = createContext<{
  keepSettings: boolean;
  setKeepSettings: (keepSettings: boolean) => void;
} | null>(null);

// Keep both screens on Settings until the user chooses another section. A fresh visit still opens Home or Dashboard.
export function SettingsTargetProvider({ children }: { children: React.ReactNode }) {
  const [keepSettings, setKeepSettings] = useState(false);
  return <SettingsTarget.Provider value={{ keepSettings, setKeepSettings }}>{children}</SettingsTarget.Provider>;
}

export function useSettingsTarget() {
  const value = useContext(SettingsTarget);
  if (!value) throw new Error("Missing SettingsTargetProvider");
  return value;
}
