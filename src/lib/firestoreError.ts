import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'permission-denied' ||
    /missing or insufficient permissions/i.test(msg)
  );
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Retries a Firestore operation once after forcing an auth user reload and ID
 * token refresh if it fails with permission-denied (e.g., immediately after
 * email verification before Firestore's WebChannel picks up the new claim).
 */
export async function runWithTokenRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    if (!isPermissionDeniedError(err) || !auth.currentUser) {
      throw err;
    }
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      await new Promise((resolve) => window.setTimeout(resolve, 300));
    } catch {
      // Ignore refresh failure and surface original error on retry
    }
    return await operation();
  }
}

export function formatFirestoreActionError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  fallback: string,
): string {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));

  if (isPermissionDeniedError(error)) {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      return 'Your email address is not marked verified yet. Open the verification link in your inbox, then sign out and sign back in.';
    }
    return `Permission denied (${path || operationType}). Please wait a moment and try again, or sign out and sign back in.`;
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

