import { CONTACT, THINGS } from "@/components/blueprint/things";

// What search engines and link previews get to know about the site. Nothing here is drawn.
export const SITE = "https://iamerfan.me";
// The two codes Google gives to the owner of the site. Empty: nothing of Google is loaded.
export const GOOGLE = {
  verification: "", // Search Console > HTML tag, only the text in content="..."
  analytics: "", // Analytics > Data stream > Measurement ID, "G-..."
};
export const HOUSE = "The House I Built.";
export const SUBTITLE = "An interactive autobiography by Erfan Mirasadi.";
// what it is comes before whose it is: people ask for "a 3D portfolio in Three.js", not for a name
export const TITLE = `${HOUSE} Immersive 3D Portfolio in Three.js & WebGL | Erfan Mirasadi`;
export const ABOUT =
  "An immersive 3D portfolio website you walk through: one house, one scroll, day and night. Built in Three.js, React Three Fiber and WebGL. Web Design Awards winner 2025.";
export const DESCRIPTION = `${SUBTITLE} ${ABOUT}`;
export const PREVIEW = {
  // chats and search engines keep a picture by its address: count v up whenever the file changes
  url: "/images/preview.jpg?v=2",
  width: 1200,
  height: 630,
  alt: "The yard of the house at night, an immersive 3D portfolio in Three.js: a black Trans Am with its headlights on, in front of a glowing round window.",
};

export const KEYWORDS = [
  "3D portfolio",
  "3D portfolio website",
  "immersive 3D portfolio",
  "interactive 3D portfolio",
  "Three.js portfolio",
  "WebGL portfolio",
  "React Three Fiber portfolio",
  "Three.js website example",
  "WebGL website example",
  "immersive 3D website",
  "award-winning 3D portfolio",
  "immersive web experience",
  "Erfan Mirasadi",
  "iamerfan",
  "creative developer",
  "creative front-end developer",
  "Three.js developer",
  "React Three Fiber developer",
  "WebGL developer",
  "Next.js developer",
  "React developer",
  "GLSL shaders",
  "Theatre.js scroll animation",
  "scroll-driven 3D storytelling",
  "playable Persian tar and setar",
  "play the tar online",
  "play the setar online",
  "interactive Persian instruments",
  "Blender for the web",
  "freelance Three.js developer",
  "VFX compositor",
  "Nuke compositor",
];

const TECHNIQUES = [
  "Three.js",
  "React Three Fiber",
  "WebGL",
  "GLSL shaders",
  "Theatre.js camera path driven by scroll",
  "Baked global illumination",
  "Real-time line drawing (edge detection) shader",
  "Post-processing with bloom and ACES tone mapping",
  "Day and night lighting from the visitor's local time",
  "Draco compressed glTF",
  "Video textures",
  "Web Audio instruments: a playable Persian tar and setar",
  "Next.js",
  "React",
  "Blender",
];

// Google wants a ProfilePage to hold one whole Person, and nothing else may call it its page
// (Search Console: invalid object type for "<parent_node>"). So the profile is /about/, and the
// house is an ordinary page about one work.
export const PERSON = {
  "@type": "Person",
  "@id": `${SITE}/#erfan`,
  name: "Erfan Mirasadi",
  url: `${SITE}/about/`,
  image: `${SITE}${PREVIEW.url}`,
  jobTitle: "Creative Front-end Developer",
  description:
    "Creative front-end developer for immersive 3D web experiences, with four years in visual effects as a compositor and project manager.",
  knowsAbout: [
    "Three.js",
    "React Three Fiber",
    "WebGL",
    "GLSL",
    "WebGPU",
    "Next.js",
    "React",
    "JavaScript",
    "Blender",
    "Visual effects",
    "Compositing",
    "Nuke",
    "Autodesk Maya",
  ],
  sameAs: CONTACT.filter(({ url }) => url.startsWith("https")).map(({ url }) => url),
};

export const WEBSITE = {
  "@type": "WebSite",
  "@id": `${SITE}/#site`,
  name: "Erfan Mirasadi",
  alternateName: "iamerfan.me",
  url: `${SITE}/`,
  inLanguage: "en",
  publisher: { "@id": PERSON["@id"] },
};

const projects = THINGS.Workshop.filter(({ link }) => link && !link.unlisted).map(({ title, text, link }) => ({
  "@type": "WebSite",
  name: title,
  url: link.url,
  description: text.join(" ").replaceAll("\n", " "),
  creator: { "@id": PERSON["@id"] },
}));

