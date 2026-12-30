import Link from "next/link";
import Bars from "./Bars";
import Clip from "./Clip";
import Compare from "./Compare";
import Drawn from "./Drawn";
import Memory from "./Memory";
import Steps from "./Steps";
import { MAKING } from "@/components/blueprint/things";
import pictures from "@/content/pictures.json";

const WIDE = "(max-width: 1240px) 100vw, 1100px";
const isHouse = (href) => href === "/" || href.startsWith("/#"); // or a certain way into it
const TRIANGLES = "413,703"; // of the whole house, the live one counts its own
const STEPS = MAKING.map(({ name, text }) => ({ name, text: text.replace("#", TRIANGLES) }));

/** A figure in a text. size: "wide" goes over the edge of the column, "full" over the whole page. */
function Figure({ size, caption, children }) {
  return (
    <figure className={size}>
      {children}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

function Picture({ name, alt, sizes = WIDE }) {
  const [width, height] = pictures[name];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/images/pages/${name}.webp`}
      srcSet={`/images/pages/${name}-s.webp ${Math.round(width / 2)}w, /images/pages/${name}.webp ${width}w`}
      sizes={sizes}
      width={width}
      height={height}
      alt={alt}
      loading="lazy"
      decoding="async"
      style={{ width: "100%", height: "auto", borderRadius: 4 }}
    />
  );
}

/** What the texts in src/content are made of. */
export const PARTS = {
  a: ({ href, children }) =>
    href.startsWith("http") ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : href.startsWith("/") && !isHouse(href) ? (
      <Link href={href}>{children}</Link>
    ) : (
      <a href={href} data-house={isHouse(href) ? "" : undefined}>
        {children}
      </a>
    ),
  h2: ({ id, children }) => (
    <h2 id={id}>
      <a href={`#${id}`}>{children}</a>
    </h2>
  ),
  table: ({ children }) => (
    <div className="table" tabIndex={0} role="region" aria-label="Table">
      <table>{children}</table>
    </div>
  ),
  pre: ({ children, style, className }) => (
    <pre className={className} style={style} tabIndex={0}>
      {children}
    </pre>
  ),
  Figure,
  Picture,
  Drawn: (options) => <Drawn sizes={WIDE} {...options} />,
  Compare,
  Steps: ({ name, alt, sizes = WIDE }) => <Steps name={name} alt={alt} steps={STEPS} size={pictures[`${name}-5`]} sizes={sizes} />,
  Clip,
  Bars,
  Memory,
};
