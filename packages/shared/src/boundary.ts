import { z } from "zod";

export const boundarySchema = z.enum(["work", "private", "ambiguous"]);
export type Boundary = z.infer<typeof boundarySchema>;

export const boundedCrewSchema = z.enum(["work_crew", "private_crew"]);
export type BoundedCrew = z.infer<typeof boundedCrewSchema>;

export const ambientDeskSchema = z.enum(["ambiguous_desk"]);
export type AmbientDesk = z.infer<typeof ambientDeskSchema>;

export const ambientActorSchema = z.union([
  boundedCrewSchema,
  ambientDeskSchema,
]);
export type AmbientActor = z.infer<typeof ambientActorSchema>;

