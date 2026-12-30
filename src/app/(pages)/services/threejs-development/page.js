import Link from "next/link";
import JsonLd from "@/components/pages/JsonLd";
import Drawn from "@/components/pages/Drawn";
import { CONTACT } from "@/components/blueprint/things";
import { breadcrumb, pageMetadata, PERSON, SITE, WEBSITE } from "../../../seo";

const PATH = "/services/threejs-development/";
const TITLE = "Freelance Three.js Developer for Immersive 3D Websites";
const DESCRIPTION =
  "Hire a freelance Three.js, React Three Fiber and WebGL developer: 3D websites, product viewers with AR, shaders, and existing scenes made fast enough for a phone.";

export const metadata = pageMetadata({ path: PATH, title: TITLE, description: DESCRIPTION, card: "services" });

const QUESTIONS = [
  [
    "Does it run on a phone?",
    "Yes, that is where I start. A scene that is only smooth on my computer is not finished. The first picture has to be there quickly, and the resolution follows what the device can do.",
  ],
  [
    "I have no 3D models. Is that a problem?",
    "No. Things can be modelled, scanned or bought, and often a part of the picture is better made in a shader than in a model. We find out together what your idea really needs.",
  ],
  [
    "Can you work with our existing site?",
    "Yes. A 3D part can live inside a React or Next.js site, and be loaded only where it is seen, so that the rest of the site stays as quick as it is.",
  ],
  [
    "What about search engines and people who cannot see it?",
    "Text stays text. What matters is in the HTML, not only in the canvas, everything can be reached with a keyboard, and there is a calm version for people who turned animations off.",
  ],
  [
    "What do you need from me to start?",
    "What it should do, who it is for, and when you need it. A sketch, a link to something you like or two sentences are enough for a first answer.",
  ],
];

export default function ThreejsDevelopment() {
  const upwork = CONTACT.find(({ name }) => /upwork/i.test(name));
  const email = CONTACT.find(({ url }) => url.startsWith("mailto:"));
  return (
    <>
      <JsonLd
        graph={[
          {
            "@type": "Service",
            "@id": `${SITE}${PATH}#service`,
            name: "Three.js and immersive 3D web development",
            serviceType: "Three.js development",
            description: DESCRIPTION,
            url: `${SITE}${PATH}`,
            provider: PERSON,
            areaServed: "Worldwide",
          },
          { "@type": "WebPage", "@id": `${SITE}${PATH}#page`, url: `${SITE}${PATH}`, name: TITLE, isPartOf: { "@id": WEBSITE["@id"] }, about: { "@id": `${SITE}${PATH}#service` } },
          WEBSITE,
          breadcrumb([["Three.js development", PATH]]),
        ]}
      />
      <header className="head">
        <h1 className="big">3D for your website, made by one person</h1>
        <p>I’m Erfan, a freelance Three.js developer. I plan it, light it, write the shaders and the interface, and make it run on a phone.</p>
        <div className="actions">
          {email && (
            <a className="solid" href={email.url}>
              Write me what you have in mind
            </a>
          )}
          {upwork && (
            <a className="outline" href={upwork.url} target="_blank" rel="noopener noreferrer">
              Hire me on Upwork
            </a>
          )}
        </div>
      </header>
      <figure className="cover">
        <Drawn name="house-night" alt="The living room of the 3D house at night, lit by its screens" sizes="94vw" isFirst />
      </figure>
      <div className="reading">
        <div className="prose">
          <h2 id="a-website-one-remembers">A website one remembers</h2>
          <p>
            A place, a product or a story that people move through by scrolling. Camera path, light, sound and an interface that
            belongs to it. <Link href="/work/3d-house/">My own house</Link> is the long version of that,{" "}
            <Link href="/work/paper-menu/">Paper Menu</Link> the quiet one.
          </p>
          <h2 id="a-product-one-can-turn">A product one can turn</h2>
          <p>
            Viewers and configurators with models that load quickly and open in AR on iPhone and Android.{" "}
            <Link href="/work/menu-3d/">Menu 3D</Link> does that with scanned dishes, and behind it an order goes to the kitchen.
          </p>
          <h2 id="shaders-and-effects">Shaders and effects</h2>
          <p>
            Transitions, materials, post-processing, simulation. In WebGL, or in WebGPU where it needs more.{" "}
            <Link href="/writing/wireframe-transition-post-processing-shader/">The wireframe transition</Link> of the house, the way
            it <Link href="/writing/vfx-breakdown-wireframe-clay-render-threejs/">takes itself apart</Link> and the fire of{" "}
            <Link href="/work/voleryn-labs/">Voleryn Labs</Link> show the range.
          </p>
          <h2 id="a-scene-that-is-too-slow">A scene that is too slow</h2>
          <p>
            You have a Three.js project already, it looks good, and on a phone it stutters or never appears. I measure first and
            then change what really costs time: draw calls, shaders, textures, the order of the files.{" "}
            <Link href="/writing/optimize-threejs-scene-for-mobile/">This is how I do it</Link>.
          </p>
          <h2 id="how-it-goes">How it goes</h2>
          <p>
            First we talk about what it should do. Then I build the riskiest part as a small prototype that you can open on your own
            phone, because one minute with that says more than ten pages of concept. When it feels right, I build the rest around it,
            and you can always look at the current state under a link.
          </p>
          <h2 id="questions">Questions</h2>
          {QUESTIONS.map(([question, answer]) => (
            <div key={question}>
              <h3>{question}</h3>
              <p>{answer}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
