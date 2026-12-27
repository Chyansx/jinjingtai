import { useCallback, useRef, useState } from "react";
import type { PersonalResponse } from "./ipc-contract";

export type LibrarySnapshot = PersonalResponse & { storageError: string };

/** The store and its write token must change together, including between two
 * commands in the same React batch. Only an explicit reload may change owners. */
export function useLibrarySession(load: () => LibrarySnapshot) {
  const [snapshot, setSnapshot] = useState(load);
  const [openingMessage, setOpeningMessage] = useState("");
  const live = useRef(snapshot);
  const read = useCallback(() => live.current, []);
  const replace = useCallback((next: LibrarySnapshot) => {
    live.current = next;
    setSnapshot(next);
  }, []);
  const setStorageError = useCallback(
    (storageError: string) => {
      if (live.current.storageError !== storageError)
        replace({ ...live.current, storageError });
    },
    [replace],
  );
  const reload = useCallback(
    ({ store, revision, libraryId }: PersonalResponse, message?: string) => {
      if (libraryId !== live.current.libraryId)
        setOpeningMessage(message ?? "已重新读取当前资料库。");
      replace({ store, revision, libraryId, storageError: "" });
    },
    [replace],
  );
  const publish = useCallback(
    (response: PersonalResponse) => {
      const current = live.current;
      if (
        current.libraryId !== snapshot.libraryId ||
        response.libraryId !== current.libraryId
      )
        throw Error("LIBRARY_CHANGED");
      if (current.storageError) throw Error(current.storageError);
      if (response.revision < current.revision)
        throw Error("REVISION_CONFLICT");
      reload(response);
    },
    [snapshot.libraryId, reload],
  );
  // A conflict refresh is read-only. Never retry a user's write here.
  // Keep an editor's project mounted even if someone replaced the library.
  const refreshConflict = useCallback(
    (fetch: () => PersonalResponse, projectId?: string) => {
      const before = read();
      if (before.libraryId !== snapshot.libraryId || before.storageError)
        return false;
      const received = fetch();
      if (received.libraryId !== before.libraryId)
        throw Error("LIBRARY_CHANGED");
      if (
        read() !== before ||
        received.revision <= before.revision ||
        (projectId && !received.store.projects.some((p) => p.id === projectId))
      )
        return false;
      publish(received);
      return true;
    },
    [read, publish, snapshot.libraryId],
  );
  return {
    ...snapshot,
    openingMessage,
    read,
    publish,
    refreshConflict,
    setStorageError,
    reload,
  };
}

export type LibrarySession = ReturnType<typeof useLibrarySession>;
