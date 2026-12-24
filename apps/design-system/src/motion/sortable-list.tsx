"use client";

import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { spring, useMotionSafe } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Sortable = { id: string; name: string };

/**
 * A list people put in order, by dragging or with the arrows on each row. The
 * arrows are not optional: they are how the keyboard, a screen reader and
 * anyone who cannot drag do the same.
 */
export function SortableList<T extends Sortable>({
  label,
  items,
  onItemsChange,
  children,
  className,
}: {
  label: string;
  items: T[];
  onItemsChange: (items: T[]) => void;
  /** What the row shows. The name alone, if left out. */
  children?: (item: T) => ReactNode;
  className?: string;
}) {
  const [notice, setNotice] = useState("");

  function move(index: number, step: -1 | 1) {
    const target = index + step;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onItemsChange(next);
    setNotice(`${items[index].name}, posição ${target + 1} de ${items.length}`);
  }

  return (
    <>
      <Reorder.Group axis="y" values={items} onReorder={onItemsChange} aria-label={label} className={cn("grid gap-2", className)}>
        {items.map((item, index) => (
          <SortableRow key={item.id} item={item} first={index === 0} last={index === items.length - 1} onMove={(step) => move(index, step)}>
            {children ? children(item) : item.name}
          </SortableRow>
        ))}
      </Reorder.Group>
      <span aria-live="polite" className="sr-only">
        {notice}
      </span>
    </>
  );
}

function SortableRow<T extends Sortable>({
  item,
  first,
  last,
  onMove,
  children,
}: {
  item: T;
  first: boolean;
  last: boolean;
  onMove: (step: -1 | 1) => void;
  children: ReactNode;
}) {
  const { reduce, transition } = useMotionSafe();
  const controls = useDragControls();
  // `disabled` would drop the focus when the row reaches the end of the list.
  const arrow = "size-8 aria-disabled:opacity-40";
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      transition={transition({ layout: spring.snappy })}
      whileDrag={reduce ? undefined : { scale: 1.02 }}
      className="flex items-center gap-2 rounded-[var(--radius-inner)] border border-hairline bg-pure-snow py-1.5 pr-1.5 pl-2 text-body text-near-ink"
    >
      <span aria-hidden onPointerDown={(event) => controls.start(event)} className="grid size-8 shrink-0 cursor-grab touch-none place-items-center text-soft-ink active:cursor-grabbing">
        <GripVertical className="size-4" />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      <Button variant="ghost" size="icon" className={arrow} aria-label={`Subir ${item.name}`} aria-disabled={first} onClick={() => onMove(-1)}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon" className={arrow} aria-label={`Descer ${item.name}`} aria-disabled={last} onClick={() => onMove(1)}>
        <ArrowDown />
      </Button>
    </Reorder.Item>
  );
}
