import { OraApp } from '@/components/OraApp';

export const dynamic = 'force-dynamic';

async function getInitialUtcMs(): Promise<number> {
  return Date.now();
}

export default async function HomePage() {
  const initialUtcMs = await getInitialUtcMs();
  return <OraApp initialUtcMs={initialUtcMs} />;
}
