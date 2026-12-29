import Link from "next/link";
import Drawn from "@/components/pages/Drawn";
import JsonLd from "@/components/pages/JsonLd";
import Ruler from "@/components/pages/Ruler";
import { PARTS } from "@/components/pages/Text";
import { ARTICLES } from "@/content/articles";
import { readText } from "@/lib/mdx";
import { breadcrumb, pageMetadata, PERSON, SITE, WEBSITE } from "../../../seo";

export const dynamicParams = false;
export const generateStaticParams = () => ARTICLES.map(({ id }) => ({ article: id }));

const find = async (params) => {
  const { article } = await params;
  return ARTICLES.findIndex(({ id }) => id === article);
};
const day = (date) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function generateMetadata({ params }) {
  const { id, title, description, published, topics } = ARTICLES[await find(params)];
  return pageMetadata({ path: `/writing/${id}/`, title, description, card: id, article: { published, topics } });
}

export default async function Article({ params }) {
  const at = await find(params);
  const { id, name, title, description, short, published, updated = published, picture, alt, topics } = ARTICLES[at];
  const next = ARTICLES[(at + 1) % ARTICLES.length];
  const { Text, chapters, minutes, words } = await readText(`writing/${id}`);
  return (
    <>
      <JsonLd
        graph={[
          {
            "@type": "TechArticle",
            "@id": `${SITE}/writing/${id}/#article`,
            headline: title,
            alternativeHeadline: name,
            description,
            url: `${SITE}/writing/${id}/`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE}/writing/${id}/` },
            image: [`${SITE}/images/pages/${picture}.webp`, `${SITE}/images/cards/${id}.jpg`],
            datePublished: published,
            dateModified: updated,
            author: PERSON,
            publisher: { "@id": PERSON["@id"] },
            isPartOf: { "@type": "Blog", "@id": `${SITE}/writing/#blog`, name: "Writing by Erfan Mirasadi", url: `${SITE}/writing/` },
            keywords: topics.join(", "),
            wordCount: words,
            inLanguage: "en",
          },
          WEBSITE,
          breadcrumb([
            ["Writing", "/writing/"],
            [name, `/writing/${id}/`],
          ]),
        ]}
      />
      <article>
        <header className="head">
          <h1 className="big">{name}</h1>
          <p>{short}</p>
          <small>
            <time dateTime={published}>{day(published)}</time>, {minutes} minutes
          </small>
        </header>
        <figure className="cover">
          <Drawn name={picture} alt={alt} sizes="94vw" isFirst ratio="1800 / 900" />
        </figure>
        <div className="reading">
          <Ruler chapters={chapters} />
          <div className="prose">
            <Text components={PARTS} />
            <hr />
            <p>
              I’m Erfan, a creative front-end developer, and I do this for other people too.{" "}
              <Link href="/services/threejs-development/">Tell me what you want to build</Link>, or look at{" "}
              <Link href="/work/">what I made so far</Link>.
            </p>
          </div>
        </div>
      </article>
      <nav className="next is-article" aria-label="Next article">
        <Link href={`/writing/${next.id}/`}>
          <span>Next</span>
          <strong className="big">{next.name}</strong>
        </Link>
      </nav>
    </>
  );
}
