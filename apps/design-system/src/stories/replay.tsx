import { RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

/** Shows an entrance as many times as people want to see it. */
export function Replay({ children }: { children: ReactNode }) {
  const [run, setRun] = useState(0);
  return (
    <div className="grid w-[min(440px,calc(100vw-104px))] gap-4">
      <div key={run}>{children}</div>
      <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setRun((count) => count + 1)}>
        <RotateCcw /> Repetir
      </Button>
    </div>
  );
}
