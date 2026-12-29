import { ARTICLES } from "@/content/articles";
import { PROJECTS } from "@/content/projects";
import { PREVIEW, SITE } from "./seo";

export const dynamic = "force-static";

const CHANGED = "2026-12-30"; // the day the pages last changed, articles know their own
const picture = (name) => `${SITE}/images/pages/${name}.webp`;

export default function sitemap() {
  const page = (path, images, lastModified = CHANGED) => ({ url: `${SITE}${path}`, lastModified, images });
  return [
    { url: SITE, lastModified: CHANGED, images: [`${SITE}${PREVIEW.url}`] },
    page("/work/", PROJECTS.map((project) => picture(project.picture))),
    ...PROJECTS.map((project) => page(`/work/${project.id}/`, [picture(project.picture)])),
    page("/writing/", []),
    ...ARTICLES.map((article) => page(`/writing/${article.id}/`, [picture(article.picture)], article.updated ?? article.published)),
    page("/services/threejs-development/", [picture("house-night")]),
    page("/about/", [picture("house-lab")]),
  ];
}
