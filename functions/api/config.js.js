export async function onRequest(context) {
  const { env } = context;
  return new Response(
    JSON.stringify({
      url: env.SUPABASE_URL || 'https://ubleraaeflzlfgyubtpe.supabase.co',
      key: env.SUPABASE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVibGVyYWFlZmx6bGZneXVidHBlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjUzODYsImV4cCI6MjExMTQ0MTM4Nn0.8qSEKQt-Z5yA05CxItiOoYUtW0enBJhQNkbmxmSvLWA'
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      }
    }
  );
}