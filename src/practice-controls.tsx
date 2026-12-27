import { storage as localStorage } from "./storage";
import { useEffect, useState } from "react";

type Clock = { minutes: number; remaining: number; deadline: number };

function initialClock(key: string): Clock {
  try {
    const clock: Clock = JSON.parse(localStorage.getItem(key) ?? "null");
    if (clock.minutes >= 1 && clock.minutes <= 300 && Number.isFinite(clock.deadline) && Number.isFinite(clock.remaining)) return clock;
  } catch { /* Storage is optional. */ }
  return { minutes: 20, remaining: 1200000, deadline: 0 };
}

export function PracticeTimer({ id }: { id: string }) {
  const key = "practice-timer:" + id;
  const [clock, setClock] = useState(() => initialClock(key));
  const [now, setNow] = useState(Date.now);
  const running = clock.deadline > 0;
  const remaining = running ? Math.max(0, clock.deadline - now) : clock.remaining;
  const seconds = Math.ceil(remaining / 1000);
  const display = [Math.floor(seconds / 60), seconds % 60].map(v => String(v).padStart(2, "0")).join(":");
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(clock)); } catch { /* Keep the live timer. */ }
    if (!clock.deadline) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= clock.deadline) setClock({ ...clock, deadline: 0, remaining: 0 });
    };
    tick();
    const handle = window.setInterval(tick, 250);
    return () => window.clearInterval(handle);
  }, [clock, key]);
  function reset(minutes: number) {
    setClock({ minutes, remaining: minutes * 60000, deadline: 0 });
  }
  function toggle() {
    const time = Date.now();
    setNow(time);
    if (running) setClock({ ...clock, remaining: Math.max(0, clock.deadline - time), deadline: 0 });
    else setClock({ ...clock, deadline: time + (clock.remaining || clock.minutes * 60000) });
  }
  return <div className="row clock-bar">
    <strong role="timer">{display}</strong>
    <button className="primary" onClick={toggle}>{running ? "暫停" : remaining && remaining < clock.minutes * 60000 ? "繼續" : "開始計時"}</button>
    <button onClick={() => reset(clock.minutes)}>重設</button>
    <label>限時 <input aria-label="限時分鐘" type="number" min="1" max="300" disabled={running}
      key={clock.minutes} defaultValue={clock.minutes} onBlur={e => {
        const minutes = Math.max(1, Math.min(300, Math.round(e.target.valueAsNumber || clock.minutes)));
        e.target.value = String(minutes);
        if (minutes !== clock.minutes) reset(minutes);
      }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}/> 分鐘</label>
    {[10,20,30,45,60].map(value => <button key={value} disabled={running}
      aria-pressed={value === clock.minutes} onClick={() => reset(value)}>{value} 分</button>)}
    {remaining === 0 && <strong role="alert">時間到！</strong>}
  </div>;
}

export function ResizeBar({ axis }: { axis: "width" | "height" }) {
  const horizontal = axis === "width";
  const key = "practice-" + axis;
  const min = horizontal ? 25 : 180;
  const max = horizontal ? 70 : 1400;
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem(key));
    // Older versions stored the 410px default on every visit.
    if (!horizontal && saved === 410 && !localStorage.getItem("practice:height-mode")) return undefined;
    return saved >= min && saved <= max ? saved : undefined;
  });
  useEffect(() => {
    if (!horizontal) localStorage.setItem("practice:height-mode", size == null ? "auto" : "manual");
    if (size == null) {
      document.documentElement.style.removeProperty("--" + key);
      localStorage.removeItem(key);
    } else {
      document.documentElement.style.setProperty("--" + key, size + (horizontal ? "%" : "px"));
      localStorage.setItem(key, String(size));
    }
  }, [key, size, horizontal]);
  const adjust = (value: number) => setSize(Math.min(max, Math.max(min, value)));
  return <div tabIndex={0} role="separator" aria-label={horizontal ? "調整題面寬度" : "調整編輯器高度"}
    aria-orientation={horizontal ? "vertical" : "horizontal"}
    title="拖曳調整，按兩下自動適應視窗"
    aria-valuenow={size ?? (horizontal ? 43 : undefined)} aria-valuetext={size == null ? "自動" : undefined}
    aria-valuemin={min} aria-valuemax={max}
    className={"resize-bar resize-" + axis}
    onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const box = e.currentTarget.parentElement!.getBoundingClientRect();
      adjust(Math.round(horizontal ? 100 * (e.clientX - box.left) / box.width : e.clientY - box.top));
    }}
    onDoubleClick={() => setSize(undefined)}
    onKeyDown={e => {
      const decrease = horizontal ? "ArrowLeft" : "ArrowUp";
      const increase = horizontal ? "ArrowRight" : "ArrowDown";
      if (e.key === increase || e.key === decrease) {
        e.preventDefault();
        const current = size ?? (horizontal ? 43 : e.currentTarget.offsetTop - e.currentTarget.parentElement!.offsetTop);
        adjust(current + (e.key === increase ? 1 : -1) * (horizontal ? 2 : 25));
      }
    }}/>;
}
