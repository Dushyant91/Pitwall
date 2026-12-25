/* Slims one mesh with meshoptimizer (MIT, Arseny Kapoulkine): points stay where the model has them, so curves and edges keep their shape.
   node car_simplify.mjs <meshoptimizer folder> <in.bin> <out.bin>   in: header [vertices, indices, floats of attributes, target indices, flags, error], then positions, attributes, weights, locks, indices */
import fs from 'fs';
import { pathToFileURL } from 'url';
const [, , lib, a, b] = process.argv, { MeshoptSimplifier: S } = await import(pathToFileURL(lib + '/meshopt_simplifier.js').href); await S.ready;
const f = fs.readFileSync(a), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.length), H = new Uint32Array(buf, 0, 5), err = new Float32Array(buf, 20, 1)[0]; let at = 24;
const F = n => { const r = new Float32Array(buf, at, n); at += n * 4; return r; }, I = n => { const r = new Uint32Array(buf, at, n); at += n * 4; return r; };
const [nv, ni, na, want, flags] = H, pos = F(nv * 3), att = F(nv * na), w = F(na), lock = I(nv), idx = I(ni);
const names = ['LockBorder', 'Sparse', 'ErrorAbsolute', 'Prune', 'Regularize', 'Permissive'].filter((_, i) => flags >> i & 1);
const [out, e] = S.simplifyWithAttributes(new Uint32Array(idx), pos, 3, att, na, [...w], Uint8Array.from(lock), want, err, names);
fs.writeFileSync(b, Buffer.from(new Uint32Array(out).buffer)); console.log(`${ni / 3} -> ${out.length / 3} triangles, error ${e.toFixed(5)}`);
