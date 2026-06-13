import { WeightEntry } from "./kv-types";
import { db, auth } from "./firebase";
import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  orderBy,
  where,
} from "firebase/firestore";

export type { WeightEntry };

enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const kv = {
  get: async (): Promise<WeightEntry[]> => {
    if (typeof window === "undefined") return [];
    if (!auth.currentUser) return [];

    const path = `users/${auth.currentUser.uid}/weights`;
    try {
      const q = query(
        collection(db, path),
        where("userId", "==", auth.currentUser.uid),
        orderBy("timestamp", "asc")
      );
      const snapshot = await getDocs(q);
      const entries: WeightEntry[] = [];
      snapshot.forEach((d) => {
        entries.push(d.data() as WeightEntry);
      });
      return entries;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return [];
  },

  saveEntry: async (
    weight: number,
    dateObj: Date,
    editingTimestamp?: string,
  ): Promise<WeightEntry[]> => {
    if (!auth.currentUser) return [];

    // Deleting any pre-existing entry if we are editing an old one
    if (editingTimestamp) {
      await kv.deleteEntry(editingTimestamp);
    }

    // Deleting existing entries on the same local date to enforce 1 per day
    const entries = await kv.get();
    const targetDateStr = dateObj.toLocaleDateString();

    for (const e of entries) {
      const existingDateStr = new Date(e.timestamp).toLocaleDateString();
      if (existingDateStr === targetDateStr) {
        await kv.deleteEntry(e.timestamp);
      }
    }

    // Save new one
    const isoString = dateObj.toISOString();
    const cleanId = isoString.replace(/[:.]/g, "-");
    const path = `users/${auth.currentUser.uid}/weights/${cleanId}`;

    try {
      await setDoc(doc(db, path), {
        timestamp: isoString,
        weight: weight > 100.0 ? 100.0 : weight,
        userId: auth.currentUser.uid,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }

    return kv.get();
  },

  deleteEntry: async (timestamp: string): Promise<WeightEntry[]> => {
    if (!auth.currentUser) return [];
    const cleanId = timestamp.replace(/[:.]/g, "-");
    const path = `users/${auth.currentUser.uid}/weights/${cleanId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    return kv.get();
  },
};
