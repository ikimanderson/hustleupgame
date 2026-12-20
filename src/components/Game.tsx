"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import portrait from "@/assets/title-portrait.webp";
import { VIEW_H, VIEW_W } from "@/game/config";
import { Engine } from "@/game/engine";
import type { Action } from "@/game/input";
import type { Scene } from "@/game/render";

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true">
      <path d={dir === "left" ? "M11 2 L3 8 L11 14 Z" : "M5 2 L13 8 L5 14 Z"} fill="currentColor" />
    </svg>
  );
}

export default function Game() {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [muted, setMuted] = useState(false);
  const [scene, setScene] = useState<Scene>("title");
  const [canFull, setCanFull] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    const box = frame.current;
    const padEl = pad.current;
    if (!c || !box || !padEl) return;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const e = new Engine(c, {
      debug: process.env.NODE_ENV !== "production",
      touch,
      onMuted: setMuted,
      onScene: setScene,
    });
    engine.current = e;
    e.start();

    // Integer scaling keeps every pixel square; small screens fill the width instead.
    // The canvas's 4px border sits outside its drawing area (content-box), so leave room for it.
    const BORDER = 8;
    // A phone held sideways gets a fixed box between the thumb controls (the CSS marks it
    // with --fill); everywhere else the canvas sizes to the window, leaving room below it.
    const fills = () => getComputedStyle(box).getPropertyValue("--fill").trim() === "1";
    const fit = () => {
      const availW = box.clientWidth - BORDER;
      const availH = (fills() ? box.clientHeight : Math.max(240, window.innerHeight - (touch ? 190 : 120))) - BORDER;
      const k = Math.min(Math.floor(availW / VIEW_W), Math.floor(availH / VIEW_H));
      const s = k >= 2 ? k : Math.min(availW / VIEW_W, availH / VIEW_H);
      c.style.width = `${Math.floor(VIEW_W * s)}px`;
      c.style.height = `${Math.floor(VIEW_H * s)}px`;
    };
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    window.addEventListener("resize", fit);
    fit();

    // On-screen buttons: native listeners so preventDefault stops scrolling and zoom
    const offs: (() => void)[] = [];
    padEl.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((btn) => {
      const a = btn.dataset.action as Action;
      const down = (ev: PointerEvent) => {
        ev.preventDefault();
        e.input.setVirtual(a, true);
        try {
          btn.setPointerCapture(ev.pointerId);
        } catch {
          /* capture is a nicety; the press still counts */
        }
      };
      const up = () => e.input.setVirtual(a, false);
      const menu = (ev: Event) => ev.preventDefault();
      btn.addEventListener("pointerdown", down);
      for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) btn.addEventListener(t, up);
      btn.addEventListener("contextmenu", menu);
      offs.push(() => {
        btn.removeEventListener("pointerdown", down);
        for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) btn.removeEventListener(t, up);
        btn.removeEventListener("contextmenu", menu);
      });
    });

    const t = setTimeout(() => setCanFull(!!document.documentElement.requestFullscreen), 0);
    return () => {
      clearTimeout(t);
      offs.forEach((f) => f());
      ro.disconnect();
      window.removeEventListener("resize", fit);
      e.destroy();
      engine.current = null;
    };
  }, []);

  const fullscreen = () => {
    const el = frame.current?.closest(".cabinet") as HTMLElement | null;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void el.requestFullscreen?.().catch(() => {});
  };

  return (
    <div className="game">
      <div className="screen" ref={frame}>
        <div className="stage">
          <canvas
            ref={canvas}
            width={VIEW_W}
            height={VIEW_H}
            aria-label="Hustle up the Hancock game screen"
            role="img"
            onPointerDown={() => engine.current?.audio.unlock()}
          />
          {/* Title-screen portrait, laid over the canvas at screen resolution so the shirt lettering stays crisp */}
          <div className="title-art" hidden={scene !== "title"}>
            <Image src={portrait} alt="" sizes="(max-width: 700px) 45vw, 460px" loading="eager" draggable={false} />
          </div>
        </div>
      </div>
      <div className="pad" ref={pad} aria-label="Touch controls">
        <div className="pad-dirs">
          <button type="button" className="padbtn" data-action="left" aria-label="Left">
            <Arrow dir="left" />
          </button>
          <button type="button" className="padbtn" data-action="right" aria-label="Right">
            <Arrow dir="right" />
          </button>
        </div>
        <button type="button" className="padbtn pad-jump" data-action="jump" aria-label="Jump">
          Jump
        </button>
      </div>
      <div className="bar">
        <button
          type="button"
          className="chip"
          onClick={() => engine.current?.input.setVirtual("pause", true)}
          disabled={scene === "title"}
        >
          {scene === "pause" ? "Resume" : "Pause"}
        </button>
        <button type="button" className="chip" onClick={() => engine.current?.toggleMute()} aria-pressed={muted}>
          {muted ? "Sound off" : "Sound on"}
        </button>
        {canFull && (
          <button type="button" className="chip" onClick={fullscreen}>
            Full screen
          </button>
        )}
      </div>
    </div>
  );
}
