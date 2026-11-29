import { Scene } from "./game/Scene";
import { HUD } from "./game/HUD";

export default function App() {
  return (
    <div className="fixed inset-0 overflow-hidden bg-black select-none" style={{ touchAction: "none" }}>
      <Scene />
      <HUD />
    </div>
  );
}
