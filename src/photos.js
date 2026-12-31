import { FIRST_DAY } from '../lib/progress.js';

// Sustituye las imágenes de muestra de public/fotos/ por tus fotos.
export const firstDay = FIRST_DAY;

// Añade aquí el nombre original o la fecha de Google Fotos para cada imagen.
const originalReferences = {
  // '01': 'IMG_20260201_123456.jpg',
  // '02': 'Foto del viaje - 14/08/2025',
};

export const days = Array.from({ length: 19 }, (_, dayIndex) => {
  const dayId = String(dayIndex + 1).padStart(2, '0');
  const firstPhotoNumber = dayIndex * 4 + 1;

  return {
    id: dayId,
    photos: Array.from({ length: 4 }, (_, optionIndex) => {
      const photoId = String(firstPhotoNumber + optionIndex).padStart(2, '0');
      return {
        id: photoId,
        image: `/fotos/${photoId}.jpg`,
        reference: originalReferences[photoId] || `Archivo de muestra ${photoId}.jpg`,
      };
    }),
  };
});
