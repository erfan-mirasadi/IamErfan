/** Measured numbers as bars. rows: [name, value, text], the one that was chosen carries the light. */
export default function Bars({ title, rows, chosen }) {
  const most = Math.max(...rows.map(([, value]) => value));
  return (
    <div className="bars">
      {title && <h3>{title}</h3>}
      <dl>
        {rows.map(([name, value, text], i) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd data-chosen={i === chosen || undefined} style={{ "--part": value / most }}>
              {text}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
