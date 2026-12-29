import type { Metadata } from "next";
import { FilteredUsers } from "@/components/FilteredUsers";

export const metadata: Metadata = { title: "New this week" };

export default function NewUsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <FilteredUsers searchParams={searchParams} filter="new" title="New this week" intro="Accounts that signed up in the last 7 days, newest first." empty="Nobody has signed up in the last 7 days." />;
}
