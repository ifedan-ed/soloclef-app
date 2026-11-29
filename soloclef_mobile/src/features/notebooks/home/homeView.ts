// Grid or list, and All or Recent, on the Notebooks home: remembered on the
// phone (the web keeps the layout per browser).
import { useEffect, useState } from "react";

import { readPref, writePref } from "../../../lib/storage/prefs";
import type { HomeTab } from "./homeSections";

export type HomeLayout = "grid" | "list";

export function useHomeView() {
  const [layout, setLayoutState] = useState<HomeLayout>("grid");
  const [tab, setTabState] = useState<HomeTab>("all");
  useEffect(() => {
    readPref<{ layout?: HomeLayout; tab?: HomeTab }>("home-view").then((saved) => {
      if (saved?.layout === "list") setLayoutState("list");
      if (saved?.tab === "recent") setTabState("recent");
    });
  }, []);
  const save = (next: { layout: HomeLayout; tab: HomeTab }) => void writePref("home-view", next);
  return {
    layout,
    tab,
    setLayout: (next: HomeLayout) => {
      setLayoutState(next);
      save({ layout: next, tab });
    },
    setTab: (next: HomeTab) => {
      setTabState(next);
      save({ layout, tab: next });
    },
  };
}
