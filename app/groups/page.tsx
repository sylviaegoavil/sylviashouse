"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { Group } from "@/lib/types";

/**
 * "Grilla de pedidos" entry point: no group picker any more. It opens the grid
 * of a default group straight away (APT Almuerzos when it exists, otherwise the
 * first group); users switch groups with the tabs inside the grid.
 */
function pickDefaultGroup(groups: Group[]): Group | undefined {
  const byName = (re: RegExp) => groups.find((g) => re.test(g.name));
  return byName(/APT.*ALMUERZO/i) ?? byName(/ALMUERZO/i) ?? groups[0];
}

export default function GroupsPage() {
  const router = useRouter();
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    fetch("/api/groups")
      .then((r) => r.json())
      .then((data) => {
        const groups: Group[] = Array.isArray(data) ? data : [];
        const target = pickDefaultGroup(groups);
        if (target) router.replace(`/groups/${target.id}`);
        else setEmpty(true);
      })
      .catch(() => {
        toast.error("Error al cargar grupos");
        setEmpty(true);
      });
  }, [router]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      {empty ? (
        <p className="text-[15px] text-[#6E5A50]">No hay grupos configurados para este cliente.</p>
      ) : (
        <Loader2 className="h-6 w-6 animate-spin text-[#C24E33]" />
      )}
    </div>
  );
}
