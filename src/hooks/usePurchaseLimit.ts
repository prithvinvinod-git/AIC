"use client";

import { useEffect, useState } from "react";
import { DEFAULT_CONFIG } from "@/lib/constants";
import { api } from "@/lib/clientApi";

/** Cached purchase approval limit (₹). Falls back to the default if unavailable. */
export function usePurchaseLimit(): number {
  const [limit, setLimit] = useState<number>(DEFAULT_CONFIG.purchaseApprovalLimit);

  useEffect(() => {
    let alive = true;
    api<{ purchaseApprovalLimit: number }>("/api/config/purchase-limit")
      .then((res) => {
        if (alive && typeof res.purchaseApprovalLimit === "number") {
          setLimit(res.purchaseApprovalLimit);
        }
      })
      .catch(() => {
        // Keep default; the server is the source of truth.
      });
    return () => {
      alive = false;
    };
  }, []);

  return limit;
}
