"use client";

import { createContext, useContext } from "react";

/**
 * Three looks for one set of components. The components, their markup and
 * their drawings are identical in every theme; a theme only changes style.
 *
 * - `original`: the library as built, after the show's own screens. Flat,
 *   saturated, thick, boxed. This theme changes nothing.
 * - `modern`: the shadcn preset beXRUM4I (style Sera, zinc, Geist, radius
 *   none), dark, for surfaces and type: square solid cards, uppercase tracked
 *   labels. Data keeps its colour: amber live values, red alarm, a blue
 *   second series.
 * - `mono`: the same in pure greys, with no hue and no glow.
 *
 * Almost all of a theme is CSS: app/ui/evangelion/evangelion-themes.css, scoped
 * to `.eu-shell[data-fui]`. The two canvases can't read CSS, so they take a
 * skin (colours and stroke weights) from this file instead.
 */
export type EvaTheme = "original" | "modern" | "mono";

export const EVA_THEMES: { id: EvaTheme; label: string }[] = [
  { id: "original", label: "ORIGINAL" },
  { id: "modern", label: "MODERN" },
  { id: "mono", label: "MONO" },
];

/**
 * Canvas skins. The A.T. field and harmonics canvases draw the same thing in
 * every theme; a skin only supplies colours, stroke weights and the label face.
 * The `original` entries are the values the canvases shipped with.
 */
export type FieldSkin = {
  /** "spread" mode: flat ground and the neutral mesh */
  spreadBg: string;
  spreadWire: string;
  bg: [string, string, string];
  wire: [string, string, string, string];
  wireWidth: number;
  wireAlpha: number;
  /** hot, mid, low cell fills */
  operation: [string, string, string];
  breach: [string, string, string];
  /** r, g, b of the additive bloom, and its peak alpha */
  bloomOperation: [string, number];
  bloomBreach: [string, number];
  rulerWidth: number;
  rulerAlpha: number;
  grille: [number, number];
};

export const FIELD_SKIN: Record<EvaTheme, FieldSkin> = {
  original: {
    spreadBg: "#050506",
    spreadWire: "rgba(132, 138, 150, 0.5)",
    bg: ["#08051a", "#04080b", "#051408"],
    wire: ["#2f3ac2", "#1f6192", "#1e8e62", "#2ac448"],
    wireWidth: 1.05,
    wireAlpha: 0.72,
    operation: ["rgba(244, 102, 42, 0.94)", "rgba(186, 58, 30, 0.72)", "rgba(96, 28, 18, 0.44)"],
    breach: ["rgba(242, 50, 44, 0.95)", "rgba(164, 30, 26, 0.76)", "rgba(76, 17, 17, 0.5)"],
    bloomOperation: ["244, 108, 42", 0.22],
    bloomBreach: ["235, 42, 34", 0.24],
    rulerWidth: 1.5,
    rulerAlpha: 0.92,
    grille: [0.2, 0.1],
  },
  // the field sits on the card (no black well): zinc card behind, the grid in
  // EVA-UI blue, amber live cells cooling to vermilion, vermilion on breach
  modern: {
    spreadBg: "#18181b",
    spreadWire: "rgba(161, 161, 170, 0.32)",
    bg: ["#18181b", "#18181b", "#18181b"],
    wire: ["#5a69c4", "#4b58a8", "#3f4a8f", "#353f7a"],
    wireWidth: 1,
    wireAlpha: 0.55,
    operation: ["rgba(213, 180, 101, 0.96)", "rgba(224, 54, 28, 0.78)", "rgba(126, 31, 16, 0.55)"],
    breach: ["rgba(224, 54, 28, 0.96)", "rgba(150, 38, 19, 0.82)", "rgba(84, 24, 12, 0.7)"],
    bloomOperation: ["213, 180, 101", 0.08],
    bloomBreach: ["224, 54, 28", 0.12],
    rulerWidth: 1,
    rulerAlpha: 0.9,
    grille: [0, 0],
  },
  mono: {
    spreadBg: "#171717",
    spreadWire: "rgba(150, 150, 150, 0.4)",
    bg: ["#171717", "#171717", "#171717"],
    wire: ["#6a6a6a", "#5c5c5c", "#505050", "#464646"],
    wireWidth: 1,
    wireAlpha: 0.7,
    operation: ["rgba(240, 240, 240, 0.96)", "rgba(150, 150, 150, 0.78)", "rgba(78, 78, 78, 0.6)"],
    breach: ["rgba(255, 255, 255, 0.98)", "rgba(170, 170, 170, 0.84)", "rgba(88, 88, 88, 0.7)"],
    bloomOperation: ["255, 255, 255", 0.05],
    bloomBreach: ["255, 255, 255", 0.08],
    rulerWidth: 1,
    rulerAlpha: 0.9,
    grille: [0, 0],
  },
};

