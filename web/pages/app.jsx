import Head from 'next/head';
import Generator from '../components/Generator';

export default function GeneratorPage() {
  return (
    <>
      <Head>
        <title>Story.report — generator</title>
      </Head>
      <Generator />
    </>
  );
}
