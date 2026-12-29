import { readFile } from "node:fs/promises";
import path from "node:path";
import { evaluate } from "@mdx-js/mdx";
import rehypeShiki from "@shikijs/rehype";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import ink from "./codeTheme";

const textOf = (node) => (node.type === "text" ? node.value : (node.children ?? []).map(textOf).join(""));
const idOf = (text) =>
  text
    .toLowerCase()
    .replace(/[’'.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Gives every heading an address, collects the large ones for the ruler, and counts the words. */
function readHeadings({ chapters, count }) {
  return (tree) => {
    count.words = textOf(tree).split(/\s+/).length;
    const walk = (node) => {
      if (node.tagName === "h2" || node.tagName === "h3") {
        const name = textOf(node);
        node.properties.id = idOf(name);
        if (node.tagName === "h2") chapters.push({ id: node.properties.id, name });
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

const known = new Map();
/**
 * A text from src/content as a component. It is turned into plain HTML while the site is built, so
 * neither the text nor the code colours cost a visitor any JavaScript.
 */
export function readText(file) {
  if (!known.has(file)) known.set(file, compile(file));
  return known.get(file);
}

async function compile(file) {
  const source = await readFile(path.join(process.cwd(), "src/content", `${file}.mdx`), "utf8");
  const chapters = [];
  const count = { words: 0 };
  const { default: Text } = await evaluate(source, {
    ...runtime,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [[readHeadings, { chapters, count }], [rehypeShiki, { theme: ink }]],
  });
  return { Text, chapters, words: count.words, minutes: Math.max(1, Math.round(count.words / 220)) };
}
