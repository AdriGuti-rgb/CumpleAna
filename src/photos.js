import { FIRST_DAY } from '../lib/progress.js';
import imageFiles from './photo-manifest.json';

export const firstDay = FIRST_DAY;

// Añade aquí una referencia útil para localizar cada original en Google Fotos.
const originalReferences = {
  // '01': 'Foto del viaje - 14/08/2025',
};

export const days = Array.from({ length: 19 }, (_, dayIndex) => {
  const dayId = String(dayIndex + 1).padStart(2, '0');
  const firstPhotoNumber = dayIndex * 4 + 1;

  return {
    id: dayId,
    photos: Array.from({ length: 4 }, (_, optionIndex) => {
      const photoId = String(firstPhotoNumber + optionIndex).padStart(2, '0');
      const imageFile = imageFiles[photoId];
      if (!imageFile) {
        throw new Error(`Falta una imagen numerada como ${photoId}.jpg, .png o .heic en public/fotos.`);
      }
      const isHeic = /\.(heic|heif)$/i.test(imageFile);
      return {
        id: photoId,
        image: isHeic
          ? `/fotos-preview/${encodeURIComponent(`${imageFile}.jpg`)}`
          : `/fotos/${encodeURIComponent(imageFile)}`,
        reference: originalReferences[photoId] || imageFile,
      };
    }),
  };
});
