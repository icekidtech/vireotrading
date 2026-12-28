import Image from "next/image";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { Nav } from "@/components/Nav";
import { read, requireAdmin } from "@/lib/api";
import type { Overview } from "@/lib/types";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const { waiting } = await read<Overview>("/admin/overview");
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <Image src="/vireo-mark.png" alt="" width={26} height={23} />
          Vireo admin
        </Link>
        <Nav waiting={waiting} />
        <div className="account">
          <p>{admin.name ?? admin.email}</p>
          <form action={signOut}>
            <button className="button quiet" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
