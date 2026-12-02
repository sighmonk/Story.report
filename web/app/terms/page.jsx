import Link from 'next/link';

import SiteFooter from '../../components/SiteFooter';
import styles from '../legal.module.css';

export const metadata = {
  title: 'Story.report — terms of use',
  description:
    'Terms for using the public Story.report instance: fair use of a small server, no warranty, and the data sources it relies on.',
};

export default function TermsPage() {
  return (
    <>
      <main className={styles.shell}>
        <Link href="/" className={styles.back}>
          ← Back to Story.report
        </Link>
        <h1 className={styles.title}>Terms of use</h1>
        <p className={styles.updated}>
          These terms cover the public instance hosted by the project maintainers. Self-hosted
          copies are your own responsibility.
        </p>

        <h2 className={styles.heading}>What this service is</h2>
        <p className={styles.paragraph}>
          Story.report turns a period of listening history into a 1080×1920 image. It is free,
          open source software provided as-is, without any warranty of availability, correctness or
          fitness for a particular purpose.
        </p>

        <h2 className={styles.heading}>Fair use</h2>
        <ul className={styles.list}>
          <li className={styles.item}>
            The instance runs on a single small server. Requests are rate limited; do not try to
            bypass those limits or automate bulk rendering.
          </li>
          <li className={styles.item}>
            Do not submit credentials you do not own, and do not use the service to read another
            person&apos;s listening history.
          </li>
          <li className={styles.item}>
            Do not use the service to break the terms of ListenBrainz or Last.fm. You are
            responsible for the API keys you submit and for the usage they incur.
          </li>
        </ul>

        <h2 className={styles.heading}>Your content</h2>
        <p className={styles.paragraph}>
          You keep ownership of the report you generate. By using the public instance you allow it
          to process your listening data for the duration of the render and to store the result for
          the retention window described in the{' '}
          <Link className={styles.link} href="/privacy">
            privacy note
          </Link>
          . Artist artwork shown in a report belongs to its respective owners.
        </p>

        <h2 className={styles.heading}>Disclaimer</h2>
        <p className={styles.paragraph}>
          Story.report is not affiliated with, endorsed by or sponsored by MetaBrainz,
          ListenBrainz, MusicBrainz, Last.fm, Instagram, Meta or any record label. Product names
          and logos are the property of their owners.
        </p>

        <h2 className={styles.heading}>Changes</h2>
        <p className={styles.paragraph}>
          These terms may change as the project evolves; the current version is always on this
          page. Continued use of the public instance means you accept the version published here.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
