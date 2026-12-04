import { menuPhotoLimit } from '../../shared/models';

export async function prepareMenuPhoto(file: File, printed: boolean) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP picture.');
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a picture under 20 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This picture could not be opened. Try another file.');
  });
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser could not prepare the picture.');
    const size = Math.max(bitmap.width, bitmap.height);
    const limit = printed ? 1800 : 1000;
    for (const scale of [Math.min(1, limit / size), Math.min(1, limit * .75 / size)]) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [.88, .74, .6]) {
        const file = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
        if (file && file.size <= menuPhotoLimit) return file;
      }
    }
    throw new Error('The picture is too large. Choose a smaller image.');
  } finally {
    bitmap.close();
  }
}
