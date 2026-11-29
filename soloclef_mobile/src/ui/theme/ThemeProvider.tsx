// The app's light and dark themes: the phone's setting unless the person
// chose one (lib appearance.ts), with the navigation theme, the status bar
// and the root view's background following it.
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationTheme } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, useColorScheme } from "react-native";

import { loadAppearance, resolveScheme, saveAppearance, type Appearance } from "./appearance";
import { dark, light, type Palette } from "./tokens";

type Theme = {
  scheme: "light" | "dark";
  colors: Palette;
  appearance: Appearance;
  setAppearance: (value: Appearance) => void;
};

const Ctx = createContext<Theme>({ scheme: "light", colors: light, appearance: "system", setAppearance: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>("system");
  useEffect(() => {
    loadAppearance().then(setAppearanceState);
  }, []);
  const scheme = resolveScheme(appearance, system);
  const colors = scheme === "dark" ? dark : light;
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);
  const value = useMemo<Theme>(
    () => ({
      scheme,
      colors,
      appearance,
      setAppearance: (next) => {
        setAppearanceState(next);
        saveAppearance(next);
      },
    }),
    [scheme, colors, appearance],
  );
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navigation = {
    ...base,
    colors: { ...base.colors, background: colors.bg, card: colors.card, text: colors.fg, border: colors.border, primary: colors.fg },
  };
  return (
    <Ctx.Provider value={value}>
      <NavigationTheme value={navigation}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        {children}
      </NavigationTheme>
    </Ctx.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(Ctx);
}

/** Styles drawn from the theme, made once per scheme. */
export function makeStyles<T extends StyleSheet.NamedStyles<T>>(build: (c: Palette) => T): () => T {
  const made = new Map<Palette, T>();
  return function useStyles() {
    const { colors } = useTheme();
    let styles = made.get(colors);
    if (!styles) {
      styles = StyleSheet.create(build(colors));
      made.set(colors, styles);
    }
    return styles;
  };
}
