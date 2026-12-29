import Link from "next/link";
import JsonLd from "@/components/pages/JsonLd";
import Drawn from "@/components/pages/Drawn";
import { breadcrumb, pageMetadata, PERSON, SITE, WEBSITE } from "../../seo";

const TITLE = "About Erfan Mirasadi, Creative Front-end Developer";
const DESCRIPTION =
  "Erfan Mirasadi builds immersive 3D for the web with Three.js, React Three Fiber and GLSL, after four years in visual effects as a compositor and project manager.";

export const metadata = pageMetadata({ path: "/about/", title: TITLE, description: DESCRIPTION, card: "about" });

export default function About() {
  return (
    <>
      <JsonLd
        graph={[
          {
            "@type": "ProfilePage",
            "@id": `${SITE}/about/#page`,
            url: `${SITE}/about/`,
            name: TITLE,
            description: DESCRIPTION,
            inLanguage: "en",
            isPartOf: { "@id": WEBSITE["@id"] },
            // the whole person right here, and nothing else: that is what Google wants to find
            mainEntity: PERSON,
          },
          WEBSITE,
          breadcrumb([["About", "/about/"]]),
        ]}
      />
      <header className="head">
        <h1 className="big name">Erfan Mirasadi</h1>
        <p>Creative front-end developer. I build 3D that runs in a browser, looks like it was filmed, and still opens on a phone.</p>
      </header>
      <figure className="cover">
        <Drawn name="house-lab" alt="The lab in the 3D house: a desk with screens for Nuke, Maya, Three.js, React and Next.js" sizes="94vw" isFirst />
      </figure>
      <div className="reading">
        <div className="prose">
          <h2 id="from-film-to-the-browser">From film to the browser</h2>
          <p>
            I worked in visual effects for four years, as a compositor and as a project manager. Nuke and Maya were my tools, and
            the job was to make people believe that something had really stood in front of a camera.
          </p>
          <p>
            Today I do the same in a browser. The light, the lens and the grain are still there, only the rules are harder: it has
            to look right from everywhere, sixty times a second, on a phone I have never seen.{" "}
            <Link href="/writing/from-vfx-compositing-to-webgl/">What came along from the old desk</Link> is an article of its own.
          </p>
          <h2 id="what-i-work-with">What I work with</h2>
          <p>
            Three.js, React Three Fiber and GLSL for everything with depth. WebGPU where WebGL ends. Next.js and React for
            everything one can press. Blender for the models and the light, and Nuke when something has to be looked at closely.
          </p>
          <p>
            I like to do a whole thing, from the idea to the last loading screen. <Link href="/work/menu-3d/">Menu 3D</Link> goes
            from the scanned dish to the screen in the kitchen. <Link href="/work/voleryn-labs/">Voleryn Labs</Link> goes from the
            fluid solver to the file that Nuke opens.
          </p>
          <h2 id="the-house">The house</h2>
          <p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the house is a document of its own */}
            My portfolio is <a href="/" data-house>a house you walk through</a>, and <Link href="/work/3d-house/">how it was made</Link>{" "}
            is written down here. There is a tar in it that you can play, and the bike on which I usually figure out what I couldn’t solve at my desk.
          </p>
          <h2 id="work-with-me">Work with me</h2>
          <p>
            I take freelance work. <Link href="/services/threejs-development/">This is what I can do for you</Link>, and below are
            four ways to say hello.
          </p>
        </div>
      </div>
    </>
  );
}
