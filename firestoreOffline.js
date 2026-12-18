// Offline-friendly Firestore writes.
// Firestore saves every change on the device right away and sends it when the
// internet is back, but its promises only finish once the server answers. With
// no internet that would leave buttons and forms waiting forever, so when the
// device is offline these versions return straight away and let Firestore sync later.
import {
  doc,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  deleteDoc as fsDeleteDoc,
} from 'firebase/firestore';

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function settle(promise) {
  if (!isOffline()) return promise;
  promise.catch((err) => console.error('[lore] queued write failed', err));
  return Promise.resolve();
}

export function addDoc(collectionRef, data) {
  const ref = doc(collectionRef);
  const write = fsSetDoc(ref, data);
  if (!isOffline()) return write.then(() => ref);
  write.catch((err) => console.error('[lore] queued write failed', err));
  return Promise.resolve(ref);
}

export const setDoc = (...args) => settle(fsSetDoc(...args));
export const updateDoc = (...args) => settle(fsUpdateDoc(...args));
export const deleteDoc = (...args) => settle(fsDeleteDoc(...args));
