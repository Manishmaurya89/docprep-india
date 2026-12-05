"use client";

import { useSyncExternalStore } from "react";
import { type MyTools, emptyMyTools, getMyTools, subscribeMyTools } from "./my-tools";

/** "Your tools" from this browser. Empty on the server and while hydrating, so the server HTML never depends on it. */
export function useMyTools(): MyTools {
  return useSyncExternalStore(subscribeMyTools, getMyTools, emptyMyTools);
}
