// Cloudflare Pages Function: https://nbamodel.app/s/<id>, the share link. The relay Worker
// (cloudflare/live-relay/src/share.js) answers with a small page whose Open Graph tags give link
// previews the shared card and which sends people on to the app; a missing link redirects to the app.
const RELAY = "https://nba-live.shyesilbas.workers.dev";

export async function onRequestGet({ params }) {
  const response = await fetch(`${RELAY}/s/${encodeURIComponent(params.id)}`, { redirect: "manual" });
  return new Response(response.body, response);
}
