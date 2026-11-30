const DATABASE_NAME = "closet-context-images";
const STORE_NAME = "garments";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, 1);
    request.onerror = () => reject(request.error ?? new Error("Could not open local image storage."));
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

export async function storeLocalImage(id: string, image: Blob) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(image, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save garment photo."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not save garment photo."));
    });
  } finally {
    database.close();
  }
}

export async function loadLocalImage(id: string): Promise<string | null> {
  const image = await loadLocalImageBlob(id);
  return image ? URL.createObjectURL(image) : null;
}

export async function clearLocalImages() {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    database.close();
  }
}

export async function loadLocalImageBlob(id: string): Promise<Blob | null> {
  const database = await openDatabase();
  try {
    const image = await new Promise<Blob | undefined>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result as Blob | undefined);
      request.onerror = () => reject(request.error ?? new Error("Could not read garment photo."));
    });
    return image ?? null;
  } finally {
    database.close();
  }
}
