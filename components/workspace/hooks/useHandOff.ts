"use client";

import { useEffect, useEffectEvent } from "react";
import { takeHandOffFiles } from "@/lib/handoff";

/**
 * Picks up files handed to this tool from another page (the home page's drop
 * zone, or another tool) and passes them to `onFiles`, once, after mounting.
 */
export function useHandOff(tool: string, onFiles: (files: File[]) => void) {
  const receive = useEffectEvent(onFiles);
  useEffect(() => {
    const files = takeHandOffFiles(tool);
    if (files.length) receive(files);
  }, [tool]);
}
