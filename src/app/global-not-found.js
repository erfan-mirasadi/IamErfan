/* eslint-disable @next/next/no-html-link-for-pages -- the house and the pages around it are a document of their own each */
import PagesLayout from "./(pages)/layout";

export const metadata = { title: "There is no such room | Erfan Mirasadi", robots: { index: false } };
export { viewport } from "./(pages)/layout";

export default function NotFound() {
  return (
    <PagesLayout>
      <main id="content" className="arrive">
        <section className="stage">
          <div className="stage-house" data-house-stage />
          <h1 className="big">
            No such
            <br />
            room
          </h1>
          <p>The house has a yard, a lab, a gym and a workshop. This address is none of them.</p>
          <div className="actions">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the house is a document of its own */}
            <a className="solid" href="/" data-house>
              Walk into the 3D house
            </a>
            <a className="outline" href="/work/">
              Go to the work
            </a>
          </div>
        </section>
      </main>
    </PagesLayout>
  );
}
