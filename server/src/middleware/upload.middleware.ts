import multer from "multer";
import { MAX_FILE_SIZE_BYTES } from "../config/env";
import { ApiError } from "../utils/api-error";

// A `.csv` extension is always required (below). The mimetype is a secondary
// signal, kept permissive because browsers/OSes disagree on the CSV type —
// Safari/Excel send application/vnd.ms-excel, some send application/octet-stream.
const ALLOWED_MIMETYPES = new Set([
  "text/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "application/csv",
  "application/octet-stream",
]);

/**
 * Multer in memory-storage mode (the file never touches disk). The filter
 * enforces BOTH a `.csv` extension AND an allowed mimetype; the size limit is
 * enforced by multer and mapped to 413 in the error middleware.
 */
export const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const hasCsvExt = /\.csv$/i.test(file.originalname);
    const okMime = ALLOWED_MIMETYPES.has(file.mimetype);
    if (hasCsvExt && okMime) {
      cb(null, true);
    } else {
      cb(
        new ApiError(
          400,
          "INVALID_FILE",
          "Only .csv files are supported (max 5MB).",
        ),
      );
    }
  },
}).single("file");
