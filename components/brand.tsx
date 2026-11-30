/** Shared identity for the application header and the focused voice screen. */
export function Brand() {
  return (
    <>
      <img
        className="brand-mark"
        src="/janaganana.svg"
        width={48}
        height={48}
        alt=""
        aria-hidden="true"
      />
      <span className="brand-name">
        <strong lang="hi">जनगणना</strong>
        <small>JANAGANANA</small>
      </span>
    </>
  );
}
