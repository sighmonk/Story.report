import Link from 'next/link';

import SiteFooter from '../../components/SiteFooter';
import styles from '../legal.module.css';

export const metadata = {
  title: 'Story.report — privacy',
  description:
    'What Story.report stores: no accounts, no analytics, credentials only for the duration of one render, and generated reports deleted automatically.',
};

export default function PrivacyPage() {
  return (
    <>
      <main className={styles.shell}>
        <Link href="/" className={styles.back}>
          ← Back to Story.report
        </Link>
        <h1 className={styles.title}>Privacy</h1>
        <p className={styles.updated}>Plain-language summary of what this instance keeps.</p>

        <h2 className={styles.heading}>The short version</h2>
        <ul className={styles.list}>
          <li className={styles.item}>
            There are no accounts and no sign-in. The service does not know who you are.
          </li>
          <li className={styles.item}>
            No analytics, advertising or third-party tracking scripts are loaded.
          </li>
          <li className={styles.item}>
            The username and API key you type are used for one render and are not written to a
            database or returned to other visitors.
          </li>
          <li className={styles.item}>
            The generated report is kept only for a short time in a directory tied to a random
            identifier in your browser cookie, then deleted automatically once it is no longer
            used.
          </li>
        </ul>

        <h2 className={styles.heading}>What is stored</h2>
        <p className={styles.paragraph}>
          Each render writes into a per-browser directory: the image, the aggregated
          <code> report.json</code>, and the artist artwork downloaded for that report. The run id
          lives in an <code>httpOnly</code> cookie (<code>sr_run</code>) so only the browser that
          asked for a report can open it. Directories are disposable: a periodic sweep deletes a
          run directory once it has not been modified for the retention window the operator set
          (24 hours by default), so an abandoned report disappears. The directory of the browser
          you are using is reused for your next report and is spared by the sweeps that your
          visits trigger, so the report you just made stays available between visits; a storage
          budget can evict it, or any other run, sooner.
        </p>
        <p className={styles.paragraph}>
          The credentials you enter are passed to the generator child process as environment
          variables and are discarded when it exits. They are never written to disk by this
          service. The source and the usernames you use are remembered in this browser
          (<code>localStorage</code> key <code>sr_account_v1</code>) so the generator, statistics and
          yearly wrapped do not ask for the same account again; the Last.fm API key is never stored.
          Use &ldquo;Forget this account&rdquo; on any of those pages to erase the entry.
        </p>

        <h2 className={styles.heading}>Third parties</h2>
        <p className={styles.paragraph}>
          Listening data is read from ListenBrainz, Libre.fm and MusicBrainz, or from the Last.fm
          API when you select the legacy source; those services see the requests made on your
          behalf. A Spotify export is unpacked in your browser and only the compact history is
          uploaded, so Spotify is never contacted by this server. Artist
          images and tags may be resolved through Deezer, Apple Music and the Cover Art Archive.
          These requests carry only the artist, album or track names needed for the image — never
          your credentials. See{' '}
          <a className={styles.link} href="https://listenbrainz.org/privacy/">
            ListenBrainz
          </a>
          ,{' '}
          <a className={styles.link} href="https://www.last.fm/legal/privacy">
            Last.fm
          </a>{' '}
          and{' '}
          <a className={styles.link} href="https://metabrainz.org/privacy">
            MetaBrainz
          </a>{' '}
          for their policies.
        </p>

        <h2 className={styles.heading}>Logs</h2>
        <p className={styles.paragraph}>
          The server writes structured lines for renders (source, duration, status). Logs are
          designed not to contain usernames, API keys or listening history. IP addresses are only
          kept in memory, briefly, to enforce rate limits.
        </p>

        <h2 className={styles.heading}>Questions</h2>
        <p className={styles.paragraph}>
          The source code is public. Open an issue at{' '}
          <a className={styles.link} href="https://github.com/sighmonk/Story.report/issues">
            github.com/sighmonk/Story.report
          </a>{' '}
          for anything about this page.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
