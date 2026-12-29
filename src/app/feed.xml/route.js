import { ARTICLES } from "@/content/articles";
import { SITE } from "../seo";

export const dynamic = "force-static";

const clean = (text) => text.replace(/[<>&]/g, (sign) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[sign]);

/** The articles for feed readers. */
export function GET() {
  const items = ARTICLES.map(
    ({ id, title, description, published }) => `
    <item>
      <title>${clean(title)}</title>
      <link>${SITE}/writing/${id}/</link>
      <guid>${SITE}/writing/${id}/</guid>
      <pubDate>${new Date(published).toUTCString()}</pubDate>
      <description>${clean(description)}</description>
    </item>`,
  ).join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Erfan Mirasadi: Three.js, WebGL and WebGPU</title>
    <link>${SITE}/writing/</link>
    <description>Articles by Erfan Mirasadi, creative front-end developer</description>
    <language>en</language>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>${items}
  </channel>
</rss>
`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } },
  );
}
