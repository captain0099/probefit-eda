import test from 'node:test';
import assert from 'node:assert/strict';
import { register, transform, inverse, distance } from '../src/registration.mjs';

const points = [{x:-6,y:8},{x:41,y:8},{x:41,y:37},{x:3,y:42}];
const pairs = (fn = p => ({...p})) => points.map((from,i) => ({id:'H'+i, from, to:fn(from,i)}));
const error = code => e => e.code === code;

test('registration recovers rotation and shift, even with a distant origin', () => {
  for (const angle of [-179.999, -90, -18.2, 0, 45, 133, 180]) {
    const r = Math.PI * angle / 180;
    const ref = {c:Math.cos(r),s:Math.sin(r),tx:42301,ty:-6502};
    const t = register(pairs(p => transform(ref,p)), 0);
    assert.ok(t.rms < 1e-9);
    for (const p of points) {
      assert.ok(distance(transform(t,p),transform(ref,p)) < 1e-9);
      assert.ok(distance(inverse(t,transform(ref,p)),p) < 1e-9);
    }
  }
});

test('fit uses all points and exposes each residual', () => {
  const noisy = pairs((p,i) => ({x:p.x+(i===1?.04:0),y:p.y}));
  const fit = register(noisy, .05);
  assert.ok(fit.max > 0 && fit.max < .04 && fit.rms > 0);
  assert.throws(() => register(noisy,.005), e => e.code === 'DATUM_RESIDUAL' && e.details.residuals.length===4);
});

test('unsafe registration fails before checking a single probe', () => {
  assert.throws(() => register(pairs().slice(1,3)), error('DATUM_COUNT'));
  assert.throws(() => register(pairs((p,i) => i ? p : null)), error('DATUM_MISSING'));
  assert.throws(() => register(pairs(p => ({x:-p.x,y:p.y}))), error('DATUM_MIRROR'));
  assert.throws(() => register(pairs(p => ({x:p.x*1.05,y:p.y}))), error('DATUM_RESIDUAL'));
  assert.throws(() => register(pairs((_,i) => ({x:i*10,y:0}))), error('DATUM_DEGENERATE'));
  assert.throws(() => register(pairs(() => points[0])), error('DATUM_DUPLICATE'));
  assert.throws(() => register(pairs().map(x=>({...x,id:'H1'}))), error('DATUM_ID'));
  assert.throws(() => register(pairs(),NaN), error('DATUM_LIMIT'));
});
