import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createHeroRig } from "./game/player/heroRig.ts";
import { createHeroTextures } from "./game/player/heroTextures.ts";
import { computeHeroPose } from "./game/player/heroPose.ts";

type ViewName = "full" | "portrait" | "side" | "back" | "hands" | "feet";
type Mode = "idle" | "walk" | "run";

const VIEWS: Record<ViewName, [number, number, number, number, number, number]> = {
  full: [0.62, 1.10, 2.45, 0, 0.90, 0],
  portrait: [0.0, 1.56, 0.62, 0, 1.52, 0],
  side: [1.25, 1.05, 0.45, 0, 0.90, 0],
  back: [-0.45, 1.20, -1.65, 0, 0.95, 0],
  hands: [0.38, 0.95, 0.55, 0.19, 0.83, 0.02],
  feet: [0.35, 0.28, 0.72, 0, 0.10, 0],
};

function HeroShowcase() {
  const mountRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{
    setView: (v: ViewName) => void;
    setMode: (m: Mode) => void;
    setRotate: (on: boolean) => void;
    setWireframe: (on: boolean) => void;
  } | null>(null);
  const [view, setView] = useState<ViewName>("full");
  const [mode, setMode] = useState<Mode>("idle");
  const [rotate, setRotate] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [stats, setStats] = useState({ meshes: 0, triangles: 0, bones: 19 });

  useEffect(() => {
    const mount = mountRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#171a21");
    scene.fog = new THREE.Fog("#171a21", 5, 11);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(32, mount.clientWidth / mount.clientHeight, 0.02, 50);
    camera.position.set(...VIEWS.full.slice(0, 3) as [number, number, number]);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.90, 0);
    controls.enableDamping = true;
    controls.autoRotateSpeed = 1.6;
    controls.minDistance = 0.25;
    controls.maxDistance = 6;
    controls.update();

    scene.add(new THREE.HemisphereLight(0xbfd6ff, 0x5c4a38, 1.05));
    const key = new THREE.DirectionalLight(0xfff1dd, 3.0);
    key.position.set(-2.5, 4.5, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -2; key.shadow.camera.right = 2;
    key.shadow.camera.top = 3; key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0004;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.5);
    rim.position.set(2.5, 2.5, -2.5);
    scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(4, 64),
      new THREE.MeshStandardMaterial({ color: 0x242a35, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const grid = new THREE.GridHelper(8, 32, 0x394152, 0x2b3242);
    (grid.material as THREE.Material).opacity = 0.35;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const textures = createHeroTextures();
    const rig = createHeroRig(textures, { lightweight: false });
    rig.root.rotation.y = 0.18;
    scene.add(rig.root);

    let meshes = 0;
    let triangles = 0;
    rig.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes += 1;
      const idx = mesh.geometry.index;
      const pos = mesh.geometry.getAttribute("position");
      triangles += idx ? idx.count / 3 : pos.count / 3;
    });
    setStats({ meshes, triangles: Math.round(triangles), bones: 19 });

    let mode: Mode = "idle";
    const clock = new THREE.Clock();
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = clock.getElapsedTime();
      if (mode === "idle") rig.applyPose(computeHeroPose(0, t, 0, 0));
      else if (mode === "walk") rig.applyPose(computeHeroPose(t * 3.2, t, 1, 0.55));
      else rig.applyPose(computeHeroPose(t * 4.5, t, 1, 1.6));
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    apiRef.current = {
      setView: (name) => {
        const v = VIEWS[name];
        camera.position.set(v[0], v[1], v[2]);
        controls.target.set(v[3], v[4], v[5]);
        controls.update();
      },
      setMode: (m) => { mode = m; },
      setRotate: (on) => { controls.autoRotate = on; },
      setWireframe: (on) => {
        rig.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || mesh.name === "ContactShadow") return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) (mat as THREE.MeshStandardMaterial).wireframe = on;
        });
      },
    };

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      apiRef.current = null;
      rig.dispose();
      textures?.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => apiRef.current?.setView(view), [view]);
  useEffect(() => apiRef.current?.setMode(mode), [mode]);
  useEffect(() => apiRef.current?.setRotate(rotate), [rotate]);
  useEffect(() => apiRef.current?.setWireframe(wireframe), [wireframe]);

  const viewBtn = (v: ViewName, label: string) => (
    <button key={v} className={view === v ? "active" : ""} onClick={() => setView(v)}>{label}</button>
  );
  const modeBtn = (m: Mode, label: string) => (
    <button key={m} className={mode === m ? "active" : ""} onClick={() => setMode(m)}>{label}</button>
  );

  return (
    <div ref={mountRef} style={{ width: "100vw", height: "100vh" }}>
      <div className="ui">
        <div className="top">
          <div>
            <div className="title">HERO <span>//</span> PROTAGONIST</div>
            <div className="sub">Sunset Boulevard · procedural 19-bone humanoid</div>
          </div>
          <div className="stats">
            <div>meshes: {stats.meshes} · bones: {stats.bones}</div>
            <div>triangles: {stats.triangles.toLocaleString("en-US")}</div>
            <div>sculpted SDF head · 1024px skin</div>
          </div>
        </div>
        <div className="bottom">
          <div className="row">
            {viewBtn("full", "В полный рост")}
            {viewBtn("portrait", "Портрет")}
            {viewBtn("side", "Профиль")}
            {viewBtn("back", "Со спины")}
            {viewBtn("hands", "Кисти")}
            {viewBtn("feet", "Обувь")}
          </div>
          <div className="row">
            {modeBtn("idle", "Покой")}
            {modeBtn("walk", "Шаг")}
            {modeBtn("run", "Бег")}
            <button className={rotate ? "active" : ""} onClick={() => setRotate(!rotate)}>Автовращение</button>
            <button className={wireframe ? "active" : ""} onClick={() => setWireframe(!wireframe)}>Сетка</button>
          </div>
          <div className="hint">Тяните мышью — орбита · колесо — масштаб · WASD в игре — движение</div>
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<HeroShowcase />);
