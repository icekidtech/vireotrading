import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Checklist } from "@/components/playbooks/Checklist";
import { SaveButton } from "@/components/playbooks/SaveButton";
import { requireUser } from "@/lib/dal";
import { DIRECTION_LABELS, LEVEL_LABELS, marketsText, STYLE_LABELS, timeframesText, type Playbook } from "@/lib/playbooks";
import { loadPlaybook } from "@/lib/playbooks-server";
import playbookStyles from "@/components/playbooks/playbooks.module.css";
import styles from "../../app.module.css";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const data = await loadPlaybook(id);
  return { title: data && data !== "missing" ? data.playbook.title : "Playbook" };
}

function Steps({ title, items }: { title: string; items: string[] }) {
  return (
    <div className={playbookStyles.step}>
      <h3>{title}</h3>
      <ol>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <section className={playbookStyles.section}>
      <h2 className={playbookStyles.sectionTitle}>{title}</h2>
      <ul className={playbookStyles.plain}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export default async function PlaybookPage({ params }: { params: Params }) {
  const user = await requireUser();
  const { id } = await params;
  const data = await loadPlaybook(id);
  if (data === "missing") notFound();
  if (data === null) {
    return (
      <div data-roomy>
        <Link href="/playbooks" className={playbookStyles.back}>
          ← All playbooks
        </Link>
        <p className={playbookStyles.empty}>This playbook is not available right now. Try again in a moment.</p>
      </div>
    );
  }
  const p: Playbook = data.playbook;

  return (
    <div data-roomy>
      <Link href="/playbooks" className={playbookStyles.back}>
        ← All playbooks
      </Link>

      <header className={`${playbookStyles.tone} ${playbookStyles.hero}`} data-tone={p.style} data-mark={STYLE_LABELS[p.style]}>
        <div className={playbookStyles.badges}>
          <span className={playbookStyles.badge}>{LEVEL_LABELS[p.level]}</span>
          <span className={playbookStyles.badgeQuiet}>{STYLE_LABELS[p.style]}</span>
          <span className={playbookStyles.badgeQuiet}>{DIRECTION_LABELS[p.direction]}</span>
        </div>
        <h1 className={playbookStyles.heroTitle}>{p.title}</h1>
        <p className={playbookStyles.heroSummary}>{p.summary}</p>
        <dl className={playbookStyles.facts}>
          <div>
            <dt>Markets</dt>
            <dd>{marketsText(p.markets)}</dd>
          </div>
          <div>
            <dt>Timeframes</dt>
            <dd>{timeframesText(p.timeframes)}</dd>
          </div>
          <div>
            <dt>Written by</dt>
            <dd>{p.author.name}</dd>
          </div>
          <div>
            <dt>Checked</dt>
            <dd>{p.reviewedAt}</dd>
          </div>
        </dl>
        <div className={playbookStyles.actions}>
          <Link href={`/chart?market=${p.practiseOn}`} className={`button ${playbookStyles.cta}`}>
            Practise on the chart
          </Link>
          <SaveButton id={p.id} initialSaved={user.playbookBookmarks} />
        </div>
      </header>

      <div className={playbookStyles.body}>
        <div>
          <section className={playbookStyles.section}>
            <h2 className={playbookStyles.sectionTitle}>How it works</h2>
            <div className={playbookStyles.prose}>
              {p.idea.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </section>

          <section className={`${playbookStyles.section} ${playbookStyles.tone}`} data-tone={p.style}>
            <h2 className={playbookStyles.sectionTitle}>The plan</h2>
            <div className={playbookStyles.steps}>
              <Steps title="What to look for" items={p.setup} />
              <Steps title="Entry" items={p.entry} />
              <Steps title="Stop" items={p.stop} />
              <Steps title="Target" items={p.target} />
            </div>
          </section>

          <List title="Where it goes wrong" items={p.risks} />
          <List title="Common mistakes" items={p.mistakes} />
        </div>

        <aside className={`${playbookStyles.aside} ${playbookStyles.asideStack}`}>
          <section className={styles.panel} aria-labelledby="checklist-title">
            <h2 id="checklist-title" className={styles.panelTitle}>
              Before you trade
            </h2>
            <p className={styles.panelText}>Answer each with yes before an entry.</p>
            <div className={styles.panelBody}>
              <Checklist items={p.checklist} />
            </div>
          </section>

          {p.tools.length > 0 ? (
            <section className={styles.panel} aria-labelledby="tools-title">
              <h2 id="tools-title" className={styles.panelTitle}>
                Tools on the chart
              </h2>
              <div className={styles.panelBody}>
                <ul className={playbookStyles.tags}>
                  {p.tools.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}

          <p className={playbookStyles.byline}>
            Written by {p.author.profileUrl ? <a href={p.author.profileUrl} target="_blank" rel="noopener noreferrer">{p.author.name}</a> : p.author.name}. The example market ({p.practiseOn}) is somewhere to practise, not a claim that the approach works better there.
          </p>
        </aside>
      </div>

      <p className={playbookStyles.notice}>{data.disclaimer}</p>
    </div>
  );
}
