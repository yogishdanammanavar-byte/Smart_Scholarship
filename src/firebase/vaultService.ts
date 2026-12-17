import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import type { VaultCategory, VaultDocument } from '../types';
import { db, storage } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

function formatDocDate(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  if (typeof value === 'string') return value.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function generateDocId(): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `doc_${Date.now()}_${random}`;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export async function listStudentDocuments(uid: string): Promise<VaultDocument[]> {
  if (!db) return [];
  const path = `studentProfiles/${uid}/documents`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as VaultDocument;
      return {
        ...data,
        uploadedAtDisplay: formatDocDate(data.uploadedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface UploadVaultDocParams {
  uid: string;
  file: File;
  documentName: string;
  vaultCategory: VaultCategory;
  documentType: string;
  referenceNumber: string;
  issuingAuthority: string;
  issueDate: string;
  expiryDate: string;
  previousDoc?: VaultDocument | null;
}

/**
 * Uploads a private student certificate to Firebase Storage under
 * `student-documents/{uid}/{documentId}/{fileName}` and records metadata in Firestore.
 * Uploading ALWAYS sets status to 'Needs Verification' (never automatically 'Verified').
 */
export async function uploadVaultDocument(
  params: UploadVaultDocParams
): Promise<VaultDocument> {
  if (!db || !storage) {
    throw new Error('Firebase Storage or Firestore is not configured.');
  }

  const documentId = generateDocId();
  const safeName = sanitizeFileName(params.file.name);
  const storagePath = `student-documents/${params.uid}/${documentId}/${safeName}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, params.file, {
    contentType: params.file.type || 'application/pdf',
    customMetadata: {
      ownerUid: params.uid,
      documentType: params.documentType,
    },
  });

  const version = params.previousDoc ? params.previousDoc.version + 1 : 1;
  const previousVersionId = params.previousDoc ? params.previousDoc.documentId : '';

  const metadataPath = `studentProfiles/${params.uid}/documents/${documentId}`;
  const metadataPayload = {
    documentId,
    ownerUid: params.uid,
    documentName: params.documentName.trim().slice(0, 140),
    vaultCategory: params.vaultCategory,
    documentType: params.documentType.trim().slice(0, 100),
    referenceNumber: params.referenceNumber.trim().slice(0, 80),
    issuingAuthority: params.issuingAuthority.trim().slice(0, 140),
    issueDate: params.issueDate.trim().slice(0, 20),
    expiryDate: params.expiryDate.trim().slice(0, 20),
    verificationStatus: 'Needs Verification' as const,
    storagePath,
    fileName: safeName,
    mimeType: (params.file.type || 'application/pdf') as VaultDocument['mimeType'],
    fileSizeBytes: params.file.size,
    version,
    isLatestVersion: true,
    previousVersionId,
  };

  try {
    await setDoc(doc(db, metadataPath), {
      ...metadataPayload,
      uploadedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.previousDoc) {
      const prevPath = `studentProfiles/${params.uid}/documents/${params.previousDoc.documentId}`;
      await updateDoc(doc(db, prevPath), {
        isLatestVersion: false,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      ...metadataPayload,
      uploadedAtDisplay: new Date().toISOString().slice(0, 10),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, metadataPath);
  }
}

export async function updateVaultDocumentMetadata(
  uid: string,
  documentId: string,
  patch: {
    documentName: string;
    referenceNumber: string;
    issuingAuthority: string;
    issueDate: string;
    expiryDate: string;
  }
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const path = `studentProfiles/${uid}/documents/${documentId}`;
  try {
    await updateDoc(doc(db, path), {
      documentName: patch.documentName.trim().slice(0, 140),
      referenceNumber: patch.referenceNumber.trim().slice(0, 80),
      issuingAuthority: patch.issuingAuthority.trim().slice(0, 140),
      issueDate: patch.issueDate.trim().slice(0, 20),
      expiryDate: patch.expiryDate.trim().slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVaultDocument(
  uid: string,
  docItem: VaultDocument
): Promise<void> {
  if (!db || !storage) {
    throw new Error('Firebase Storage or Firestore is not configured.');
  }

  // Delete metadata first (or storage object safely)
  const metaPath = `studentProfiles/${uid}/documents/${docItem.documentId}`;
  try {
    await deleteDoc(doc(db, metaPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, metaPath);
  }

  try {
    await deleteObject(ref(storage, docItem.storagePath));
  } catch {
    // If file object was already removed or missing in bucket, metadata deletion succeeded
  }
}

export async function getPrivateDocumentDownloadUrl(
  storagePath: string
): Promise<string> {
  if (!storage) {
    throw new Error('Firebase Storage is not configured.');
  }
  const fileRef = ref(storage, storagePath);
  return getDownloadURL(fileRef);
}
