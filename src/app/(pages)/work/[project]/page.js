import Link from "next/link";
import Drawn from "@/components/pages/Drawn";
import JsonLd from "@/components/pages/JsonLd";
import { PARTS } from "@/components/pages/Text";
import { PROJECTS } from "@/content/projects";
import { readText } from "@/lib/mdx";
import { breadcrumb, pageMetadata, PERSON, SITE, WEBSITE } from "../../../seo";

export const dynamicParams = false;
export const generateStaticParams = () => PROJECTS.map(({ id }) => ({ project: id }));

const find = async (params) => {
  const { project } = await params;
  return PROJECTS.findIndex(({ id }) => id === project);
};

export async function generateMetadata({ params }) {
  const { id, title, description } = PROJECTS[await find(params)];
  return pageMetadata({ path: `/work/${id}/`, title, description, card: id });
}

export default async function Project({ params }) {
  const at = await find(params);
  const { id, name, title, description, lead, facts, picture, alt, link, code } = PROJECTS[at];
  const next = PROJECTS[(at + 1) % PROJECTS.length];
  const { Text } = await readText(`work/${id}`);
  const isHouse = link.url === "/";
  return (
    <>
      <JsonLd
        graph={[
          {
            "@type": "WebPage",
            "@id": `${SITE}/work/${id}/#page`,
            url: `${SITE}/work/${id}/`,
            name: title,
            description,
            isPartOf: { "@id": WEBSITE["@id"] },
            primaryImageOfPage: `${SITE}/images/pages/${picture}.webp`,
            mainEntity: {
              "@type": "CreativeWork",
              "@id": isHouse ? `${SITE}/#house` : `${SITE}/work/${id}/#work`,
              name,
              description: lead,
              image: `${SITE}/images/pages/${picture}.webp`,
              creator: { "@id": PERSON["@id"] },
              ...(!link.unlisted && { url: isHouse ? `${SITE}/` : link.url }),
              ...(isHouse && { award: "Web Design Awards winner 2025, Portfolio" }),
            },
          },
          PERSON,
          WEBSITE,
          breadcrumb([
            ["Work", "/work/"],
            [name, `/work/${id}/`],
          ]),
        ]}
      />
      <header className="head">
        <h1 className="big name">{name}</h1>
        <p>{lead}</p>
        <div className="actions">
          <a className="solid" href={link.url} {...(isHouse ? { "data-house": "" } : { target: "_blank", rel: "noopener noreferrer" })}>
            {link.name}
          </a>
          {code && (
            <a className="outline" href={code} target="_blank" rel="noopener noreferrer">
              Read the code
            </a>
          )}
        </div>
      </header>
      <figure className="cover">
        <Drawn name={picture} alt={alt} sizes="94vw" isFirst />
      </figure>
      <div className="reading">
        <div className="prose">
          <dl className="facts wide">
            {Object.entries(facts).map(([fact, text]) => (
              <div key={fact}>
                <dt>{fact}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <Text components={PARTS} />
        </div>
      </div>
      <nav className="next" aria-label="Next project">
        <Link href={`/work/${next.id}/`}>
          <span>Next</span>
          <strong className="big">{next.name}</strong>
        </Link>
      </nav>
    </>
  );
}
