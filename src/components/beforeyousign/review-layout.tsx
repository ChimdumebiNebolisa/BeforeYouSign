"use client";

import { useLayoutEffect, type RefObject, useState } from "react";
import { ChevronLeft, ChevronRight, GripVertical } from "lucide-react";

type Region = RefObject<HTMLDivElement | null>;

export function useReviewLayout(header: Region, tabs: Region, body: Region) {
  const [bounds, setBounds] = useState({ split: false, min: 0, max: 100, stickyHeight: 0, inset: 0 });
  const [width, setWidth] = useState(60);

  useLayoutEffect(() => {
    const top = header.current!;
    const nav = tabs.current!;
    const content = body.current!;
    function measure() {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const available = Math.max(1, content.clientWidth - Math.max(44, 2.75 * rem));
      const min = Math.ceil(3200 * rem / available);
      const max = Math.floor(100 - 2400 * rem / available);
      const height = window.innerHeight;
      const headerHeight = top.offsetHeight + nav.offsetHeight;
      const split = min < max && height - headerHeight >= 25 * rem;
      const stickyHeight = height - nav.offsetHeight >= 20 * rem && nav.offsetHeight <= height / 4
        ? nav.offsetHeight : 0;
      const inset = headerHeight - stickyHeight;
      setBounds(prev => prev.min === min && prev.max === max && prev.split === split &&
        prev.stickyHeight === stickyHeight && prev.inset === inset ? prev : { split, min, max, stickyHeight, inset });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(top);
    observer.observe(nav);
    observer.observe(content);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [header, tabs, body]);

  const clamp = (value: number) => Math.max(bounds.min, Math.min(bounds.max, value));
  return { ...bounds, width: clamp(width), resize: (value: number) => setWidth(clamp(value)) };
}

export function ResizeHandle({ layout, body }: { layout: ReturnType<typeof useReviewLayout>; body: Region }) {
  const { width, min, max, resize } = layout;
  const control = "flex min-h-11 min-w-11 w-full items-center justify-center rounded-md text-primary hover:bg-accent disabled:opacity-40";
  return (
    <div className="flex min-h-0 flex-col items-center justify-center bg-background">
      <button className={control} aria-label="Widen source" disabled={width <= min} onClick={() => resize(width - 5)}>
        <ChevronLeft aria-hidden size={16} />
      </button>
      <div
        role="separator" tabIndex={0} aria-label="Resize review panes" aria-orientation="vertical"
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={width} aria-valuetext={width + "% analysis"}
        aria-controls="review-analysis"
        className="flex h-24 w-full touch-none cursor-col-resize items-center justify-center rounded-md text-control-border hover:bg-accent"
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = body.current!.getBoundingClientRect();
          const handle = e.currentTarget.offsetWidth;
          resize(Math.round(100 * (e.clientX - rect.left - handle / 2) / (rect.width - handle)));
        }}
        onKeyDown={e => {
          const sizes: Record<string, number> = { ArrowLeft: width - 2, ArrowRight: width + 2, Home: min, End: max };
          if (!(e.key in sizes)) return;
          e.preventDefault();
          resize(sizes[e.key]);
        }}
      >
        <GripVertical size={20} aria-hidden />
      </div>
      <button className={control} aria-label="Widen analysis" disabled={width >= max} onClick={() => resize(width + 5)}>
        <ChevronRight aria-hidden size={16} />
      </button>
    </div>
  );
}
