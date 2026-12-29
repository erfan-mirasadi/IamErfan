"use client";

import { useEffect } from "react";
import { trackLinks } from "@/lib/track";

export default function LinkStatistics() {
  useEffect(trackLinks, []);
  return null;
}
