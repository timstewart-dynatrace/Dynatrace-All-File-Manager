import { documentsClient } from "@dynatrace-sdk/client-document";

interface DocumentResponse {
  metadata?: { version?: string };
  version?: string;
}

interface ApiError {
  statusCode?: number;
  message?: string;
  toString(): string;
}

interface UpdatePayload {
  id: string;
  name?: string;
  isPrivate?: boolean;
}

// Document API's updateDocument: "The name of this document ... Maximum length is 128 characters."
const MAX_NAME_LENGTH = 128;

export default async function (payload: UpdatePayload) {
  try {
    if (!payload.id) {
      return {
        statusCode: 400,
        body: {
          message: "Dashboard ID is required",
        },
      };
    }

    if (payload.name === undefined && payload.isPrivate === undefined) {
      return {
        statusCode: 400,
        body: {
          message: "Nothing to update: provide name and/or isPrivate",
        },
      };
    }

    if (payload.name !== undefined) {
      const trimmedName = payload.name.trim();
      if (trimmedName.length === 0) {
        return {
          statusCode: 400,
          body: {
            message: "Dashboard name cannot be empty",
          },
        };
      }
      if (trimmedName.length > MAX_NAME_LENGTH) {
        return {
          statusCode: 400,
          body: {
            message: `Dashboard name exceeds maximum length of ${MAX_NAME_LENGTH} characters (got ${trimmedName.length})`,
          },
        };
      }
    }

    const newName = payload.name?.trim();

    // Rename first: updateDocument needs the current optimisticLockingVersion.
    // Visibility is changed afterwards through the dedicated makePublic/makePrivate
    // operations (updateDocument's isPrivate field is deprecated), which need no version.
    if (newName !== undefined) {
      const doc = (await documentsClient.getDocument({
        id: payload.id,
      })) as DocumentResponse;

      const version = doc.metadata?.version || doc.version;
      if (!version) {
        throw new Error(`Unable to retrieve version for dashboard ${payload.id} — cannot safely update`);
      }
      console.log(`Document ${payload.id} has version: ${version}`);

      await documentsClient.updateDocument({
        id: payload.id,
        optimisticLockingVersion: version,
        body: { name: newName },
      });
    }

    if (payload.isPrivate !== undefined) {
      try {
        if (payload.isPrivate) {
          await documentsClient.makePrivate({ id: payload.id });
        } else {
          await documentsClient.makePublic({ id: payload.id });
        }
      } catch (visibilityErr: unknown) {
        if (newName === undefined) throw visibilityErr;
        // The rename already succeeded and cannot be rolled back — report partial success.
        const e = visibilityErr as ApiError;
        console.error(`Dashboard ${payload.id} renamed but visibility update failed:`, e);
        return {
          statusCode: 207,
          body: {
            id: payload.id,
            name: newName,
            message: "Dashboard renamed but visibility update failed",
            visibilityWarning: e.message || "visibility update failed",
          },
        };
      }
    }

    let message: string;
    if (payload.name !== undefined && payload.isPrivate !== undefined) {
      const visibility = payload.isPrivate ? "private" : "public";
      message = `Dashboard renamed and updated to ${visibility} successfully`;
    } else if (payload.name !== undefined) {
      message = "Dashboard renamed successfully";
    } else {
      const visibility = payload.isPrivate ? "private" : "public";
      message = `Dashboard updated to ${visibility} successfully`;
    }
    console.log(`Dashboard ${payload.id}: ${message}`);

    return {
      statusCode: 200,
      body: {
        message,
        id: payload.id,
        ...(newName !== undefined && { name: newName }),
        ...(payload.isPrivate !== undefined && { isPrivate: payload.isPrivate }),
      },
    };
  } catch (err: unknown) {
    const error = err as ApiError;
    console.error("Error updating dashboard:", error);

    return {
      statusCode: error.statusCode || 500,
      body: {
        message: error.message || "Failed to update dashboard",
        details: error.toString(),
      },
    };
  }
}
