"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { EvaTheme } from "../theme";
import type { PostHandle, PostMode } from "./post-engine";

const noSubscribe = () => () => {};
let warned = false;
const warnOnce = (msg: string, detail?: unknown) => {
  if (warned) return;
  warned = true;
  console.warn(`[eva-post] ${msg}; drawing the page without post-processing`, detail ?? "");
};

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * The vgpu post layer for the Modern and Mono themes: grain, a gentle
 * vignette and bloom from the marked instruments, so the page reads as a
 * photograph of a screen. Never drawn for Original. P switches it off and on
 * (a clean frame for stills), `?post=0` starts with it off. Without WebGPU,
 * or once the device is lost, nothing is mounted and the page is untouched.
 */
export function EvaPostLayer({ theme }: { theme: EvaTheme }) {
  const fromQuery = useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(window.location.search).get("post"),
    () => null,
  );
  const [toggled, setToggled] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const on = toggled ?? (fromQuery !== "0" && fromQuery !== "off");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "p" && e.key !== "P") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTyping(e.target)) return;
      setToggled((v) => !(v ?? on));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  if (theme === "original" || !on || failed) return null;
  return <PostCanvases mode={theme} onFail={() => setFailed(true)} />;
}

function PostCanvases({ mode, onFail }: { mode: PostMode; onFail: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const handle = useRef<PostHandle | null>(null);
  const modeRef = useRef(mode);
  const failRef = useRef(onFail);
  useEffect(() => {
    modeRef.current = mode;
    failRef.current = onFail;
    handle.current?.setMode(mode);
  });

  useEffect(() => {
    const l = layer.current;
    if (!l) return;
    if (!("gpu" in navigator)) {
      warnOnce("WebGPU is not available");
      failRef.current();
      return;
    }
    // fresh canvases per run: a canvas keeps the WebGPU context of the
    // device that configured it, so a remount never shares one
    const a = document.createElement("canvas");
    const b = document.createElement("canvas");
    a.className = "eu-post-light";
    b.className = "eu-post-shade";
    l.append(a, b);
    let cancelled = false;
    void import("./post-engine")
      .then(({ startPost }) =>
        startPost(l, a, b, modeRef.current, (reason) => {
          warnOnce(`GPU device lost (${reason})`);
          failRef.current();
        }),
      )
      .then((h) => {
        if (cancelled) return h.stop();
        handle.current = h;
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        warnOnce("WebGPU could not start", err);
        failRef.current();
      });
    return () => {
      cancelled = true;
      handle.current?.stop();
      handle.current = null;
      a.remove();
      b.remove();
    };
  }, []);

  return <div ref={layer} className="eu-post" aria-hidden="true" />;
}
