import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import libheif from 'libheif-js/wasm-bundle.js';

const sourceDirectory = join(process.cwd(), 'public', 'fotos');
const previewDirectory = join(process.cwd(), 'public', 'fotos-preview');
const files = await readdir(sourceDirectory);
const photoFiles = {};
const photoNamePattern = /^(\d{2})\.(jpe?g|png|heic|heif)$/i;

for (const name of files) {
  const match = name.match(photoNamePattern);
  if (!match) continue;
  const photoId = match[1];
  if (photoFiles[photoId]) {
    throw new Error(`Hay más de un archivo asignado a la foto ${photoId}: ${photoFiles[photoId]} y ${name}`);
  }
  photoFiles[photoId] = name;
}

const missingPhotos = Array.from({ length: 76 }, (_, index) => String(index + 1).padStart(2, '0'))
  .filter((photoId) => !photoFiles[photoId]);
if (missingPhotos.length > 0) {
  console.warn(`Faltan archivos de foto: ${missingPhotos.join(', ')}`);
}

await writeFile(
  join(process.cwd(), 'src', 'photo-manifest.json'),
  `${JSON.stringify(photoFiles, null, 2)}\n`,
);

const imageNames = Object.values(photoFiles).filter((name) => /\.(heic|heif)$/i.test(name));

function resizeRgba(source, width, height, maxDimension) {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const outputWidth = Math.max(1, Math.round(width * scale));
  const outputHeight = Math.max(1, Math.round(height * scale));
  const output = Buffer.alloc(outputWidth * outputHeight * 4);
  const scaleX = width / outputWidth;
  const scaleY = height / outputHeight;

  for (let y = 0; y < outputHeight; y += 1) {
    const sourceY = Math.max(0, (y + 0.5) * scaleY - 0.5);
    const top = Math.floor(sourceY);
    const bottom = Math.min(height - 1, top + 1);
    const vertical = sourceY - top;
    for (let x = 0; x < outputWidth; x += 1) {
      const sourceX = Math.max(0, (x + 0.5) * scaleX - 0.5);
      const left = Math.floor(sourceX);
      const right = Math.min(width - 1, left + 1);
      const horizontal = sourceX - left;
      const targetIndex = (y * outputWidth + x) * 4;
      const topLeft = (top * width + left) * 4;
      const topRight = (top * width + right) * 4;
      const bottomLeft = (bottom * width + left) * 4;
      const bottomRight = (bottom * width + right) * 4;

      for (let channel = 0; channel < 4; channel += 1) {
        const upper = source[topLeft + channel] * (1 - horizontal)
          + source[topRight + channel] * horizontal;
        const lower = source[bottomLeft + channel] * (1 - horizontal)
          + source[bottomRight + channel] * horizontal;
        output[targetIndex + channel] = Math.round(upper * (1 - vertical) + lower * vertical);
      }
    }
  }

  return { data: output, width: outputWidth, height: outputHeight };
}

if (imageNames.length > 0) {
  await mkdir(previewDirectory, { recursive: true });
}

for (const imageName of imageNames) {
  const sourcePath = join(sourceDirectory, imageName);
  const previewPath = join(previewDirectory, `${imageName}.jpg`);
  const encoded = new Uint8Array(await readFile(sourcePath));
  const decodedImages = new libheif.HeifDecoder().decode(encoded);

  if (decodedImages.length === 0) {
    throw new Error(`El archivo HEIC/HEIF no contiene imágenes: ${imageName}`);
  }

  try {
    const image = decodedImages.find((decodedImage) => decodedImage.is_primary()) || decodedImages[0];
    const width = image.get_width();
    const height = image.get_height();
    const pixels = new Uint8ClampedArray(width * height * 4);
    await new Promise((resolve, reject) => {
      image.display({ data: pixels, width, height }, (result) => {
        if (!result) reject(new Error(`No se pudo decodificar la imagen: ${imageName}`));
        else resolve();
      });
    });

    const resized = resizeRgba(pixels, width, height, 1800);
    const preview = jpeg.encode(resized, 88);
    await writeFile(previewPath, preview.data);
    console.log(`Vista previa HEIC creada: ${imageName}`);
  } finally {
    decodedImages.forEach((image) => image.free());
  }
}
