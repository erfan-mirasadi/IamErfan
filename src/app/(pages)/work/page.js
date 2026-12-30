import Link from "next/link";
import ArticleList from "@/components/pages/ArticleList";
import Drawn from "@/components/pages/Drawn";
import JsonLd from "@/components/pages/JsonLd";
import { ARTICLES } from "@/content/articles";
import { PROJECTS } from "@/content/projects";
import { breadcrumb, pageMetadata, PERSON, SITE, WEBSITE } from "../../seo";

const TITLE = "Three.js and WebGL Work & Writing";
const DESCRIPTION =
  "Projects and articles by Erfan Mirasadi, creative front-end developer: a 3D house in Three.js, a restaurant menu with real 3D dishes, fire simulated in WebGPU, and how all of it was made.";

export const metadata = pageMetadata({ path: "/work/", title: TITLE, description: DESCRIPTION, card: "work" });

const WIDTHS = ["(max-width: 800px) 100vw, 94vw", "(max-width: 800px) 100vw, 62vw", "(max-width: 800px) 100vw, 62vw", "(max-width: 800px) 100vw, 46vw", "(max-width: 800px) 100vw, 38vw"];

export default function Work() {
  return (
    <>
      <JsonLd
        graph={[
          {
            "@type": "CollectionPage",
            "@id": `${SITE}/work/#page`,
            url: `${SITE}/work/`,
            name: TITLE,
            description: DESCRIPTION,
            isPartOf: { "@id": WEBSITE["@id"] },
            about: { "@id": PERSON["@id"] },
            mainEntity: {
              "@type": "ItemList",
              itemListElement: PROJECTS.map(({ id, name }, i) => ({ "@type": "ListItem", position: i + 1, name, url: `${SITE}/work/${id}/` })),
            },
          },
          PERSON,
          WEBSITE,
          breadcrumb([["Work", "/work/"]]),
        ]}
      />
      <section className="stage">
        <div className="stage-house" data-house-stage />
        <h1 className="big">
          Work &amp;
          <br />
          writing
        </h1>
        <p>
          I’m Erfan, a creative front-end developer. My portfolio is a house you walk through. These are the things on its
          screens, and how all of it was made.
        </p>
        <div className="actions">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the house is a document of its own */}
          <a className="solid" href="/" data-house>
            Walk into the 3D house
          </a>
          <a className="outline" href="#writing">
            Go to the articles
          </a>
        </div>
      </section>

      <section className="projects" aria-label="Projects">
        {PROJECTS.map(({ id, name, rows = [name], short, picture, alt }, i) => (
          <article key={id} className="project">
            <Link href={`/work/${id}/`}>
              <Drawn name={picture} alt={alt} sizes={WIDTHS[i]} />
              <h2 className="big">
                {rows.map((row) => (
                  <span key={row}>{row} </span>
                ))}
              </h2>
              <p>{short}</p>
            </Link>
          </article>
        ))}
      </section>

      <section className="articles" id="writing">
        <h2 className="big">Writing</h2>
        <ArticleList articles={ARTICLES} />
      </section>
    </>
  );
}
