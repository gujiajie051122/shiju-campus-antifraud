// Run manually after replacing an original. The generated WebPs ship with the
// app so the local preview and Workers don't need an image resizing service.
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const assets = [
  ['design/chat-recruiter', 96],
  ['design/chat-student', 96],
  ['design/trade-buyer-chen', 96],
  ['documents/trade-buyer-payment', 156],
  ['documents/closing-a', 360, 720],
  ['documents/closing-b', 360, 720],
  ['documents/rehearsal', 720],
];

const root = new URL('../public/', import.meta.url);
await mkdir(new URL('previews/', root), {recursive:true});
for (const [source, ...widths] of assets) {
  const name = source.split('/').at(-1);
  for (const width of widths) {
    const target = new URL('previews/'+name+'-'+width+'.webp', root);
    await sharp(fileURLToPath(new URL(source+'.webp', root)))
      .resize({width, withoutEnlargement:true})
      .webp({quality:82, effort:5})
      .toFile(fileURLToPath(target));
  }
}