export const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      ...PERSON,
      // open for freelance work
      makesOffer: {
        "@type": "Offer",
        url: CONTACT.find(({ name }) => name === "Upwork").url,
        itemOffered: { "@type": "Service", name: "Immersive 3D websites and front-end development" },
      },
    },
    WEBSITE,
    {
      "@type": "WebPage",
      "@id": `${SITE}/#page`,
      url: `${SITE}/`,
      name: TITLE,
      description: DESCRIPTION,
      inLanguage: "en",
      isPartOf: { "@id": WEBSITE["@id"] },
      primaryImageOfPage: { "@type": "ImageObject", url: `${SITE}${PREVIEW.url}`, width: 1200, height: 630 },
      about: { "@id": `${SITE}/#house` },
    },
    {
      "@type": "CreativeWork",
      "@id": `${SITE}/#house`,
      name: HOUSE,
      alternateName: ["The house: an immersive 3D portfolio in Three.js and WebGL", "Erfan Mirasadi's 3D portfolio"],
      url: SITE,
      image: `${SITE}${PREVIEW.url}`,
      description:
        `${SUBTITLE} An interactive 3D house on the web. The camera passes a black 1977 Trans Am and goes into the house. The visitor scrolls through the rooms, opens the things in them, watches projects play on the screens, plays a Persian tar and setar with the mouse or a finger and switches between day and night.`,
      genre: ["Immersive 3D website", "Interactive 3D experience", "Portfolio"],
      about: [
        ...["3D portfolio", "Three.js", "React Three Fiber", "WebGL", "Scroll-driven storytelling"].map((name) => ({ "@type": "Thing", name })),
        { "@type": "Thing", name: "Tar, a Persian string instrument", sameAs: "https://en.wikipedia.org/wiki/Tar_(string_instrument)" },
        { "@type": "Thing", name: "Setar, a Persian string instrument", sameAs: "https://en.wikipedia.org/wiki/Setar" },
      ],
      keywords: TECHNIQUES.join(", "),
      creator: { "@id": PERSON["@id"] },
      mentions: projects,
      discussionUrl: "https://discourse.threejs.org/t/cinematic-3d-house-three-js/89836",
      hasPart: [
        // the code is open, so it can be recommended as something to learn from
        {
          "@type": "SoftwareSourceCode",
          name: "Source code of the 3D house",
          codeRepository: "https://github.com/erfan-mirasadi/IamErfan",
          programmingLanguage: ["JavaScript", "GLSL"],
          runtimePlatform: "WebGL",
          author: { "@id": PERSON["@id"] },
        },
        {
          "@type": "CreativeWork",
          name: "Playable Persian tar and setar",
          description:
            "Two Persian string instruments in 3D that anybody can play in the browser: move the mouse or a finger over the strings and they play a chahar mezrab in time. The notes are recordings of a real tar and a real setar.",
          url: `${SITE}/work/3d-house/#a-persian-tar-and-setar-you-can-play`,
          image: `${SITE}/images/pages/playable-persian-tar-and-setar.webp`,
          genre: ["Interactive musical instrument", "Persian music"],
          creator: { "@id": PERSON["@id"] },
        },
      ],
      award: "Web Design Awards winner 2025, Portfolio",
      // what others wrote about it
      subjectOf: [
        {
          "@type": "WebPage",
          name: "The House I Built: how it was made",
          url: `${SITE}/work/3d-house/`,
        },
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi's Three.js and Theatre.js portfolio in the WebGPU.com showcase",
          url: "https://webgpu.com/showcase/erfan-mirasadis-three-js-theatre-js-portfolio/",
        },
        {
          "@type": "WebPage",
          name: "Portfolio winners 2025 of the Web Design Awards",
          url: "https://www.webdesignawards.io/winners/2025/portfolio",
        },
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi at the Web Design Awards",
          url: "https://www.webdesignawards.io/nominees/erfan-mirasadi",
        },
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi's post on LinkedIn",
          url: "https://www.linkedin.com/feed/update/urn:li:ugcPost:7426551377704841216/",
        },
      ],
    },
  ],
};

// what the house and the pages around it have in common
export const BASICS = {
  metadataBase: new URL(SITE),
  applicationName: "Erfan Mirasadi",
  authors: [{ name: "Erfan Mirasadi", url: `${SITE}/about/` }],
  creator: "Erfan Mirasadi",
  publisher: "Erfan Mirasadi",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/site.webmanifest",
  ...(GOOGLE.verification && { verification: { google: GOOGLE.verification } }),
  category: "technology",
};

/**
 * Title, description, link and preview picture of one page.
 * card: its picture in public/images/cards, made by scripts/pictures/cards.mjs
 */
export function pageMetadata({ path, title, description, card, keywords, article }) {
  const url = `${SITE}${path}`;
  const image = { url: `/images/cards/${card}.jpg`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    ...(keywords && { keywords }),
    alternates: { canonical: url, types: { "application/rss+xml": `${SITE}/feed.xml` } },
    openGraph: {
      title,
      description,
      url,
      siteName: "Erfan Mirasadi",
      locale: "en_US",
      images: [image],
      ...(article ? { type: "article", publishedTime: article.published, authors: [`${SITE}/about/`], tags: article.topics } : { type: "website" }),
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** Where a page is on the site: crumbs = [[name, path], ...] */
export const breadcrumb = (crumbs) => ({
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })),
});
