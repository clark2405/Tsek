import { TsekMark, TsekWordmark } from './Brand';

export function StartupScreen() {
  return (
    <main className="startup" aria-label="Starting Tsek" role="status">
      <div className="startupInner">
        <div className="startupMark" aria-hidden="true">
          <TsekMark size={76} animated />
        </div>
        <TsekWordmark height={24} />
        <p className="over">Checking session</p>
      </div>
    </main>
  );
}
