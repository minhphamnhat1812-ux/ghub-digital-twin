import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { data, filterUnits, formatPrice, localToLngLat, batchModel } from '../src/maison_model.mjs';

test('Maison uses the requested geographic anchor and original metre-based model', async () => {
  assert.deepEqual(data.config.center, [105.801618, 21.079668]);
  assert.deepEqual(localToLngLat([0, 0, 0]), data.config.center);
  const east = localToLngLat([100, 0, 0]);
  const distance = (east[0] - data.config.center[0]) * Math.cos(data.config.center[1] * Math.PI / 180) * 111319.49079327358;
  assert.ok(Math.abs(distance - 100) < .001);
  const source = await readFile(new URL('../maison_model.glb', import.meta.url));
  assert.equal(createHash('sha256').update(source).digest('hex'), data.config.sourceModelSha256);
});
test('all 490 physical unit codes and areas are searchable without inventing availability or prices', () => {
  assert.equal(data.units.length, 490);
  assert.equal(new Set(data.units.map(u => u.code)).size, 490);
  assert.equal(filterUnits({ tower: 'M' }).length, 308);
  assert.equal(filterUnits({ tower: 'P' }).length, 182);
  assert.equal(filterUnits({ query: 'p3502' })[0].code, 'P.35-02');
  assert.equal(filterUnits({ query: 'M.03-01' })[0].areaNet, 132.22);
  assert.equal(filterUnits({ tower: 'P', floor: 2 }).length, 4);
  assert.ok(data.units.every(u => u.areaNet > 0 && u.areaGross >= u.areaNet && u.status === 'contact' && formatPrice(u) === 'Liên hệ'));
  const unit = filterUnits({ query: 'm0401' })[0];
  assert.equal(data.towerUnits.M.features.find(f => f.properties.code === unit.code).properties, unit, 'CMS and displayed units share the same live record');
  assert.equal(formatPrice({ prices: '{"price_tts":12000000000}' }), '12 tỷ VNĐ');
});
test('model batching preserves every triangle and the full dimensions with far fewer draw calls', async () => {
  const bytes = await readFile(new URL('../maison_model.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  let triangles = 0;
  gltf.scene.traverse(mesh => { if (mesh.isMesh) triangles += (mesh.geometry.index?.count || mesh.geometry.attributes.position.count) / 3; });
  const result = batchModel(gltf.scene);
  assert.equal(result.sourceMeshes, 1634);
  assert.equal(result.batches, 24);
  assert.equal(result.group.children.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0), triangles);
  const THREE = await import('three');
  const original = new THREE.Box3().setFromObject(gltf.scene), optimized = new THREE.Box3().setFromObject(result.group);
  assert.ok(original.min.distanceTo(optimized.min) < .001 && original.max.distanceTo(optimized.max) < .001);
  assert.ok(optimized.max.y > 119 && optimized.max.y < 135, 'model uses its actual building height in metres');
});
