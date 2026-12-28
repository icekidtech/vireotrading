import type { Metadata } from "next";
import { SendConfirmation } from "@/components/SendConfirmation";
import { ProfileForm } from "@/components/settings/ProfileForm";
import { requireUser } from "@/lib/dal";
import { displayName, initialOf } from "@/lib/display";
import settings from "@/components/settings/settings.module.css";
import styles from "../../app.module.css";

export const metadata: Metadata = { title: "Profile · Settings" };

export default async function ProfilePage() {
  const user = await requireUser();
  const memberSince = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(user.createdAt);

  return (
    <section className={styles.panel} aria-labelledby="profile-title">
      <div className={settings.identity}>
        <span className={settings.bigAvatar} aria-hidden="true">
          {initialOf(user)}
        </span>
        <div>
          <h2 id="profile-title">{displayName(user)}</h2>
          <p>{user.name ? user.email : "Add your name below so we know what to call you."}</p>
        </div>
      </div>
      <ProfileForm name={user.name} />
      <dl className={settings.facts}>
        <div className={settings.fact}>
          <dt>Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div className={settings.fact}>
          <dt>Email status</dt>
          <dd>
            <span className={`${settings.badge} ${user.emailVerified ? settings.confirmed : settings.unconfirmed}`}>{user.emailVerified ? "Confirmed" : "Not confirmed yet"}</span>
          </dd>
          {user.emailVerified ? null : <SendConfirmation />}
        </div>
        <div className={settings.fact}>
          <dt>Member since</dt>
          <dd>{memberSince}</dd>
        </div>
      </dl>
    </section>
  );
}
