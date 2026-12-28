/** The plate and the print on it, drawn as the lines the nozzle lays down, up to a chosen layer. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface Preview {
  readonly job: string;
  readonly simplified: boolean;
  readonly lines: string;
  readonly kinds: string;
  readonly layers: ReadonlyArray<readonly [number, number]>;
}

/** By line kind: wall, outer wall, infill, solid, support, skirt and purge. */
export const COLORS = ["#d98a4b", "#e8a263", "#7f6bb3", "#c9774a", "#5f9ea8", "#8a8d96"] as const;

const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export class PrintView {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  private readonly controls: OrbitControls;
  private readonly plate = new THREE.Group();
  private readonly observer: ResizeObserver;
  private print: THREE.InstancedMesh | null = null;
  private layers: Preview["layers"] = [];
  private box = new THREE.Box3();
  private moved = false;
  private queued = false;

  constructor(private readonly host: HTMLElement) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(this.renderer.domElement);
    this.camera.up.set(0, 0, 1);
    const lamp = new THREE.DirectionalLight(0xffffff, 1.4);
    lamp.position.set(0.5, 0.9, 1);
    this.camera.add(lamp);
    this.scene.add(this.camera, this.plate, new THREE.HemisphereLight(0xffffff, 0xa0a3aa, 2));
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxPolarAngle = Math.PI * 0.55;
    this.controls.addEventListener("change", () => this.draw());
    this.controls.addEventListener("start", () => (this.moved = true));
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.setPlate(250, 210);
  }

  setPlate(width: number, depth: number) {
    clear(this.plate);
    const points: number[] = [];
    for (let x = 0; x <= width; x += 10) points.push(x, 0, 0, x, depth, 0);
    for (let y = 0; y <= depth; y += 10) points.push(0, y, 0, width, y, 0);
    const grid = new THREE.BufferGeometry();
    grid.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({
        color: 0x808590,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
      }),
    );
    sheet.position.set(width / 2, depth / 2, -0.1);
    this.plate.add(
      sheet,
      new THREE.LineSegments(
        grid,
        new THREE.LineBasicMaterial({ color: 0x808590, transparent: true, opacity: 0.28 }),
      ),
    );
    this.draw();
  }

  setPrint(preview: Preview | null) {
    if (this.print) {
      this.scene.remove(this.print);
      this.print.geometry.dispose();
      (this.print.material as THREE.Material).dispose();
      this.print.dispose();
      this.print = null;
    }
    this.layers = preview?.layers ?? [];
    this.box.makeEmpty();
    if (preview) {
      const lines = new Int16Array(bytes(preview.lines).buffer);
      const kinds = bytes(preview.kinds);
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ roughness: 0.7 }),
        kinds.length,
      );
      const colors = COLORS.map((color) => new THREE.Color(color));
      const matrix = new THREE.Matrix4();
      let at = 0;
      this.layers.forEach(([z, end], index) => {
        const below = index > 0 ? this.layers[index - 1]![0] : 0;
        const height = z > below ? Math.min(z - below, 0.6) : 0.2;
        for (; at < end; at += 1) {
          const x1 = lines[at * 4]! / 50,
            y1 = lines[at * 4 + 1]! / 50;
          const x2 = lines[at * 4 + 2]! / 50,
            y2 = lines[at * 4 + 3]! / 50;
          const length = Math.hypot(x2 - x1, y2 - y1) || 0.01;
          const c = (x2 - x1) / length,
            s = (y2 - y1) / length,
            width = 0.42;
          // prettier-ignore
          matrix.set(
            c * (length + width * 0.5), -s * width, 0, (x1 + x2) / 2,
            s * (length + width * 0.5), c * width, 0, (y1 + y2) / 2,
            0, 0, height, z - height / 2,
            0, 0, 0, 1,
          );
          mesh.setMatrixAt(at, matrix);
          mesh.setColorAt(at, colors[kinds[at]!]!);
          if (kinds[at] !== 5) {
            this.box.expandByPoint(new THREE.Vector3(x1, y1, z));
            this.box.expandByPoint(new THREE.Vector3(x2, y2, 0));
          }
        }
      });
      mesh.frustumCulled = false;
      this.print = mesh;
      this.scene.add(mesh);
    }
    this.moved = false;
    this.frame();
  }

  showLayer(layer: number) {
    if (this.print) this.print.count = this.layers[layer]?.[1] ?? this.print.instanceMatrix.count;
    this.draw();
  }

  frame() {
    const box = this.box.isEmpty()
      ? new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(250, 210, 1))
      : this.box;
    const centre = box.getCenter(new THREE.Vector3());
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), 40);
    const tall = THREE.MathUtils.degToRad(this.camera.fov);
    const narrow = Math.min(tall, 2 * Math.atan(Math.tan(tall / 2) * this.camera.aspect));
    this.controls.target.copy(centre);
    this.camera.position
      .set(0.55, -1, 0.75)
      .normalize()
      .multiplyScalar((size / 2 / Math.sin(narrow / 2)) * 1.25)
      .add(centre);
    this.controls.update();
    this.draw();
  }

  dispose() {
    this.observer.disconnect();
    this.controls.dispose();
    this.setPrint(null);
    clear(this.plate);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.moved) this.frame();
    this.draw();
  }

  /** The plate and background take the page's colours, so they are drawn again when it changes. */
  redraw() {
    this.draw();
  }

  private draw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      const background = getComputedStyle(this.host).backgroundColor;
      this.scene.background = new THREE.Color(background);
      this.renderer.render(this.scene, this.camera);
    });
  }
}

function clear(group: THREE.Group) {
  for (const child of group.children) {
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  }
  group.clear();
}
