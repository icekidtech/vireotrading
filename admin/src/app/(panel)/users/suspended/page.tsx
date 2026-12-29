import type { Metadata } from "next";
import { FilteredUsers } from "@/components/FilteredUsers";

export const metadata: Metadata = { title: "Suspended accounts" };

export default function SuspendedUsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <FilteredUsers
      searchParams={searchParams}
      filter="suspended"
      title="Suspended accounts"
      intro="These accounts cannot sign in or use anything until the suspension is lifted. Open one to lift it."
      empty="No accounts are suspended."
      extra="suspended"
    />
  );
}
