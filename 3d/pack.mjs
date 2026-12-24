// node 3d/pack.mjs <in.glb> <out.glb>: joins, quantises and compresses the models for the page.
// Needs @gltf-transform/core, /extensions, /functions and meshoptimizer.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, join, weld, prune, meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(process.argv[2])
// Only brick and slate carry a texture
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (!/brick|slate/.test(p.getMaterial()?.getName())) p.setAttribute('TEXCOORD_0', null)
await doc.transform(dedup({ propertyTypes: ['Accessor', 'Mesh'] }), prune({ keepLeaves: false, keepAttributes: true }), weld(), join({ keepNamed: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, pattern: /^(?!TEXCOORD)/ }))
await io.write(process.argv[3], doc)
for (const n of doc.getRoot().listNodes()) if (n.getMesh()) console.log(n.getParentNode()?.getName(), n.getName(), n.getMesh().listPrimitives().map((p) => p.getMaterial().getName()).join(' '))
