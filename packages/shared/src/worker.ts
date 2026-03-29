import { z } from "zod";

export type WorkerStatus = "active" | "draining" | "disconnected";

export const workerStatusSchema = z.enum([
  "active",
  "draining",
  "disconnected",
]);

export interface WorkerInfo {
  workerId: string;
  hostname: string;
  capabilities: string[];
  maxConcurrent: number;
  registeredAt: string;
  lastHeartbeatAt: string;
  status: WorkerStatus;
}

export const workerInfoSchema = z.object({
  workerId: z.string(),
  hostname: z.string(),
  capabilities: z.array(z.string()),
  maxConcurrent: z.number().int().positive(),
  registeredAt: z.string().datetime(),
  lastHeartbeatAt: z.string().datetime(),
  status: workerStatusSchema,
});

export interface LeaseInfo {
  leaseToken: string;
  taskId: string;
  workerId: string;
  issuedAt: string;
  expiresAt: string;
  ttlMs: number;
}

export const leaseInfoSchema = z.object({
  leaseToken: z.string(),
  taskId: z.string(),
  workerId: z.string(),
  issuedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  ttlMs: z.number().int().positive(),
});

export interface WorkerRegistration {
  hostname: string;
  capabilities: string[];
  maxConcurrent: number;
}

export const workerRegistrationSchema = z.object({
  hostname: z.string(),
  capabilities: z.array(z.string()),
  maxConcurrent: z.number().int().positive(),
});
