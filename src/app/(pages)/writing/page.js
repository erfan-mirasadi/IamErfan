import ArticleList from "@/components/pages/ArticleList";
import JsonLd from "@/components/pages/JsonLd";
import { ARTICLES } from "@/content/articles";
import { breadcrumb, pageMetadata, PERSON, SITE, WEBSITE } from "../../seo";

const TITLE = "Articles on Three.js, WebGL and WebGPU";
const DESCRIPTION =
  "Long, measured articles from real projects: KTX2 against WebP, a house that takes itself apart, a wireframe transition in one shader, baked light for day and night, a heavy Three.js scene on a phone, fire in WebGPU.";

export const metadata = pageMetadata({ path: "/writing/", title: TITLE, description: DESCRIPTION, card: "writing" });

export default function Writing() {
  return (
    <>
      <JsonLd
        graph={[
          {
            "@type": "Blog",
            "@id": `${SITE}/writing/#blog`,
            url: `${SITE}/writing/`,
            name: TITLE,
            description: DESCRIPTION,
            isPartOf: { "@id": WEBSITE["@id"] },
            author: { "@id": PERSON["@id"] },
            blogPost: ARTICLES.map(({ id, title, published }) => ({
              "@type": "BlogPosting",
              "@id": `${SITE}/writing/${id}/#article`,
              headline: title,
              url: `${SITE}/writing/${id}/`,
              datePublished: published,
            })),
          },
          PERSON,
          WEBSITE,
          breadcrumb([["Writing", "/writing/"]]),
        ]}
      />
      <header className="head">
        <h1 className="big name">Writing</h1>
        <p>What I found out while building the house and the things on its screens. With numbers I measured, and the code that is really running.</p>
      </header>
      <section className="articles" aria-label="Articles">
        <ArticleList articles={ARTICLES} level="h2" />
      </section>
    </>
  );
}
