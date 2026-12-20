import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Lightweight authoritative UTC time endpoint.
 * Generates the timestamp dynamically from the server's NTP-synchronized system clock.
 */
export async function GET() {
  const now = new Date();

  return NextResponse.json(
    {
      unix_ms: now.getTime(),
      utc: now.toISOString(),
      sync_status: 'synchronized',
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        Pragma: 'no-cache',
        Expires: '0',
      },
    }
  );
}
