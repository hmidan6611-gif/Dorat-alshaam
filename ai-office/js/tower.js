// Centrepiece: the glowing core, or a holographic architectural tower turning slowly on the same pedestal.
import { THREE, onFrame, glow, pedestal, CORE } from './scene.js';

const KEY = 'deskhive:centerpiece';
let mode = 'core';
try { mode = localStorage.getItem(KEY) || 'core'; } catch { /* private window */ }
export const centerpiece = () => mode;

let tower = null, scan = null;
function makeTower() {
  const g = new THREE.Group(); g.position.y = 0.27;
  const line = new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.85, toneMapped: false });
  const faint = new THREE.LineBasicMaterial({ color: '#c4b5fd', transparent: true, opacity: 0.35, toneMapped: false });
  const FLOORS = 16;
  for (let i = 0; i < FLOORS; i++) {
    const t = i / FLOORS, w = 0.95 - t * 0.35, h = 0.17;
    const slab = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h * 0.92, w * 0.8)), i % 4 === 0 ? line : faint);
    slab.position.y = 0.1 + i * h; slab.rotation.y = t * 0.9; g.add(slab);
  }
  // a crown and a glass core
  const crown = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.ConeGeometry(0.32, 0.5, 4)), line); crown.position.y = 0.1 + FLOORS * 0.17 + 0.2; crown.rotation.y = 0.9; g.add(crown);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, FLOORS * 0.17, 16, 1, true), glow('#38bdf8', 0.12)); glass.position.y = 0.1 + FLOORS * 0.085; g.add(glass);
  // a scanning plane that sweeps up the model
  scan = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.75, 40), glow('#7dd3fc', 0.35)); scan.rotation.x = -Math.PI / 2; g.add(scan);
  g.traverse(o => { o.castShadow = false; });
  return g;
}
export function setCenterpiece(m) {
  mode = m === 'tower' ? 'tower' : 'core';
  try { localStorage.setItem(KEY, mode); } catch { /* private window */ }
  apply();
}
function apply() {
  if (mode === 'tower' && !tower) { tower = makeTower(); pedestal.add(tower); }
  if (tower) tower.visible = mode === 'tower';
}
onFrame((dt, t) => {
  if (mode !== 'tower') return;
  CORE.visible = false; // the tower replaces the core ball on its pedestal
  if (tower) { tower.rotation.y += dt * 0.25; if (scan) { const y = (t * 0.6) % 2.9; scan.position.y = 0.1 + y; scan.material.opacity = 0.35 * (1 - y / 2.9); } }
});
export function initTower() { apply(); }
