import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// A single renderer serves the embedded and expanded views. Only draw while
// interacting, rotating or resizing, and stop entirely outside the viewport.
export function createStudio(canvas, onSpin, onFailure) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 100);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.autoRotateSpeed = 1.25;
  orbit.minDistance = 1.25;
  orbit.maxDistance = 14;
  orbit.zoomSpeed = 0.75;
  const target = new THREE.Group();
  scene.add(target);
  const clay = new THREE.MeshStandardMaterial({ color: 0xe6cbbb, roughness: 0.85, side: THREE.DoubleSide });
  const wire = new THREE.MeshBasicMaterial({ color: 0x85f6e2, wireframe: true, side: THREE.DoubleSide });
  const key = new THREE.DirectionalLight(0xffeed9, 2.45);
  const rim = new THREE.DirectionalLight(0x9feafa, 3.1);
  const fill = new THREE.DirectionalLight(0xcfd8ff, 1.1);
  key.position.set(-3, 5, 4);
  rim.position.set(1, 3, -4);
  fill.position.set(4, 1, 2);
  scene.add(key, rim, fill, new THREE.HemisphereLight(0xfffaff, 0x88789a, 1.1));

  let visible = false, frame = 0, last = 0, mode = 'lit', homeAngle = 0;
  let homeDistance = 4, fit = 4;
  function draw() {
    frame = 0;
    if (!visible || document.hidden || !target.children.length) return;
    const now = performance.now();
    if (orbit.autoRotate) {
      orbit.update(Math.min(0.05, (now - last) / 1000));
      invalidate();
    }
    last = now;
    renderer.render(scene, camera);
  }

  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    invalidate();
  }).observe(canvas);
  document.addEventListener('visibilitychange', invalidate);
  canvas.addEventListener('webglcontextlost', () => {
    spin(false);
    onFailure();
  });
  canvas.addEventListener('webglcontextrestored', invalidate);

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, 2200 / Math.max(w, h)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const previous = homeDistance;
    homeDistance = Math.max(fit, 4.1 / camera.aspect);
    if (camera.position.length()) {
      camera.position.multiplyScalar(homeDistance / previous);
      orbit.update();
    }
    invalidate();
  }
  new ResizeObserver(resize).observe(canvas);

  function spin(value) {
    orbit.autoRotate = value;
    onSpin(value);
    invalidate();
  }

  function reset() {
    spin(false);
    camera.position.setFromSphericalCoords(homeDistance, 1.27, homeAngle);
    orbit.target.set(0, 0, 0);
    orbit.update();
    invalidate();
  }

  function move(turn, tilt, factor) {
    spin(false);
    const pos = new THREE.Spherical().setFromVector3(camera.position);
    pos.theta += turn;
    pos.phi = THREE.MathUtils.clamp(pos.phi + tilt, 0.01, Math.PI - 0.01);
    pos.radius = THREE.MathUtils.clamp(pos.radius * factor, orbit.minDistance, orbit.maxDistance);
    camera.position.setFromSpherical(pos);
    orbit.update();
  }

  orbit.addEventListener('start', () => spin(false));
  orbit.addEventListener('change', invalidate);
  canvas.addEventListener('keydown', event => {
    const actions = {
      ArrowLeft: () => move(-0.2, 0, 1), ArrowRight: () => move(0.2, 0, 1),
      ArrowUp: () => move(0, -0.15, 1), ArrowDown: () => move(0, 0.15, 1),
      '+': () => move(0, 0, 0.8), '=': () => move(0, 0, 0.8),
      '-': () => move(0, 0, 1.25), Home: reset
    };
    if (event.ctrlKey || event.metaKey || !Object.hasOwn(actions, event.key)) return;
    event.preventDefault();
    actions[event.key]();
  });

  function shade(value) {
    mode = value;
    scene.overrideMaterial = mode === 'wire' ? wire : mode === 'clay' ? clay : null;
    invalidate();
  }

  function clear() {
    spin(false);
    target.traverse(node => {
      if (!node.isMesh) return;
      node.geometry.dispose();
      for (const material of [node.material].flat()) material.dispose();
    });
    target.clear();
  }

  function show(bytes, id) {
    clear();
    // The portfolio provides standalone FBX files. Ignore external image paths
    // left by Blender and use the mesh colors for this studio preview.
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(url => /^(blob:|data:)/.test(url) ? url :
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==');
    const model = new FBXLoader(manager).parse(bytes, '');
    let triangles = 0;
    model.traverse(node => {
      if (!node.isMesh) return;
      const geo = node.geometry;
      triangles += (geo.index || geo.attributes.position).count / 3;
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const colors = [node.material].flat().map(material => {
        const color = material.color?.clone() || new THREE.Color(0xcccccc);
        // These Blender exports store linear diffuse values, while FBXLoader
        // interprets them as sRGB. Undo that extra conversion once.
        color.convertLinearToSRGB();
        if (id === 'anvil') color.set(0x666875);
        if (/light/i.test(material.name)) color.set(0xffcc81);
        material.dispose();
        return new THREE.MeshStandardMaterial({
          color, side: THREE.DoubleSide, roughness: id === 'anvil' ? 0.38 : 0.56,
          metalness: id === 'anvil' || /metal/i.test(material.name) ? 0.35 : 0
        });
      });
      node.material = Array.isArray(node.material) ? colors : colors[0];
    });
    if (!triangles) throw new Error('Empty model');
    // Keep parent transforms intact. FBX origins range from centered to far
    // outside the mesh, so determine the radius from transformed vertices.
    const box = new THREE.Box3().setFromObject(model, true);
    const center = box.getCenter(new THREE.Vector3());
    const point = new THREE.Vector3();
    let radiusSq = 0;
    model.traverse(node => {
      if (!node.isMesh) return;
      const positions = node.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld);
        radiusSq = Math.max(radiusSq, point.distanceToSquared(center));
      }
    });
    if (!Number.isFinite(radiusSq) || !radiusSq) throw new Error('Invalid model bounds');
    model.position.sub(center);
    target.scale.setScalar(1 / Math.sqrt(radiusSq));
    target.add(model);
    homeAngle = { chest: -0.56, backpack: -0.57, anvil: 2.55, tank4: 0.8 }[id] ?? 0.72;
    fit = { robot1: 3.46, chest: 3.52, backpack: 4.05, anvil: 3.05,
      tank1: 3.88, tank2: 3.08, tank3: 3.9, tank4: 2.95 }[id] || 4;
    resize();
    reset();
    shade(mode);
    renderer.render(scene, camera);
    return Math.round(triangles);
  }

  return { show, clear, shade, action(name) {
    if (name === 'spin') spin(!orbit.autoRotate);
    if (name === 'reset') reset();
    if (name === 'plus') move(0, 0, 0.8);
    if (name === 'minus') move(0, 0, 1.25);
  }};
}
