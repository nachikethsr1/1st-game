import './stub.mjs';
import * as THREE from 'three';
import { ObjectiveArrow } from '../src/missionSystem.ts';
let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };
const scene = new THREE.Object3D();
const arrow = new ObjectiveArrow(scene);
const player = new THREE.Vector3(0, 0, 0);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const forwardOf = () => new THREE.Vector3(0, 0, 1).applyEuler(arrow.arrow.rotation.set(0, arrow.yaw, 0));
// internal access: arrow fields are TS-private (runtime visible)
const dirError = (target) => {
  for (let i = 0; i < 200; i++) arrow.update(1 / 60, player, target); // let damping settle
  const want = target.clone().sub(player).setY(0).normalize();
  const got = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), arrow.yaw).setY(0).normalize();
  return Math.acos(Math.max(-1, Math.min(1, want.dot(got)))) * 180 / Math.PI;
};
check('arrow points forward (+z)', dirError(V3(0, 0, 10)) < 1);
check('arrow points back (-z)', dirError(V3(0, 0, -10)) < 1);
check('arrow points left (-x)', dirError(V3(-10, 0, 0)) < 1);
check('arrow points right (+x)', dirError(V3(10, 0, 0)) < 1);
check('arrow points diagonal', dirError(V3(7, 3, -7)) < 1);
// distance readout: damped, correct value
arrow.retarget();
const d1 = arrow.update(1 / 60, player, V3(0, 0, 25));
check('distance snaps on retarget', Math.abs(d1 - 25) < 0.01, `got ${d1.toFixed(2)}`);
let prev = d1, jitter = 0;
for (let i = 0; i < 30; i++) { const d = arrow.update(1 / 60, player, V3(0, 0, 25 + Math.sin(i * 2.1) * 3)); jitter = Math.max(jitter, Math.abs(d - prev)); prev = d; }
check('distance damped (no rapid fluctuation)', jitter < 1.0, `max step ${jitter.toFixed(3)} m/frame`);
// smooth retarget: no teleport in yaw
arrow.update(1 / 60, player, V3(0, 0, 10));
const yawBefore = arrow.yaw;
arrow.retarget();
arrow.update(1 / 60, player, V3(0, 0, -10));
check('retarget is smooth (no yaw teleport)', Math.abs(arrow.yaw - yawBefore) < 0.5 && Math.abs(arrow.yaw - yawBefore) > 0.001, `Δyaw first frame ${(arrow.yaw - yawBefore).toFixed(3)} rad (teleport would be ~3.14)`);
for (let i = 0; i < 200; i++) arrow.update(1 / 60, player, V3(0, 0, -10));
check('retarget converges to new target', Math.abs(arrow.yaw - Math.PI) < 0.05 || Math.abs(arrow.yaw + Math.PI) < 0.05, `yaw ${arrow.yaw.toFixed(2)}`);
// marker disappears
check('arrow hides when objective complete', arrow.update(1 / 60, player, null) === null && arrow.group.visible === false);
// arrival diamond
arrow.retarget();
arrow.update(1 / 60, player, V3(0, 0, 30));
check('diamond hidden far from target', arrow.diamond.visible === false);
for (let i = 0; i < 400; i++) arrow.update(1 / 60, player, V3(2, 0, 0));
check('diamond shows near target (<10m)', arrow.diamond.visible === true);
console.log(fails ? `${fails} FAILED` : 'ALL ARROW CHECKS PASSED');
process.exit(fails ? 1 : 0);
