"use client";

import { StarIcon } from "./PlaybookCard";
import { useBookmarks } from "./useBookmarks";
import styles from "./playbooks.module.css";

/** Saves or un-saves the playbook on its own page. */
export function SaveButton({ id, initialSaved }: { id: string; initialSaved: string[] }) {
  const { saved, toggle, error } = useBookmarks(initialSaved);
  const isSaved = saved.includes(id);
  return (
    <>
      <button type="button" className={`button buttonQuiet ${styles.saveButton}`} aria-pressed={isSaved} onClick={() => void toggle(id)}>
        <StarIcon filled={isSaved} />
        {isSaved ? "Saved" : "Save"}
      </button>
      {error ? (
        <span role="alert" className={styles.problem}>
          {error}
        </span>
      ) : null}
    </>
  );
}
