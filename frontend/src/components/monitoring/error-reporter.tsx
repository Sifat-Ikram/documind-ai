"use client";

import { useEffect } from "react";
import { installClientErrorReporting } from "@/lib/error-reporter";

/** Mounted once in the root layout; renders nothing. */
export function ErrorReporter() {
  useEffect(() => installClientErrorReporting(), []);
  return null;
}
