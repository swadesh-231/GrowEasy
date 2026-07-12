import { Router } from "express";
import { uploadCsv } from "../middleware/upload.middleware";
import {
  resultHandler,
  streamHandler,
  uploadHandler,
} from "../controllers/import.controller";

export const importRouter = Router();

importRouter.post("/import", uploadCsv, uploadHandler);
importRouter.get("/import/:jobId/stream", streamHandler);
importRouter.get("/import/:jobId/result", resultHandler);
