import Link from "next/link";
import { readText } from "@/lib/mdx";

/** Titles of articles, each with a ruler as long as it takes to read. */
export default async function ArticleList({ articles, level: Title = "h3" }) {
  const lengths = await Promise.all(articles.map(({ id }) => readText(`writing/${id}`)));
  return (
    <ol>
      {articles.map(({ id, name, short }, i) => (
        <li key={id} className="article" style={{ "--minutes": lengths[i].minutes }}>
          <Title className="big">
            <Link href={`/writing/${id}/`}>{name}</Link>
          </Title>
          <p>
            {short}
            <small>{lengths[i].minutes} minutes</small>
          </p>
        </li>
      ))}
    </ol>
  );
}
