/** Comes anew with every page, so each one arrives with the same small movement. */
export default function Arrive({ children }) {
  return (
    <main id="content" className="arrive">
      {children}
    </main>
  );
}
