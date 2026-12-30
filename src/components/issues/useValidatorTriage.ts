"use client";

import { useEffect, useState, useCallback } from "react";
import { api } from "@/lib/clientApi";
import type { Category } from "@/lib/types";
import type { Issue, AISuggestion } from "@/lib/types";

interface UseValidatorTriageResult {
  categories: Category[];
  priority: string;
  setPriority: (p: string) => void;
  categoryId: string; // empty string = no category selected yet
  setCategoryId: (c: string) => void;
  defaultPriority: string;
  defaultCategoryId: string; // empty string = no default available
  aiSuggestion: AISuggestion | null;
  loading: boolean;
}

export function useValidatorTriage(issue: Issue): UseValidatorTriageResult {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [priorityChoice, setPriorityChoice] = useState<string | null>(null);
  const [categoryChoice, setCategoryChoice] = useState<string | null>(null);

  // Fetch active categories
  useEffect(() => {
    let cancelled = false;
    api<{ categories: Category[] }>("/api/categories")
      .then((res) => {
        if (!cancelled) {
          setCategories(res.categories);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // AI suggestion from issue
  const aiSuggestion = issue.aiSuggestion || null;

  // Derived defaults - update when AI suggestion arrives or categories load
  const defaultPriority: string = (() => {
    const aiP = aiSuggestion?.suggestedPriority;
    if (aiP && aiP >= 1 && aiP <= 5) return String(aiP);
    if (issue.priority >= 1 && issue.priority <= 5) return String(issue.priority);
    return "3";
  })();

  const defaultCategoryId: string = (() => {
    // 1. AI-suggested category name → match in active categories (case-insensitive)
    if (aiSuggestion?.category && categories.length) {
      const match = categories.find(
        (c) => c.name.toLowerCase() === aiSuggestion.category!.toLowerCase()
      );
      if (match?.id) return match.id;
    }
    // 2. Existing issue routing categoryId if present in active categories
    if (issue.routing?.categoryId && categories.length) {
      const match = categories.find((c) => c.id === issue.routing?.categoryId);
      if (match?.id) return match.id;
    }
    // 3. First active category
    return categories[0]?.id || "";
  })();

  // User overrides - null means "not edited yet", so derived defaults apply
  const priority = priorityChoice ?? defaultPriority;
  const categoryId = categoryChoice ?? defaultCategoryId;

  const setPriority = useCallback((p: string) => setPriorityChoice(p), []);
  const setCategoryId = useCallback((c: string) => setCategoryChoice(c), []);

  return {
    categories,
    priority,
    setPriority,
    categoryId,
    setCategoryId,
    defaultPriority,
    defaultCategoryId,
    aiSuggestion,
    loading,
  };
}