export type HarmonicsSkin = {
  /** a colour, or "transparent" to let the card behind show through */
  bg: string;
  cross: string;
  crossWidth: number;
  /** the dim tube behind */
  back: string;
  /** the three bands of the main tube, front to back */
  main: [string, string, string];
  /** the two bands of the dummy-plug tube */
  dummy: [string, string];
  /** the trim tube, in and out of tolerance */
  trim: [string, string];
  strand: number;
  rail: string;
  railHeight: number;
  scale: string;
  /** canvas font shorthand; `{wide}` is replaced with the theme's label face */
  font: string;
};

export const HARMONICS_SKIN: Record<EvaTheme, HarmonicsSkin> = {
  original: {
    bg: "#060405",
    cross: "rgba(244, 232, 220, 0.72)",
    crossWidth: 1.2,
    back: "rgba(175, 22, 16, 0.42)",
    main: ["rgba(72, 124, 255, 0.9)", "rgba(216, 78, 180, 0.9)", "rgba(248, 96, 36, 0.92)"],
    dummy: ["rgba(94, 227, 155, 0.92)", "rgba(50, 232, 216, 0.85)"],
    trim: ["rgba(240, 110, 52, 0.65)", "rgba(227, 28, 24, 0.92)"],
    strand: 1,
    rail: "#f4e8dc",
    railHeight: 3,
    scale: "#f4e8dc",
    font: '700 11px "Barlow Condensed", sans-serif',
  },
  modern: {
    bg: "transparent",
    cross: "rgba(159, 159, 169, 0.5)",
    crossWidth: 1,
    back: "rgba(126, 31, 16, 0.5)",
    main: ["rgba(90, 105, 196, 0.85)", "rgba(232, 68, 31, 0.8)", "rgba(213, 180, 101, 0.9)"],
    dummy: ["rgba(158, 156, 150, 0.85)", "rgba(216, 212, 204, 0.8)"],
    trim: ["rgba(130, 107, 58, 0.8)", "rgba(224, 54, 28, 0.95)"],
    strand: 0.6,
    rail: "#8c2810",
    railHeight: 1,
    scale: "#9f9fa9",
    font: "500 9px {wide}, sans-serif",
  },
  mono: {
    bg: "transparent",
    cross: "rgba(156, 156, 156, 0.5)",
    crossWidth: 1,
    back: "rgba(70, 70, 70, 0.6)",
    main: ["rgba(110, 110, 110, 0.9)", "rgba(170, 170, 170, 0.85)", "rgba(240, 240, 240, 0.92)"],
    dummy: ["rgba(140, 140, 140, 0.85)", "rgba(220, 220, 220, 0.8)"],
    trim: ["rgba(138, 138, 138, 0.8)", "rgba(255, 255, 255, 0.95)"],
    strand: 0.6,
    rail: "#6a6a6a",
    railHeight: 1,
    scale: "#9c9c9c",
    font: "500 9px {wide}, sans-serif",
  },
};

const Ctx = createContext<EvaTheme>("original");
export const EvaThemeProvider = Ctx.Provider;
export const useEvaTheme = () => useContext(Ctx);
