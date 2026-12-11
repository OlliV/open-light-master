/**
 * The EVA-UI faces, loaded with next/font. Each one sets the CSS variable the
 * stylesheets read, so keep the variable names. Original uses Barlow
 * Condensed, Shippori Mincho, Newsreader, League Gothic, Share Tech Mono,
 * Archivo and Courier Prime; Modern and Mono use only Geist and Geist Mono.
 * Put evaFontVariables on the element with class eva-root (EvaShell does).
 */
import {
  Archivo,
  Barlow_Condensed,
  Courier_Prime,
  Geist,
  Geist_Mono,
  League_Gothic,
  Newsreader,
  Share_Tech_Mono,
  Shippori_Mincho_B1,
} from "next/font/google";

const mincho = Shippori_Mincho_B1({
  variable: "--eva-mincho",
  subsets: ["latin"],
  weight: ["800"],
  display: "swap",
});

const telop = Barlow_Condensed({
  variable: "--eva-telop",
  subsets: ["latin"],
  weight: ["500", "700"],
  display: "swap",
});

const display = League_Gothic({
  variable: "--eva-display",
  subsets: ["latin"],
  display: "swap",
});

const serif = Newsreader({
  variable: "--eva-serif",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

const mono = Share_Tech_Mono({
  variable: "--eva-mono",
  subsets: ["latin"],
  weight: ["400"],
  display: "swap",
});

/** Wide grotesk with a width axis, for the Fleming themes' micro type. */
const wide = Archivo({
  variable: "--eva-wide",
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});

/** Typewriter slab for the logic-flow listings. */
const typewriter = Courier_Prime({
  variable: "--eva-type",
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
});

/** The Modern and Mono themes are set entirely in Geist. */
const geist = Geist({ variable: "--eva-geist", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--eva-geist-mono", subsets: ["latin"], display: "swap" });

export const evaFontVariables = [mincho, telop, display, serif, mono, wide, typewriter, geist, geistMono]
  .map((f) => f.variable)
  .join(" ");
