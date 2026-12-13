// Cloudflare Pages Function: https://nbamodel.app/share/<id>.jpg (and .json), the shared card image
// and its details, from the relay Worker (cloudflare/live-relay/src/share.js), so link previews and
// the app load them from the site's own address.
const RELAY = "https://nba-live.shyesilbas.workers.dev";

export async function onRequestGet({ params }) {
  const response = await fetch(`${RELAY}/share/${encodeURIComponent(params.file)}`);
  return new Response(response.body, response);
}
