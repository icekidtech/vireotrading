"use client";

import { useActionState, useState } from "react";
import { signOutOthersAction, updateProfileAction, type Result } from "@/app/actions";

const Said = ({ result }: { result: Result }) => (
  <>
    {result.error ? <p className="error" role="alert">{result.error}</p> : null}
    {result.done ? <p className="muted" role="status">{result.done}</p> : null}
  </>
);

/** The admin's name: shown as text, changed with Edit, then Save or Cancel. Their email and what they may do are the super admin's to change. */
export function ProfileForm({ name, email, access }: { name: string; email: string; access: string }) {
  const [editing, setEditing] = useState(false);
  const [result, action, pending] = useActionState(async (previous: Result, form: FormData) => {
    const next = await updateProfileAction(previous, form);
    if (next.done) setEditing(false);
    return next;
  }, {});
  return (
    <section className="card wide" aria-labelledby="profile">
      <h2 id="profile">Profile</h2>
      <dl className="details">
        <div>
          <dt>Name</dt>
          <dd>
            {editing ? (
              <form action={action} className="row">
                <input name="name" defaultValue={name} minLength={2} maxLength={80} required autoFocus aria-label="Your name" />
                <button className="button" type="submit" disabled={pending}>Save</button>
                <button className="button quiet" type="button" onClick={() => setEditing(false)}>Cancel</button>
              </form>
            ) : (
              <span className="row">
                {name}
                <button className="button quiet small" type="button" onClick={() => setEditing(true)}>Edit</button>
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{email}<p className="muted">It is how you sign in. The super admin can change it for you.</p></dd>
        </div>
        <div>
          <dt>Access</dt>
          <dd>{access}</dd>
        </div>
      </dl>
      <Said result={result} />
    </section>
  );
}

export function OtherBrowsersForm() {
  const [result, action, pending] = useActionState(signOutOthersAction, {});
  return (
    <form action={action} className="card wide">
      <h2>Other browsers</h2>
      <p className="muted">Signed in on a computer you no longer use? This signs you out everywhere except here.</p>
      <div className="row">
        <button className="button quiet" type="submit" disabled={pending}>Sign out my other browsers</button>
      </div>
      <Said result={result} />
    </form>
  );
}
