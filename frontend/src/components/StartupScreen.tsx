export function StartupScreen() {
  return (
    <main className="startup" aria-label="Starting Tsek" role="status">
      <div className="startupInner">
        <div className="startupMark" aria-hidden="true">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path className="startupPath" d="M4.5 12.5 9.5 17.5 19.5 7" />
          </svg>
        </div>
        <p className="over">Tsek · Checking session</p>
      </div>
    </main>
  );
}
