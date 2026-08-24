import * as THREE from "three";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";

export interface InteractionGuideOptions {
  scene: THREE.Scene;
  camera: THREE.Camera;
  container: HTMLElement;
  target: THREE.Object3D;
  onEnter: () => void;
  heightFactor?: number;
}

export class InteractionGuide {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly target: THREE.Object3D;
  private readonly onEnter: () => void;
  private readonly renderer: CSS2DRenderer;
  private readonly object: CSS2DObject;
  private readonly root: HTMLDivElement;
  private readonly box = new THREE.Box3();
  private readonly size = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private readonly frustum = new THREE.Frustum();
  private readonly projectionView = new THREE.Matrix4();
  private heightFactor: number;
  private isDisposed = false;
  private enabled = true;

  constructor(options: InteractionGuideOptions) {
    this.scene = options.scene;
    this.camera = options.camera;
    this.target = options.target;
    this.onEnter = options.onEnter;
    this.heightFactor = options.heightFactor ?? 0.22;

    this.renderer = new CSS2DRenderer();
    this.renderer.domElement.className = "interaction-guide-layer";
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    options.container.appendChild(this.renderer.domElement);

    this.root = document.createElement("div");
    this.root.className = "interaction-guide";
    this.root.setAttribute("role", "button");
    this.root.setAttribute("aria-label", "点击进入");
    this.root.tabIndex = 0;
    this.root.innerHTML = `
      <span class="interaction-guide__floating">
        <span class="interaction-guide__text">点击进入</span>
        <span class="interaction-guide__arrow" aria-hidden="true">↓</span>
      </span>
    `;
    this.object = new CSS2DObject(this.root);
    this.object.name = "CRT_InteractionGuide";
    this.scene.add(this.object);

    this.root.addEventListener("click", this.handleClick);
    this.root.addEventListener("keydown", this.handleKeyDown);
    this.root.addEventListener("pointerenter", this.handlePointerEnter);
    this.root.addEventListener("pointerleave", this.handlePointerLeave);
    this.resize(options.container.clientWidth, options.container.clientHeight);
  }

  private readonly handleClick = () => {
    if (!this.isDisposed) this.onEnter();
  };

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (event.code !== "Enter" && event.code !== "Space") return;
    event.preventDefault();
    this.handleClick();
  };

  private readonly handlePointerEnter = () => {
    this.root.classList.add("is-hover");
  };

  private readonly handlePointerLeave = () => {
    this.root.classList.remove("is-hover");
  };

  setHeightFactor(value: number) {
    this.heightFactor = THREE.MathUtils.clamp(value, 0.05, 0.8);
  }

  show() {
    if (!this.isDisposed) {
      this.enabled = true;
      this.root.classList.remove("is-leaving");
      this.object.visible = true;
    }
  }

  hide() {
    this.enabled = false;
    this.root.classList.add("is-leaving");
    window.setTimeout(() => {
      if (!this.isDisposed) this.object.visible = false;
    }, 360);
  }

  update() {
    if (this.isDisposed || !this.enabled) return;
    this.box.setFromObject(this.target);
    this.box.getCenter(this.center);
    this.box.getSize(this.size);
    this.object.position.set(
      this.center.x,
      this.box.max.y + this.size.y * this.heightFactor,
      this.center.z
    );

    this.camera.updateMatrixWorld();
    this.projectionView.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this.frustum.setFromProjectionMatrix(this.projectionView);
    // The target is the CRT root Group, which has no geometry/boundingSphere.
    // Use its computed world-space box for frustum testing instead.
    const visible = this.frustum.intersectsBox(this.box);
    this.projected.copy(this.center).project(this.camera);
    this.object.visible =
      visible &&
      this.projected.z > -1 &&
      this.projected.z < 1 &&
      Math.abs(this.projected.x) < 1.08 &&
      Math.abs(this.projected.y) < 1.08;
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height);
  }

  render() {
    if (!this.isDisposed) this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.root.removeEventListener("click", this.handleClick);
    this.root.removeEventListener("keydown", this.handleKeyDown);
    this.root.removeEventListener("pointerenter", this.handlePointerEnter);
    this.root.removeEventListener("pointerleave", this.handlePointerLeave);
    this.scene.remove(this.object);
    this.renderer.domElement.remove();
  }
}
